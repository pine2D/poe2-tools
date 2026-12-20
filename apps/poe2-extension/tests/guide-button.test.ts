import { afterEach, expect, it, vi } from 'vitest'
import type { PopupState } from '../src/extract/popup-state'
import { setupGuideButton } from '../src/popup/guide-button'

const estimate = { count: 2, chars: 36, stamp: 'current' }
const idle: PopupState = {
  ok: true,
  provider: 'test.example',
  plans: { start: estimate },
  remaining: 2,
  total: 2,
}
const fixture = async (state: PopupState = idle) => {
  document.body.innerHTML = '<section id="guide"></section>'
  const popup = vi.fn(
    async (
      _id: number,
      _path: string,
      action: string,
      _stamp?: string,
      _remember?: boolean,
    ): Promise<PopupState> => (action === 'status' ? state : { ok: true }),
  )
  const close = vi.fn()
  const selection = vi.fn(async (_tab: number, action: string) => ({
    ok: true,
    enabled: action === 'enable',
  }))
  const write = vi.fn(async (_key: string, _value: unknown) => {})
  const destroy = await setupGuideButton(
    document,
    {
      popup,
      read: async (key) => (key === 'guideDisabled' ? ['mobalytics', 'vault'] : []),
      write,
      selection,
    },
    close,
    5,
    '/poe-2/builds/test',
    'mobalytics',
  )
  return { popup, close, destroy, selection, write }
}
afterEach(() => {
  document.body.replaceChildren()
  vi.useRealTimers()
})
const find = (name: string) =>
  Array.from(document.querySelectorAll('a,button')).find(
    (b) => b.textContent === name,
  ) as HTMLElement
