import { expect, it } from 'vitest'
import { DEEPSEEK } from '../src/guide/engines/presets'
import { DEFAULT_PREFS } from '../src/guide/prefs'
import { guideEngine } from '../src/guide/runtime'
import { createMemoryStore } from '../src/guide/store/memory'
import {
  catalogue,
  configure,
  type Profile,
  siteAccess,
  sources,
  transition,
} from '../src/sites/profiles'

const previous = { ...DEEPSEEK, origin: DEEPSEEK.baseUrl, apiKey: 'old' }
const prefs = {
  guide: DEFAULT_PREFS,
  guideLocale: 'zh-CN',
  readerConsent: true,
  guideAuto: ['mobalytics'],
}
const gem: Profile = {
  slot: 'gemini',
  provider: 'custom',
  baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
  origin: 'https://generativelanguage.googleapis.com',
  apiKey: 'backup',
  model: 'my-model',
  extraBody: '',
}
const active = () => catalogue(previous, [], prefs)
it('Google 新建配置预填 Helium，已保存的主用和备用模型保留原值', () => {
  expect(sources.gemini.model).toBe('gemini-helium')
  const hydrogen = { ...gem, model: 'gemini-4-hydrogen' }
  expect(catalogue(hydrogen, [], prefs).active?.model).toBe(hydrogen.model)
  expect(catalogue(previous, [hydrogen], prefs).others[0]?.model).toBe(hydrogen.model)
})
it('某站暂停本地汉化时，备用服务在另一个游戏服的同站授权也应暂停，恢复默认不勾选', () => {
  const saved = {
    ...gem,
    grants: { 'zh-TW': { manual: false, selection: false, automatic: ['maxroll', 'vault'] } },
  }
  const paused = siteAccess(catalogue(previous, [saved], prefs), 'maxroll', false, false)
  expect(paused.others[0]?.grants?.['zh-TW']).toMatchObject({
    automatic: ['vault'],
    paused: ['maxroll'],
  })
  const unpaused = siteAccess(paused, 'maxroll', true, false)
  expect(unpaused.others[0]?.grants?.['zh-TW']?.automatic).toEqual(['vault'])
  const restored = siteAccess(paused, 'maxroll', true, true)
  expect(restored.others[0]?.grants?.['zh-TW']?.automatic).toContain('maxroll')
})
it('旧单服务无损升级，保存第二个来源不覆盖或通知当前阅读器', () => {
  const before = active()
  const next = transition(before, { kind: 'save', profile: gem })
  expect(next.active?.apiKey).toBe('old')
  expect(next.others[0]?.apiKey).toBe('backup')
  expect(next.publish).toBeUndefined()
  expect(before.active?.grants?.['zh-CN']?.automatic).toEqual(['mobalytics'])
})
it('授权按服务和游戏服隔离，未勾选时无法继承，偏好里不含密钥', () => {
  const saved = transition(active(), { kind: 'save', profile: gem })
  const switched = transition(saved, { kind: 'activate', slot: 'gemini' })
  expect(switched.publish).toMatchObject({
    guideAuto: [],
    readerConsent: false,
    readerSelectionConsent: false,
  })
  expect(JSON.stringify(switched.publish)).not.toContain('backup')
  const back = transition(switched, { kind: 'activate', slot: 'deepseek', restore: true })
  expect(back.publish?.guideAuto).toEqual(['mobalytics'])
  expect(back.publish?.readerSelectionConsent).toBe(true)
  expect(transition(switched, { kind: 'activate', slot: 'deepseek' }).publish?.guideAuto).toEqual(
    [],
  )
  const tw = transition(back, { kind: 'realm', locale: 'zh-TW' })
  expect(tw.publish?.guideAuto).toEqual([])
  expect(transition(tw, { kind: 'realm', locale: 'zh-CN' }).publish?.guideAuto).toEqual([
    'mobalytics',
  ])
})
it('换 Key 只允许同地址主动继承，删除当前配置不自动启用另一个服务', () => {
  const profile = { ...active().active!, apiKey: 'replacement' }
  expect(transition(active(), { kind: 'save', profile }).publish?.guideAuto).toEqual([])
  expect(transition(active(), { kind: 'save', profile, restore: true }).publish?.guideAuto).toEqual(
    ['mobalytics'],
  )
  expect(
    transition(active(), {
      kind: 'save',
      profile: { ...profile, baseUrl: 'https://api.deepseek.com/v1' },
      restore: true,
    }).publish?.guideAuto,
  ).toEqual([])
  const removed = transition(catalogue(previous, [gem], prefs), {
    kind: 'delete',
    slot: 'deepseek',
  })
  expect(removed.active).toBeNull()
  expect(removed.others).toEqual([gem])
  expect(removed.publish?.guideAuto).toEqual([])
})
it('换自定义来源不能沿用旧 Key，两个接口即使同源也不能误拿其他配置', () => {
  const input = { model: 'm', apiKey: '', extraBody: '', baseUrl: 'https://other.example/v1' }
  expect(configure('custom', input, { ...gem, slot: 'custom' })).toMatchObject({ ok: false })
  expect(configure('custom', { ...input, baseUrl: gem.baseUrl }, gem)).toMatchObject({ ok: false })
})
it('测试与运行时均采用编辑后的官方模型及参数，拒绝读取半切换的服务', async () => {
  const resolved = configure(
    'deepseek',
    { model: 'chosen', apiKey: '', extraBody: '{"max_tokens":1250}', baseUrl: '' },
    active().active,
  )
  if (!resolved.ok) throw Error(resolved.error)
  expect(resolved.config.model).toBe('chosen')
  const next = transition(active(), { kind: 'save', profile: resolved.profile })
  const store = createMemoryStore({ capacityBytes: 500, now: Date.now })
  await store.putKey(next.active!)
  expect(await guideEngine(next.publish!.guide, store)).toMatchObject({
    model: 'chosen',
    outputLimit: 1250,
  })
  expect(await guideEngine(DEFAULT_PREFS, store)).toBeNull()
})
it('旧 Google 配置识别来源并保留原参数，非标准路径留在自定义接口', () => {
  const { slot: _, extraBody: __, ...record } = gem
  const upgraded = catalogue(record, [], {
    guide: { ...DEFAULT_PREFS, provider: 'custom', extraBody: '{"stream":false}' },
  })
  expect(upgraded.active).toMatchObject({ slot: 'gemini', extraBody: '{"stream":false}' })
  expect(catalogue({ ...record, baseUrl: record.baseUrl + 'else' }, [], {}).active?.slot).toBe(
    'custom',
  )
})
