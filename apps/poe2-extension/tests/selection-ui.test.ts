import { afterEach, expect, it, vi } from 'vitest'
import { installSelection } from '../src/selection/bubble'
import type { SelectionResult } from '../src/selection/protocol'

function required<T>(value: T | null | undefined): T {
  if (value == null) throw new Error('missing fixture')
  return value
}
let dispose = () => {}
afterEach(() => {
  dispose()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})
const trusted = (event: Event) => {
  Object.defineProperty(event, 'isTrusted', { value: true })
  return event
}
function setup(text = 'Keep moving through this area.') {
  document.body.innerHTML = '<p></p>'
  required(document.querySelector('p')).textContent = text
  const range = document.createRange()
  range.selectNodeContents(required(document.querySelector('p')))
  const selection = required(window.getSelection())
  selection.removeAllRanges()
  selection.addRange(range)
  const run = vi.fn(
    async (_b, _signal): Promise<SelectionResult> => ({
      ok: true,
      text: '继续穿过这片区域。',
      origin: 'engine',
      issues: [],
      usage: '本地测试',
    }),
  )
  dispose = installSelection(document, window, run).destroy
  document.dispatchEvent(trusted(new Event('pointerup')))
  const root = required(required(document.querySelector('[data-poe2-selection]')).shadowRoot)
  return { root, run, range }
}
it('保留的英文名可复制，只有单独点 AI 解释后才显示说明，正文不变化', async () => {
  const { root, run } = setup('Veyrith Nox')
  const button = required(root.querySelector<HTMLButtonElement>('[data-action=translate]'))
  run.mockResolvedValueOnce({
    ok: true,
    origin: 'preserved',
    text: 'Veyrith Nox',
    explainable: true,
    usage: '',
    issues: [],
  })
  button.dispatchEvent(trusted(new MouseEvent('click')))
  await vi.waitFor(() => expect(button.textContent).toBe('AI 解释'))
  expect(button.hidden).toBe(false)
  expect(root.querySelector('.output')?.textContent).toBe('Veyrith Nox')
  button.click()
  expect(run).toHaveBeenCalledTimes(1)
  run.mockResolvedValueOnce({
    ok: true,
    origin: 'explanation',
    text: '无法确认具体效果。',
    usage: '',
    issues: [],
  })
  button.dispatchEvent(trusted(new MouseEvent('click')))
  await vi.waitFor(() => expect(root.textContent).toContain('无法确认具体效果。'))
  expect(run).toHaveBeenLastCalledWith(
    expect.objectContaining({ text: 'Veyrith Nox' }),
    expect.any(AbortSignal),
    'explain',
  )
  expect(root.querySelector('.output')?.textContent).toBe('Veyrith Nox')
  expect(document.querySelector('p')?.textContent).toBe('Veyrith Nox')
  expect(button.hidden).toBe(true)
})
it('选择与伪造点击零请求，真实点击才请求；只按纯文本显示', async () => {
  const { root, run } = setup()
  expect(run).not.toHaveBeenCalled()
  const start = required(root.querySelector<HTMLButtonElement>('[data-action="translate"]'))
  start.click()
  expect(run).not.toHaveBeenCalled()
  run.mockResolvedValue({
    ok: true,
    text: '<img src=x> 继续',
    origin: 'engine',
    issues: [],
    usage: '',
  })
  start.dispatchEvent(trusted(new MouseEvent('click')))
  await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1))
  await vi.waitFor(() => expect(root.textContent).toContain('<img src=x> 继续'))
  expect(root.querySelector('img')).toBeNull()
})
it('关闭取消请求，晚到结果不能复活气泡；Esc 恢复页面', async () => {
  const { root, run } = setup()
  let finish!: (r: SelectionResult) => void
  run.mockImplementation(async (_, signal) => {
    const result = await new Promise<SelectionResult>((resolve) => {
      finish = resolve
    })
    expect(signal.aborted).toBe(true)
    return result
  })
  required(root.querySelector('[data-action="translate"]')).dispatchEvent(
    trusted(new MouseEvent('click')),
  )
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  finish({ ok: true, text: '旧结果', origin: 'engine', issues: [], usage: '' })
  await Promise.resolve()
  expect(document.querySelector('[data-poe2-selection]')).toBeNull()
})
it('选区变化后不发旧文本；输入与空选区不出现翻译入口', () => {
  const { root, run } = setup()
  required(document.querySelector('p')).textContent = 'Changed text'
  required(root.querySelector('[data-action="translate"]')).dispatchEvent(
    trusted(new MouseEvent('click')),
  )
  expect(run).not.toHaveBeenCalled()
  required(window.getSelection()).removeAllRanges()
  document.dispatchEvent(trusted(new Event('pointerup')))
  expect(document.querySelector('[data-poe2-selection]')).toBeNull()
})