it('等待译文与已经超时分开提示，超时仍可主动重试', async () => {
  const r = await fixture({ ...idle, active: true, wait: '等待译文' })
  expect(document.body.textContent).toContain('等待译文')
  expect(find('暂停翻译')).toBeTruthy()
  r.destroy()
  const failed = await fixture({
    ...idle,
    failed: 2,
    remaining: 0,
    error: '网关超时（504），请稍后重试。',
    plans: { retry: estimate },
  })
  expect(document.body.textContent).toContain('网关超时（504）')
  expect(find('重试 2 段')).toBeTruthy()
  failed.destroy()
})
it('首次发送原位确认，取消键获焦，Esc 退回原操作，确认前不发送', async () => {
  const { popup, close } = await fixture()
  find('翻译当前攻略').click()
  expect(document.body.textContent).toContain('test.example 发送 2 段')
  expect(document.body.textContent).toContain('36 字符')
  expect(document.activeElement).toBe(find('取消'))
  expect(popup).toHaveBeenCalledTimes(1)
  document.activeElement?.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
  )
  expect(document.activeElement).toBe(find('翻译当前攻略'))
  find('翻译当前攻略').click()
  find('开始翻译').click()
  find('开始翻译').click()
  await vi.waitFor(() => expect(close).toHaveBeenCalledTimes(1))
  expect(popup).toHaveBeenCalledTimes(2)
  expect(popup).toHaveBeenLastCalledWith(5, '/poe-2/builds/test', 'start', 'current', false)
})
it('缺服务直达配置。已有缓存仍能读原文。无应答不伪造可译状态', async () => {
  await fixture({ ok: true, missingService: true })
  expect(find('设置正文翻译').getAttribute('href')).toBe('sites.html#guide')
  expect(find('查看原文')).toBeTruthy()
  await fixture({ ok: false })
  expect(find('重新连接')).toBeTruthy()
  expect(find('翻译当前攻略')).toBeUndefined()
})
it('原文中途打开弹窗，主操作只显示已有中文', async () => {
  const { popup } = await fixture({ ...idle, original: true })
  find('显示中文').click()
  expect(popup.mock.calls.at(-1)?.[2]).toBe('toggle')
})
it.each([{ localOnly: true }, { settled: true, complete: false }])(
  '本地页和已结束的缺词页保留原文切换，不弹收费确认 %j',
  async (s) => {
    await fixture({ ok: true, ...s })
    expect(find('查看原文')).toBeTruthy()
    expect(find('重试')).toBeUndefined()
    expect(find('翻译当前攻略')).toBeUndefined()
  },
)
it('补译、重试与全部剩余分开，只有隐藏时才显示恢复悬浮球', async () => {
  const { popup } = await fixture({
    ...idle,
    orbHidden: true,
    failed: 2,
    remaining: 10,
    plans: {
      start: { ...estimate, count: 12 },
      retry: estimate,
      added: { ...estimate, stamp: 'new' },
    },
  })
  expect(find('仅重试 2 段')).toBeTruthy()
  expect(find('翻译剩余 12 段')).toBeTruthy()
  expect(find('显示悬浮球')).toBeTruthy()
  find('翻译新增 2 段').click()
  find('开始翻译').click()
  expect(popup.mock.calls.at(-1)?.slice(2)).toEqual(['added', 'new', false])
})
it('追加用量使用原页单据和实际字数，不送普通启动动作', async () => {
  const { popup } = await fixture({
    ...idle,
    used: 920,
    limit: 1000,
    offer: { ...estimate, provider: 'host.example', ticket: 7 },
  })
  expect(document.body.textContent).toContain('host.example')
  expect(document.body.textContent).toContain('36 字符')
  find('继续翻译 2 段').click()
  expect(popup.mock.calls.at(-1)?.slice(2, 4)).toEqual(['approve', 'current'])
})
it.each([
  [1, '发送 2 段，其中 1 段需要重试'],
  [2, '重发未译完的 2 段'],
] as const)('追加确认写明重试范围（%i 段），仍须用户确认', async (retryCount, label) => {
  const { popup, destroy } = await fixture({
    ...idle,
    used: 1000,
    limit: 1000,
    offer: { ...estimate, provider: 'host.example', ticket: 7, retryCount },
  })
  try {
    expect(document.body.textContent).toContain(
      `将向 host.example ${label}，最多 36 字符，可能产生费用。`,
    )
    expect(popup).toHaveBeenCalledTimes(1)
    find('继续翻译 2 段').click()
    expect(popup.mock.calls.at(-1)?.slice(2, 4)).toEqual(['approve', 'current'])
  } finally {
    destroy()
  }
})
it('按原页当前进度更新，关窗取消后续查询', async () => {
  vi.useFakeTimers()
  const r = await fixture({ ...idle, active: true, total: 6, done: 2 })
  find('test.example').focus()
  r.popup.mockResolvedValue({ ...idle, active: true, total: 6, done: 3 })
  await vi.advanceTimersByTimeAsync(1000)
  expect(document.querySelector('progress')?.value).toBe(3)
  expect(document.activeElement).toBe(find('test.example'))
  r.destroy()
  const calls = r.popup.mock.calls.length
  await vi.advanceTimersByTimeAsync(2000)
  expect(r.popup).toHaveBeenCalledTimes(calls)
})
it('本地汉化关闭时独立使用本页划词，恢复汉化只改本站', async () => {
  const r = await fixture({ ok: true, disabled: true })
  const temp = document.querySelector<HTMLInputElement>('[role=switch]')!
  await vi.waitFor(() => expect(temp.disabled).toBe(false))
  expect(temp.checked).toBe(false)
  temp.click()
  await vi.waitFor(() => expect(temp.disabled).toBe(false))
  expect(r.selection).toHaveBeenLastCalledWith(5, 'enable')
  expect(temp.checked).toBe(true)
  temp.click()
  await vi.waitFor(() => expect(r.selection).toHaveBeenLastCalledWith(5, 'disable'))
  expect(r.write).not.toHaveBeenCalled()
  find('开启本地汉化').click()
  await vi.waitFor(() => expect(r.write).toHaveBeenCalledWith('guideDisabled', ['vault']))
  expect(r.popup).toHaveBeenCalledTimes(1)
})
it('准备过久时给出重连，不能一直显示等待', async () => {
  vi.useFakeTimers()
  const r = await fixture({ ok: true, loading: true })
  await vi.advanceTimersByTimeAsync(12500)
  expect(find('重新连接')).toBeTruthy()
  r.destroy()
})
it('服务中止后优先重试已发段，翻译剩余放在次要位置', async () => {
  await fixture({
    ...idle,
    failed: 2,
    error: '账户余额不足',
    plans: { retry: estimate, start: { ...estimate, count: 4 } },
  })
  expect(document.querySelector('.primary')?.textContent).toBe('重试 2 段')
  expect(find('翻译剩余 4 段')).toBeTruthy()
})
it('Key 被拒绝时就地修正，保留重试而不把未发段算进重试', async () => {
  await fixture({
    ...idle,
    failed: 2,
    error: 'Key 无效或没有权限',
    plans: { retry: estimate, start: { ...estimate, count: 4 } },
  })
  expect(find('修改 API Key').getAttribute('href')).toBe('sites.html#guide')
  expect(find('重试 2 段')).toBeTruthy()
})
