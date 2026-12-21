import { afterEach, expect, it, vi } from 'vitest'
import { DEEPSEEK } from '../src/guide/engines/presets'
import type { KeyRecord } from '../src/guide/store/types'
import { configure } from '../src/sites/profiles'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetModules()
})
async function setup() {
  const local: Record<string, unknown> = { guideLocale: 'zh-CN' }
  const raw: { key: KeyRecord | null; others: KeyRecord[] } = {
    key: { ...DEEPSEEK, origin: DEEPSEEK.baseUrl, apiKey: 'first' },
    others: [],
  }
  const set = vi.fn(async (v: object) => {
    Object.assign(local, v)
  })
  let queue = Promise.resolve()
  const lock = vi.fn((_name: string, fn: () => Promise<void>) => {
    const next = queue.then(fn)
    queue = next.catch(() => {})
    return next
  })
  vi.stubGlobal('navigator', { locks: { request: lock } })
  vi.stubGlobal('chrome', {
    storage: { local: { get: async () => structuredClone(local), set } },
    tabs: { query: async () => [] },
    runtime: { sendMessage: async () => ({ busy: false }) },
  })
  vi.stubGlobal('indexedDB', {})
  const api = await import('../src/sites/platform')
  vi.spyOn(api.store, 'profiles').mockImplementation(async () => structuredClone(raw))
  vi.spyOn(api.store, 'replaceProfiles').mockImplementation(async (key, others) => {
    raw.key = key
    raw.others = others
  })
  const gem = configure('gemini', { baseUrl: '', model: 'demo', apiKey: 'second', extraBody: '' })
  if (!gem.ok) throw Error(gem.error)
  await api.changeService((await api.read()).catalog, { kind: 'save', profile: gem.profile })
  return { api, raw, local, set }
}
it('两个设置页竞争时，旧授权不能写到新服务', async () => {
  const { api, local, set } = await setup()
  const { catalog } = await api.read()
  let proceed = () => {}
  const delay = new Promise<void>((r) => {
    proceed = r
  })
  set.mockImplementationOnce(async (v: object) => {
    await delay
    Object.assign(local, v)
  })
  const activate = api.changeService(catalog, { kind: 'activate', slot: 'gemini' })
  await vi.waitFor(() => expect(set).toHaveBeenCalled())
  const write = api.withSettings(catalog, async () => set({ guideAuto: ['mobalytics'] }))
  proceed()
  await activate
  await expect(write).rejects.toThrow('设置有更新')
  expect(local.guideAuto).toEqual([])
  expect((await api.read()).catalog.active?.slot).toBe('gemini')
})
it('切换时偏好写入失败会还原两条记录，备用服务不会覆盖旧配置', async () => {
  const { api, raw, set } = await setup()
  const { catalog } = await api.read()
  set.mockRejectedValueOnce(Error('storage'))
  await expect(api.changeService(catalog, { kind: 'activate', slot: 'gemini' })).rejects.toThrow(
    'storage',
  )
  expect(raw.key?.apiKey).toBe('first')
  expect(raw.others[0]?.apiKey).toBe('second')
})
it('暂停中的攻略阻止改当前配置，但允许编辑备用服务', async () => {
  const { api, raw } = await setup()
  const { catalog } = await api.read()
  const chrome = (globalThis as unknown as { chrome: { tabs: object } }).chrome
  chrome.tabs = {
    query: async () => [{ id: 7 }],
    sendMessage: async () => ({ stamp: 'article', paused: true }),
  }
  await expect(api.changeService(catalog, { kind: 'activate', slot: 'gemini' })).rejects.toThrow(
    '未结束',
  )
  await api.changeService(catalog, { kind: 'delete', slot: 'gemini' })
  expect(raw.others.length).toBe(0)
  expect(raw.key?.apiKey).toBe('first')
})
it('跨页只更新授权和站点时不丢草稿，其他窗口换服务时仍拦截旧保存', async () => {
  const { api, local } = await setup()
  const { catalog } = await api.read()
  local.guideDisabled = ['mobalytics']
  local.readerConsent = true
  const fresh = (await api.read()).catalog
  expect(api.refreshPermissions(catalog, fresh)).toBe(true)
  expect(catalog.disabled).toEqual(['mobalytics'])
  await api.changeService(catalog, { kind: 'activate', slot: 'gemini' })
  expect(api.refreshPermissions(catalog, (await api.read()).catalog)).toBe(false)
  await expect(api.withSettings(catalog, async () => {})).rejects.toThrow('设置有更新')
})

it.each([true, undefined])('后台忙碌状态为 %s 时不能切换翻译服务', async (busy) => {
  const { api, raw } = await setup()
  const { catalog } = await api.read()
  const chrome = (globalThis as unknown as { chrome: { runtime: object } }).chrome
  chrome.runtime = { sendMessage: async () => ({ busy }) }
  await expect(api.changeService(catalog, { kind: 'activate', slot: 'gemini' })).rejects.toThrow(
    busy ? '请先停止攻略翻译' : '无法确认翻译进度',
  )
  expect(raw.key?.apiKey).toBe('first')
})