it.each(['source', 'navigation'])(
  '完成后的气泡遇到 %s 变化也会退出，不保留旧译文',
  async (reason) => {
    vi.useFakeTimers()
    const originalUrl = window.location.href
    try {
      const { root } = setup()
      root
        .querySelector('[data-action="translate"]')
        ?.dispatchEvent(trusted(new MouseEvent('click')))
      await vi.advanceTimersByTimeAsync(1)
      expect(root.querySelector('.output')?.textContent).toBe('继续穿过这片区域。')
      if (reason === 'source') document.querySelector('p')?.remove()
      else window.history.pushState({}, '', '/next-guide')
      await vi.advanceTimersByTimeAsync(500)
      expect(document.querySelector('[data-poe2-selection]')).toBeNull()
    } finally {
      dispose()
      window.history.replaceState({}, '', originalUrl)
      vi.useRealTimers()
    }
  },
)

function selectMore(text: string) {
  const p = document.createElement('p')
  p.textContent = text
  document.body.append(p)
  const range = document.createRange()
  range.selectNodeContents(p)
  const selection = required(window.getSelection())
  selection.removeAllRanges()
  selection.addRange(range)
  document.dispatchEvent(trusted(new Event('pointerup')))
  return required(
    required([...document.querySelectorAll('[data-poe2-selection]')].at(-1)).shadowRoot,
  )
}
it('并行气泡互不取消，置顶高于后创建的普通气泡，关闭只取消对应请求', async () => {
  const { root, run } = setup()
  const pending: { signal: AbortSignal; finish: (r: SelectionResult) => void }[] = []
  run.mockImplementation((_b, signal) => new Promise((finish) => pending.push({ signal, finish })))
  required(root.querySelector('[data-action=translate]')).dispatchEvent(
    trusted(new MouseEvent('click')),
  )
  required(root.querySelector('[data-action=pin]')).dispatchEvent(trusted(new MouseEvent('click')))
  const second = selectMore('Keep another useful item.')
  required(second.querySelector('[data-action=translate]')).dispatchEvent(
    trusted(new MouseEvent('click')),
  )
  expect(document.querySelectorAll('[data-poe2-selection]')).toHaveLength(2)
  expect(required(pending[0]).signal.aborted).toBe(false)
  expect(Number((root.host as HTMLElement).style.zIndex)).toBeGreaterThan(
    Number((second.host as HTMLElement).style.zIndex),
  )
  required(second.querySelector('[data-action=close]')).dispatchEvent(
    trusted(new MouseEvent('click')),
  )
  expect(required(pending[1]).signal.aborted).toBe(true)
  expect(required(pending[0]).signal.aborted).toBe(false)
  required(pending[0]).finish({
    ok: true,
    text: '保留第一段',
    origin: 'engine',
    issues: [],
    usage: '',
  })
  await vi.waitFor(() => expect(root.querySelector('.output')?.textContent).toBe('保留第一段'))
})
it('拖动/键盘移动后调整视口仍保留气泡，位置受约束且不发请求', () => {
  const { root, run } = setup()
  const handle = required(root.querySelector<HTMLElement>('[data-action=move]'))
  const host = root.host as HTMLElement
  const before = parseFloat(host.style.left)
  handle.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
  )
  expect(parseFloat(host.style.left)).toBeGreaterThan(before)
  handle.dispatchEvent(
    new PointerEvent('pointerdown', {
      pointerId: 1,
      button: 0,
      clientX: 100,
      clientY: 100,
      bubbles: true,
    }),
  )
  handle.dispatchEvent(
    new PointerEvent('pointermove', { pointerId: 1, clientX: -900, clientY: -900, bubbles: true }),
  )
  handle.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true }))
  expect(parseFloat(host.style.left)).toBe(12)
  expect(parseFloat(host.style.top)).toBe(12)
  window.dispatchEvent(new Event('resize'))
  expect(host.isConnected).toBe(true)
  expect(run).not.toHaveBeenCalled()
})
it('新划词入口可在置顶结果前操作，展开后恢复结果的置顶顺序', () => {
  const { root } = setup()
  required(root.querySelector('[data-action=translate]')).dispatchEvent(
    trusted(new MouseEvent('click')),
  )
  required(root.querySelector('[data-action=pin]')).dispatchEvent(trusted(new MouseEvent('click')))
  const second = selectMore('Another passage to translate.')
  const firstZ = () => Number((root.host as HTMLElement).style.zIndex)
  const secondZ = () => Number((second.host as HTMLElement).style.zIndex)
  expect(secondZ()).toBeGreaterThan(firstZ())
  required(second.querySelector('[data-action=translate]')).dispatchEvent(
    trusted(new MouseEvent('click')),
  )
  expect(firstZ()).toBeGreaterThan(secondZ())
})
it('6 个置顶气泡满额时不删除旧结果；关闭后才接受新选区', () => {
  const { root, run } = setup()
  let current = root
  for (let i = 0; i < 6; i++) {
    if (i) current = selectMore(`Keep item number ${i}.`)
    required(current.querySelector('[data-action=pin]')).dispatchEvent(
      trusted(new MouseEvent('click')),
    )
  }
  selectMore('This seventh item must wait.')
  expect(document.querySelectorAll('[data-poe2-selection]')).toHaveLength(6)
  expect(current.textContent).toContain('请先关闭一个')
  expect(run).not.toHaveBeenCalled()
  required(root.querySelector('[data-action=close]')).dispatchEvent(
    trusted(new MouseEvent('click')),
  )
  const next = selectMore('Now the next item fits.')
  expect(next.querySelector('[data-action=translate]')).not.toBeNull()
  expect(document.querySelectorAll('[data-poe2-selection]')).toHaveLength(6)
})

