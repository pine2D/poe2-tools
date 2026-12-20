import { expect, it, vi } from 'vitest'
import { orb } from '../src/extract/orb'
import { type ReaderView, readingState } from '../src/extract/reader-state'

function mount() {
  const attach = vi.spyOn(Element.prototype, 'attachShadow')
  const command = vi.fn()
  const ui = orb(command, vi.fn())
  const root = attach.mock.results.at(-1)?.value as ShadowRoot
  attach.mockRestore()
  const render = (data: Partial<ReaderView> = {}) =>
    ui.update({
      ...readingState([{}, {}], {
        ask: false,
        active: false,
        setup: false,
        original: false,
        paused: false,
      }),
      missingService: false,
      ending: false,
      offerCount: 0,
      stalled: 0,
      added: 0,
      original: false,
      paused: false,
      consent: false,
      following: false,
      status: '',
      detail: '',
      wait: '',
      slow: false,
      elapsed: 0,
      located: false,
      reviewDetail: '',
      cached: 0,
      ...data,
    })
  const act = (a: string) => root.querySelector<HTMLButtonElement>('[data-act="' + a + '"]')
  return { ...ui, root, render, command, act }
}
it('已有译文时浮球只切换显示，补译入口单独列出，脚本点击不能发送', () => {
  const ui = mount()
  try {
    ui.render({ action: 'toggle', added: 2, done: 3, remaining: 2 })
    const ball = ui.root.querySelector<HTMLButtonElement>('.ball')!
    expect(ball.title).toBe('查看原文')
    expect(ui.act('added')?.textContent).toContain('翻译新增 2 段')
    ui.act('added')?.click()
    expect(ui.command).not.toHaveBeenCalled()
    ui.open(true)
    expect(ui.act('hide-once')?.getAttribute('aria-label')).toBe('暂时隐藏浮球')
    ui.render({ action: 'pause', busy: true, done: 1, total: 3, stalled: 17 })
    expect(ball.textContent).toContain('1/3')
    expect(ui.act('pause')?.textContent).toContain('暂停')
    expect(ui.act('stop')?.textContent).toBe('停止')
    ui.open(false)
    expect(ui.root.textContent).toContain('已等待 17 秒')
    ui.render({ action: 'pause', busy: true, done: 1, total: 3, stalled: 21, wait: '等待译文' })
    expect(ui.root.textContent).toContain('等待译文 21 秒')
    ui.render({ action: 'issues', failed: 1, failure: '网关超时（504），请稍后重试。' })
    ui.show('issues')
    expect(ui.root.textContent).toContain('网关超时（504）')
  } finally {
    ui.destroy()
  }
})
it('浮球原位显示实际收件方与范围，重译不提供免确认，Esc 返回星标', () => {
  const ui = mount()
  try {
    ui.render({
      request: { stamp: 'one', provider: 'example.org', chars: 231, count: 2, action: 'force' },
    })
    ui.show('confirm')
    const panel = ui.root.querySelector<HTMLElement>('.panel')!
    expect(panel.textContent).toContain('example.org')
    expect(panel.textContent).toContain('2 段')
    expect(panel.querySelector('input')).toBeNull()
    ui.act('dismiss')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(panel.hidden).toBe(true)
    expect(ui.root.activeElement).toBe(ui.root.querySelector('.ball'))
  } finally {
    ui.destroy()
  }
})

it('触摸离开不关闭工具栏，收尾期间不显示重译和划词方式', () => {
  vi.useFakeTimers()
  const ui = mount()
  try {
    ui.render({ ending: true, canRetranslate: true, done: 1 })
    ui.open(true)
    const wrap = ui.root.querySelector<HTMLElement>('.wrap')!
    const leave = new Event('pointerleave')
    Object.defineProperty(leave, 'pointerType', { value: 'touch' })
    wrap.onpointerleave?.(leave as PointerEvent)
    vi.advanceTimersByTime(300)
    expect(ui.root.querySelector<HTMLElement>('.bar')?.hidden).toBe(false)
    ui.show('more')
    expect(ui.act('force')).toBeNull()
    expect(ui.act('selection')).toBeNull()
    expect(ui.act('toggle')).not.toBeNull()
  } finally {
    ui.destroy()
    vi.useRealTimers()
  }
})
