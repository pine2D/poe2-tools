import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { platform } from '../src/platform'
import { openPopup, pageContext } from '../src/popup/context'
import { guidePlatform } from '../src/popup/guide-platform'

afterEach(() => {
  document.body.replaceChildren()
  window.dispatchEvent(new Event('pagehide'))
})

it.each([
  ['https://mobalytics.gg/poe-2/builds/test?stage=1', 'guide'],
  ['https://maxroll.gg/poe2/guides/abc', 'guide'],
  ['https://www.poe2.com/builds/abc', 'guide'],
  ['https://www.poe-vault.com/poe2/guides/abc', 'guide'],
  ['https://domistae.github.io/poe2-leveling/', 'guide'],
  ['https://mobalytics.gg/poe-2/', 'web'],
  ['https://beta.craftofexile.com/', 'coe'],
  ['chrome://extensions', 'restricted'],
  ['file:///x', 'restricted'],
])('按当前标签页区分入口 %s', (url, kind) => expect(pageContext(url).kind).toBe(kind))

async function mount(prefs: Record<string, unknown>) {
  document.body.innerHTML = readFileSync('apps/poe2-extension/popup.html', 'utf8')
    .split('<body>')[1]!
    .split('<script')[0]!
  const write = vi.fn(async () => {})
  const selection = vi.fn(async () => ({ ok: true }))
  const popup = vi.fn(async () => ({ ok: true, missingService: true }))
  const activeTab = async () => ({
    id: 7,
    loading: false,
    url: 'https://mobalytics.gg/poe-2/builds/demo',
  })
  await openPopup(
    document,
    { ...platform, activeTab },
    {
      ...guidePlatform,
      startup: async () => prefs,
      read: async () => undefined,
      write,
      selection,
      popup,
    },
    vi.fn(),
  )
  return { write, selection, popup }
}
it('初次进入明确选服再读取攻略，不自动调用翻译', async () => {
  const r = await mount({})
  expect(r.popup).not.toHaveBeenCalled()
  document.querySelector<HTMLButtonElement>('[data-realm="zh-TW"]')!.click()
  document.querySelector<HTMLButtonElement>('#begin')!.click()
  await vi.waitFor(() =>
    expect(document.querySelector('#guide')?.textContent).toContain('设置正文翻译'),
  )
  expect(r.write).toHaveBeenCalledWith('guideLocale', 'zh-TW')
  expect(r.popup).toHaveBeenCalledExactlyOnceWith(
    7,
    '/poe-2/builds/demo',
    'status',
    undefined,
    false,
  )
  expect(r.selection).not.toHaveBeenCalled()
})
it('有旧设置时直接使用当前服，普通网页入口不混在攻略里', async () => {
  const r = await mount({ settings: { enabled: true } })
  expect(document.querySelector('#locale')?.textContent).toBe('国服简体')
  expect(document.querySelectorAll('section:not([hidden])')).toHaveLength(1)
  expect(r.write).not.toHaveBeenCalled()
})
