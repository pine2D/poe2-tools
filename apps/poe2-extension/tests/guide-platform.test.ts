import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_PREFS } from '../src/guide/prefs'
import { guidePlatform } from '../src/popup/guide-platform'

const fakeChrome = {
  tabs: { sendMessage: vi.fn() },
  storage: { local: { get: vi.fn(), set: vi.fn() } },
}
beforeEach(() => {
  vi.stubGlobal('chrome', fakeChrome)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('将指令绑定到当前攻略路径', async () => {
  fakeChrome.tabs.sendMessage.mockResolvedValue({ ok: true })
  await guidePlatform.command(5, '/test', 'start')
  expect(fakeChrome.tabs.sendMessage).toHaveBeenCalledWith(5, { path: '/test', action: 'start' })
})
it('偏好读写只用 storage.local 的 guide 键，非法值回到默认', async () => {
  fakeChrome.storage.local.get.mockResolvedValue({
    guide: { charLimit: -1, noticeVersion: '0.5.0' },
  })
  await expect(guidePlatform.readGuidePrefs()).resolves.toEqual({
    ...DEFAULT_PREFS,
    noticeVersion: '0.5.0',
  })
  expect(fakeChrome.storage.local.get).toHaveBeenCalledWith('guide')
  fakeChrome.storage.local.set.mockResolvedValue(undefined)
  await guidePlatform.writeGuidePrefs(DEFAULT_PREFS)
  expect(fakeChrome.storage.local.set).toHaveBeenCalledWith({ guide: DEFAULT_PREFS })
})

it('没有活动页地址时向攻略脚本取当前路径，无需扩大浏览权限', async () => {
  const url = 'https://mobalytics.gg/poe-2/builds/example'
  vi.stubGlobal('chrome', {
    tabs: { query: async () => [{ id: 7 }], sendMessage: fakeChrome.tabs.sendMessage },
  })
  fakeChrome.tabs.sendMessage.mockResolvedValue({ ok: true, url })
  expect(await guidePlatform.activeUrl()).toBe(url)
  expect(fakeChrome.tabs.sendMessage).toHaveBeenCalledWith(7, { action: 'guide-location' })
})