it('超长选区提示置顶后也随原文失效清理，不永久占用名额', async () => {
  vi.useFakeTimers()
  try {
    setup()
    const root = selectMore('a'.repeat(6001))
    required(root.querySelector('[data-action=pin]')).dispatchEvent(
      trusted(new MouseEvent('click')),
    )
    document.body.replaceChildren()
    await vi.advanceTimersByTimeAsync(500)
    expect(document.querySelector('[data-poe2-selection]')).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

it('完成后复制/置顶/关闭是有中文名称的统一 SVG，译文在原文折叠之前', async () => {
  const { root } = setup()
  required(root.querySelector('[data-action=translate]')).dispatchEvent(
    trusted(new MouseEvent('click')),
  )
  await vi.waitFor(() => expect(root.querySelector('.output')?.textContent).toContain('继续'))
  for (const [action, label] of [
    ['copy', '复制译文'],
    ['pin', '置顶译文'],
    ['close', '关闭译文'],
  ]) {
    const b = required(root.querySelector(`[data-action=${action}]`))
    expect(b.getAttribute('aria-label')).toBe(label)
    expect(b.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
  }
  const panel = required(root.querySelector('.panel'))
  const children = [...panel.children]
  expect(children.indexOf(required(root.querySelector('.output')))).toBeLessThan(
    children.indexOf(required(root.querySelector('details'))),
  )
})

it('回查命中具体词条，能原位展开所属原段，按住 Alt 的临时卡松开即收起', async () => {
  document.body.innerHTML = '<p>旋风斩</p>'
  const text = required(document.querySelector('p')?.firstChild)
  const range = document.createRange()
  range.selectNodeContents(text)
  const translate = vi.fn()
  const events = { addListener: vi.fn(), removeListener: vi.fn() }
  vi.stubGlobal('chrome', {
    storage: { local: { get: async () => ({ readerAlt: true }) }, onChanged: events },
  })
  vi.stubGlobal('__guideEnglish', () => 'Cyclone')
  const active = installSelection(document, window, translate, {
    guide: true,
    hover: () => range,
    paragraph: () => 'Use Cyclone here.',
  })
  try {
    await Promise.resolve()
    required(text.parentElement).dispatchEvent(
      trusted(new MouseEvent('pointerover', { altKey: true, bubbles: true })),
    )
    const root = required(document.querySelector('[data-poe2-selection]')?.shadowRoot)
    expect(root.querySelector('.output')?.textContent).toBe('Cyclone')
    expect(root.querySelector('.source')?.textContent).toBe('Use Cyclone here.')
    expect(root.querySelector('details')?.hidden).toBe(false)
    expect(translate).not.toHaveBeenCalled()
    document.dispatchEvent(trusted(new KeyboardEvent('keyup', { key: 'Alt' })))
    expect(root.host.isConnected).toBe(false)
  } finally {
    active.destroy()
    vi.unstubAllGlobals()
  }
})
it('划词配置服务返回后只恢复选文，切换服务使旧确认失效', async () => {
  document.body.innerHTML = '<p>Stay near the waypoint.</p>'
  let changed = (changes: object, area: string) => {}
  const open = vi.fn(async () => ({ ok: true }))
  vi.stubGlobal('chrome', {
    runtime: { sendMessage: open },
    storage: {
      local: { get: async () => ({ readerSelection: 'auto' }) },
      onChanged: {
        addListener: (f: typeof changed) => {
          changed = f
        },
        removeListener: vi.fn(),
      },
    },
  })
  const run = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, setup: true, needsAction: true })
    .mockResolvedValueOnce({ ok: false, needsAction: true, receiver: 'A', target: 'a' })
    .mockResolvedValueOnce({ ok: false, needsAction: true, receiver: 'B', target: 'b' })
  const ui = installSelection(document, window, run, { guide: true })
  try {
    await Promise.resolve()
    const root = selectMore('Read the next chapter.')
    const start = required(root.querySelector<HTMLButtonElement>('[data-action=translate]'))
    const click = () => start.dispatchEvent(trusted(new MouseEvent('click')))
    await vi.waitFor(() => expect(start.textContent).toContain('设置翻译服务'))
    click()
    expect(open).toHaveBeenCalledOnce()
    changed({ readerServiceRevision: {} }, 'local')
    await vi.waitFor(() => expect(start.textContent).toBe('翻译选文'))
    click()
    expect(root.querySelector('[role=status]:not([hidden])')?.textContent).toContain('向 A')
    changed({ readerServiceRevision: {} }, 'local')
    await vi.waitFor(() => expect(start.textContent).toBe('翻译选文'))
    expect(run.mock.calls.map((c) => c[2])).toEqual(['lookup', 'lookup', 'lookup'])
  } finally {
    ui.destroy()
    vi.unstubAllGlobals()
  }
})
const pressCard = (root: ShadowRoot, action: string) =>
  required(root.querySelector('[data-action=' + action + ']')).dispatchEvent(
    trusted(new MouseEvent('click')),
  )
const emptyClick = () => {
  window.getSelection()?.removeAllRanges()
  document.dispatchEvent(trusted(new Event('pointerup')))
}
it('移动过的译文在请求完成后保留，未移动的请求取消后点空白收起', async () => {
  const { root, run } = setup()
  pressCard(root, 'translate')
  required(root.querySelector('[data-action=move]')).dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowRight' }),
  )
  await vi.waitFor(() =>
    expect(root.querySelector('.output')?.textContent).toBe('继续穿过这片区域。'),
  )
  emptyClick()
  expect(root.host.isConnected).toBe(true)
  run.mockImplementationOnce(() => new Promise(() => {}))
  const second = selectMore('Another part of the page.')
  pressCard(second, 'translate')
  pressCard(second, 'cancel')
  emptyClick()
  expect(second.host.isConnected).toBe(false)
})
it('独立词条双向查词都是短卡且无重复原文，指针移入不触发定位', async () => {
  const { root, run } = setup('Cyclone')
  run.mockResolvedValueOnce({
    ok: true,
    text: '旋风斩',
    origin: 'dictionary',
    usage: '',
    issues: [],
  })
  pressCard(root, 'translate')
  await vi.waitFor(() => expect(root.querySelector('.short')).not.toBeNull())
  expect(root.querySelector('details')?.hidden).toBe(true)
  expect(root.querySelector<HTMLElement>('.panel')?.onpointerenter).toBeFalsy()
  vi.stubGlobal('__guideEnglish', () => 'Cyclone')
  try {
    dispose()
    dispose = installSelection(document, window, run, { paragraph: () => 'Cyclone' }).destroy
    const second = selectMore('旋风斩')
    pressCard(second, 'translate')
    expect(second.querySelector('.short .caption')?.textContent).toBe('旋风斩')
    expect(second.querySelector('details')?.hidden).toBe(true)
  } finally {
    vi.unstubAllGlobals()
  }
})
it('改服务时丢弃旧的本地查询，原来的解释请求不能变成翻译或记到新服务', async () => {
  let change = (c: object, area: string) => {}
  const set = vi.fn()
  vi.stubGlobal('chrome', {
    storage: {
      local: { get: async () => ({ readerSelection: 'auto' }), set },
      onChanged: {
        addListener: (f: typeof change) => {
          change = f
        },
        removeListener: vi.fn(),
      },
    },
  })
  let finish!: (result: SelectionResult) => void
  const kept = {
    ok: true,
    origin: 'preserved',
    text: 'Veyrith Nox',
    explainable: true,
    usage: '',
    issues: [],
  } as const
  const run = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          finish = r
        }),
    )
    .mockResolvedValueOnce({ ...kept, target: 'b', receiver: 'B' })
    .mockResolvedValueOnce({
      ok: false,
      needsAction: true,
      message: '翻译服务已更换，请重新确认。',
      receiver: 'C',
      target: 'c',
    })
  dispose = installSelection(document, window, run, { guide: true }).destroy
  try {
    await Promise.resolve()
    const root = selectMore('Veyrith Nox')
    change({ readerServiceRevision: {} }, 'local')
    await Promise.resolve()
    finish({ ...kept, target: 'a', receiver: 'A' })
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2))
    pressCard(root, 'translate')
    expect(root.textContent).toContain('向 B')
    pressCard(root, 'translate')
    await vi.waitFor(() => expect(root.textContent).toContain('向 C'))
    expect(root.querySelector('[data-action=translate]')?.textContent).toBe('确认解释')
    expect(run.mock.calls.map((c) => c[2])).toEqual(['lookup', 'lookup', 'explain'])
    expect(set).not.toHaveBeenCalled()
  } finally {
    dispose()
    dispose = () => {}
    vi.unstubAllGlobals()
  }
})
