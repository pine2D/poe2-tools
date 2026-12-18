import { expect, it, vi } from 'vitest'
import { setupGuideButton } from '../src/popup/guide-button'

const api = (url: string) => ({
  activeTab: async () => ({ id: 5 }),
  activeUrl: async () => url,
  command: vi.fn(async () => ({ ok: true })),
  read: vi.fn(),
  write: vi.fn(),
})
it('站外页面不展示攻略入口', async () => {
  document.body.innerHTML = '<button id="translate" hidden></button>'
  await setupGuideButton(document, api('https://example.com'), vi.fn())
  expect(document.querySelector('button')?.hidden).toBe(true)
})

it('停止后主按钮可重试未翻译内容', async () => {
  document.body.innerHTML = '<button id="translate" hidden></button>'
  const a = api('https://mobalytics.gg/poe-2/builds/test')
  a.command.mockResolvedValue({ ok: true, failed: 2 } as { ok: boolean })
  await setupGuideButton(document, a, vi.fn())
  const b = document.querySelector('button')
  expect(b?.textContent).toBe('重试未翻译内容')
  b?.click()
  expect(a.command).toHaveBeenLastCalledWith(5, '/poe-2/builds/test', 'popup-start')
})

it('原文中途打开弹窗，主操作只显示已有中文', async () => {
  document.body.innerHTML = '<button id="translate" hidden></button>'
  const a = api('https://mobalytics.gg/poe-2/builds/test')
  a.command.mockResolvedValue({ ok: true, original: true } as { ok: boolean })
  await setupGuideButton(document, a, vi.fn())
  const b = document.querySelector('button')
  expect(b?.textContent).toBe('显示中文')
  expect(document.querySelector('.guide-notice')).toBeNull()
  b?.click()
  expect(a.command).toHaveBeenLastCalledWith(5, '/poe-2/builds/test', 'toggle')
})
it('未识别正文的网页只提供本地原文切换', async () => {
  document.body.innerHTML = '<button id="translate" hidden></button>'
  const a = api('https://maxroll.gg/poe2/build-guides/test')
  await setupGuideButton(
    document,
    { ...a, command: async () => ({ ok: true, localOnly: true, setup: true }) },
    vi.fn(),
  )
  expect(document.querySelector('#translate')?.textContent).toBe('恢复英文')
  expect(document.querySelector('.guide-notice')).toBeNull()
})
it('当前攻略一键启动，未经确认不启用自动翻译', async () => {
  document.body.innerHTML = '<button id="translate" hidden></button>'
  const a = api('https://mobalytics.gg/poe-2/builds/test')
  const close = vi.fn()
  await setupGuideButton(document, a, close)
  expect(document.querySelector('input')?.checked).toBe(false)
  document.querySelector('button')?.click()
  expect(a.command).toHaveBeenCalledWith(5, '/poe-2/builds/test', 'popup-start')
  await vi.waitFor(() => expect(close).toHaveBeenCalled())
})

it('仅剩未识别名称时仍切换原文，不重复提示调用模型', async () => {
  document.body.innerHTML = '<button id="translate" hidden></button>'
  const a = api('https://mobalytics.gg/poe-2/builds/test')
  await setupGuideButton(
    document,
    { ...a, command: async () => ({ ok: true, complete: false, settled: true }) },
    vi.fn(),
  )
  expect(document.querySelector('#translate')?.textContent).toBe('恢复英文')
  expect(document.querySelector('.guide-notice')).toBeNull()
})
