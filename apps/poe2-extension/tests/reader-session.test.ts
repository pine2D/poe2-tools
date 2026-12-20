import { afterEach, expect, it, vi } from 'vitest'
import { startQuick } from '../src/extract/quick'
import { clearOriginalHistory, readerUsageKey } from '../src/guide/prefs'

const shown = vi.hoisted(() => vi.fn())
const selection = vi.hoisted(() =>
  vi.fn((_parts: unknown, _translated: unknown, _connect: () => Promise<boolean>) => () => {}),
)
vi.mock('../src/extract/original', () => ({ originalSelection: selection }))
vi.mock('../src/extract/orb', () => ({
  orb: () => {
    const host = document.createElement('div')
    host.dataset.poe2GuideOwned = ''
    return {
      host,
      show: shown,
      open: vi.fn(),
      update: vi.fn(),
      place: vi.fn(),
      full: vi.fn(),
      destroy: () => host.remove(),
    }
  },
}))

afterEach(() => {
  vi.unstubAllGlobals()
  shown.mockClear()
  document.body.innerHTML = ''
})

async function start(
  options: Record<string, unknown> = {},
  site: 'mobalytics' | 'maxroll' = 'mobalytics',
  html = '<main><section><h2>Skill Gems</h2><p>Follow the first stage.</p></section></main>',
) {
  document.body.innerHTML = html
  const send = vi.fn(),
    set = vi.fn()
  let receive: (message: object) => void = () => {}
  let disconnect: () => void = () => {}
  vi.stubGlobal('chrome', {
    runtime: {
      connect: () => ({
        postMessage: send,
        onDisconnect: {
          addListener: (fn: typeof disconnect) => {
            disconnect = fn
          },
        },
        onMessage: {
          addListener: (fn: typeof receive) => {
            receive = fn
          },
        },
        disconnect: vi.fn(),
      }),
    },
    storage: { local: { get: async () => options, set } },
  })
  const reader = startQuick(site)
  await Promise.resolve()
  receive({ type: 'ready' })
  return { ...reader, send, set, receive: (m: object) => receive(m), drop: () => disconnect() }
}

it.each(['active', 'paused', 'ask'])(
  '关闭自动翻译只阻止后续批次，接收在途结果，原状态 %s',
  async (phase) => {
    const r = await start(
      { guideAuto: ['maxroll'] },
      'maxroll',
      '<main><div class="entry-content"><p>First.</p><p>Second.</p></div></main>',
    )
    try {
      r.receive({ type: 'service', available: true, provider: 'Gemini' })
      r.receive({ type: 'text', id: 'b1', text: '第一段。', origin: 'engine' })
      if (phase === 'paused') r.command('pause')
      if (phase === 'ask')
        r.receive({ type: 'ask', ticket: 1, used: 100, chars: 30, count: 1, provider: 'Gemini' })
      r.send.mockClear()
      r.preferences({ guideAuto: { newValue: [] } })
      expect(r.send).toHaveBeenCalledWith({ type: 'pause' })
      expect(r.popup()).toMatchObject({ active: false, paused: false })
      expect(r.popup().offer).toBeUndefined()
      r.receive({ type: 'text', id: 'b2', text: '第二段。', origin: 'engine' })
      r.command('status')
      expect(document.body.textContent).toContain('第一段。第二段。')
      expect(r.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'start' }))
    } finally {
      r.close()
    }
  },
)

it('关站点自动翻译不能停掉手动发起的翻译', async () => {
  const r = await start(
    { readerConsent: true },
    'maxroll',
    '<main><div class="entry-content"><p>Read.</p></div></main>',
  )
  try {
    r.receive({ type: 'service', available: true, provider: 'Gemini' })
    r.command('start')
    r.send.mockClear()
    r.preferences({ guideAuto: { newValue: [] } })
    expect(r.send).not.toHaveBeenCalledWith({ type: 'pause' })
    expect(r.popup().active).toBe(true)
  } finally {
    r.close()
  }
})

it('更换服务重连保留已读译文，作废旧确认且不续译', async () => {
  const r = await start(
    {},
    'maxroll',
    '<main><div class="entry-content"><p>Read.</p><p>Later.</p></div></main>',
  )
  try {
    r.receive({ type: 'service', available: true, provider: 'DeepSeek' })
    r.receive({ type: 'text', id: 'b1', text: '已译正文。', origin: 'cache' })
    const stamp = r.popup().plans?.start?.stamp
    expect(stamp).toBeTruthy()
    r.send.mockClear()
    r.refreshService()
    r.receive({ type: 'ready' })
    r.receive({ type: 'service', available: true, provider: 'Google Gemini' })
    expect(document.querySelector('p')?.textContent).toBe('已译正文。')
    expect(r.popup().plans?.start?.stamp).not.toBe(stamp)
    expect(r.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'start' }))
  } finally {
    r.close()
  }
})

it('缓存可读但缺少服务时，重译只引导设置，不撤销译文或发请求', async () => {
  const r = await start({}, 'maxroll', '<main><div class="entry-content"><p>Read.</p></div></main>')
  try {
    r.receive({ type: 'service', available: false })
    r.receive({ type: 'text', id: 'b1', text: '已译正文。', origin: 'cache' })
    expect(r.command('status')).toMatchObject({ cached: 1, settled: true })
    r.send.mockClear()
    r.command('force-start')
    expect(shown).toHaveBeenCalledWith('settings')
    expect(document.querySelector('p')?.textContent).toBe('已译正文。')
    expect(r.send).not.toHaveBeenCalled()
  } finally {
    r.close()
  }
})

it('段落消失后确认失效，其他待核对项不能顶替，无服务时只打开设置', async () => {
  const r = await start(
    {},
    'maxroll',
    '<main><div class="entry-content"><p>First guide.</p><p>Second guide.</p></div></main>',
  )
  try {
    r.receive({ type: 'service', available: true, provider: 'A' })
    r.receive({ type: 'text', id: 'b1', text: '第一段。', review: '密度', origin: 'cache' })
    r.receive({ type: 'text', id: 'b2', text: '第二段。', review: '石板', origin: 'cache' })
    expect(r.command('status')).toMatchObject({ review: 2, cached: 2 })
    r.command('review-locate')
    r.command('review-one')
    expect(shown).toHaveBeenCalledWith('review-confirm')
    document.querySelector('p')?.remove()
    expect(r.command('review-send').ok).toBe(false)
    r.receive({ type: 'service', available: false })
    r.command('review-locate')
    r.command('review-one')
    expect(shown).toHaveBeenLastCalledWith('settings')
    expect(r.command('status')).toMatchObject({ review: 1, cached: 1, requests: 0 })
    expect(r.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'start' }))
  } finally {
    r.close()
  }
})

it('仅重译一段时后台从休眠恢复，其他待译项保留原段号与缓存查询', async () => {
  const r = await start(
    {},
    'maxroll',
    '<main><div class="entry-content"><p>First guide.</p><p>Second guide.</p></div></main>',
  )
  try {
    r.receive({ type: 'service', available: true, provider: 'A' })
    r.receive({ type: 'text', id: 'b1', text: '第一段。', review: '石板', origin: 'cache' })
    expect(r.command('status')).toMatchObject({ review: 1, cached: 1, remaining: 1 })
    r.drop()
    r.send.mockClear()
    r.command('review-locate')
    r.command('review-one')
    r.command('review-send')
    expect(r.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'start' }))
    r.receive({ type: 'ready' })
    r.receive({ type: 'service', available: true, provider: 'A' })
    expect(shown).toHaveBeenCalledWith('review-confirm')
    r.command('review-send')
    const syncs = r.send.mock.calls.filter(([m]) => m.type === 'sync').map(([m]) => m)
    expect(syncs[0].items).toMatchObject([{ id: 'b2' }])
    expect(syncs[0].items[0].retranslate).toBeUndefined()
    expect(syncs.at(-1).items).toMatchObject([{ id: 'b3', retranslate: true }])
    expect(r.send).toHaveBeenCalledWith({ type: 'start', only: 'b3' })
    expect(document.querySelector('p')?.textContent).toBe('第一段。')
    r.receive({ type: 'text', id: 'b3', text: '石板。', origin: 'engine' })
    expect(r.command('status')).toMatchObject({ review: 0, remaining: 1, following: false })
    expect(document.querySelector('p')?.textContent).toBe('石板。')
  } finally {
    r.close()
  }
})

it('首词加粗的段落定位整段而非只定位强调文字', async () => {
  const r = await start(
    {},
    'maxroll',
    '<main><div class="entry-content"><p><strong>Attack</strong> when ready.</p></div></main>',
  )
  try {
    const scroll = vi.fn()
    const host = document.querySelector('p')
    if (!host) throw new Error('缺少待定位的段落')
    host.scrollIntoView = scroll
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    r.receive({ type: 'failed', id: 'b1', message: '连接失败' })
    r.command('locate')
    expect(scroll).toHaveBeenCalledOnce()
  } finally {
    r.close()
  }
})

it.each(['halt', 'stop', 'offline', 'opening'])(
  '单段重译 %s 仅影响所选段，不误标其他待译项或假暂停',
  async (cause) => {
    const r = await start(
      { readerConsent: true },
      'maxroll',
      '<main><div class="entry-content"><p>Attack first.</p><p>Move on.</p></div></main>',
    )
    try {
      r.receive({ type: 'text', id: 'b1', text: '第一段译文。', origin: 'cache', review: '术语' })
      expect(r.command('status')).toMatchObject({ cached: 1, remaining: 1 })
      r.receive({ type: 'service', available: true, provider: 'A' })
      if (cause === 'opening') r.drop()
      r.command('review-locate')
      r.command('review-one')
      r.command('review-send')
      if (cause === 'halt') r.receive({ type: 'halt', error: '接口拒绝', setup: true })
      else if (cause === 'stop') {
        r.command('stop')
        r.receive({ type: 'halt', error: '已停止', only: ['b3'] })
      } else r.drop()
      expect(r.command('status')).toMatchObject({
        remaining: 1,
        failed: 0,
        paused: false,
        following: false,
        review: 1,
      })
      expect(document.querySelector('p')?.textContent).toBe('第一段译文。')
      if (cause === 'stop')
        expect(
          r.send.mock.calls.filter(([m]) => m.type === 'sync').at(-1)?.[0].items,
        ).toMatchObject([{ id: 'b2' }])
    } finally {
      r.close()
    }
  },
)

it('单段重译等待用量确认时技能栏迟到，原段号和旧译都保留', async () => {
  const r = await start(
    {},
    'mobalytics',
    '<main><section><h2>Build Overview</h2><p>Cyclone helps the player.</p></section></main>',
  )
  try {
    r.receive({ type: 'skip', id: 'b1' })
    r.receive({ type: 'service', available: true, provider: 'A' })
    r.receive({ type: 'text', id: 'b2', text: '一段旧译。', review: 'Cyclone', origin: 'cache' })
    r.command('review-locate')
    r.command('review-one')
    r.command('review-send')
    expect(r.send).toHaveBeenCalledWith({ type: 'start', only: 'b3' })
    r.receive({ type: 'ask', ticket: 1, used: 999, provider: 'local', chars: 25, count: 1 })
    document
      .querySelector('main')
      ?.insertAdjacentHTML('beforeend', '<section><h2>Skill Gems</h2><p>Cyclone</p></section>')
    await vi.waitFor(() =>
      expect(r.send.mock.calls.filter(([m]) => m.type === 'sync').length).toBeGreaterThan(2),
    )
    const last = r.send.mock.calls.filter(([m]) => m.type === 'sync').at(-1)?.[0]
    expect(last.ids).toContain('b3')
    expect(document.querySelector('p')?.textContent).toBe('一段旧译。')
    for (const t of last.items)
      r.receive({ type: 'text', id: t.id, text: '旋风斩', origin: 'dictionary' })
    r.command('approve', 1)
    r.receive({ type: 'text', id: 'b3', text: '旋风斩对玩家有用。', origin: 'engine' })
    expect(r.command('status')).toMatchObject({ active: false, remaining: 0, following: false })
  } finally {
    r.close()
  }
})

it.each(['halt', 'stop', 'disconnect', 'failed'])(
  '重译时保留旧译文，逐段替换，%s 后仅回退到该段的旧结果',
  async (kind) => {
    const r = await start(
      {},
      'maxroll',
      '<main><div class="entry-content"><p>First.</p><p>Second.</p></div></main>',
    )
    try {
      r.receive({ type: 'service', available: true })
      r.receive({ type: 'text', id: 'b1', text: '旧甲。', origin: 'cache' })
      r.receive({ type: 'text', id: 'b2', text: '旧乙。', origin: 'engine' })
      r.command('force-start')
      expect(document.querySelector('main')?.textContent).toBe('旧甲。旧乙。')
      expect(r.command('status')).toMatchObject({ active: true, remaining: 2 })
      r.receive({ type: 'text', id: 'b3', text: '新甲。', origin: 'engine' })
      expect(r.command('status')).toMatchObject({ remaining: 1 })
      if (kind === 'stop') {
        r.command('stop')
        expect(r.popup().ending).toBe(true)
        r.receive({ type: 'halt', error: '已停止', unsent: ['b4'] })
      } else if (kind === 'disconnect') r.drop()
      else if (kind === 'halt') r.receive({ type: 'halt', error: '服务异常', setup: true })
      else r.receive({ type: 'failed', id: 'b4', message: '翻译中断' })
      expect(r.command('status')).toMatchObject({ failed: 0, remaining: 0, done: 2 })
      if (kind === 'disconnect') expect(r.command('status')).toMatchObject({ following: false })
      expect(document.querySelector('main')?.textContent).toBe('新甲。旧乙。')
      r.command('toggle')
      expect(document.querySelector('main')?.textContent).toBe('First.Second.')
      r.command('toggle')
      expect(document.querySelector('main')?.textContent).toBe('新甲。旧乙。')
    } finally {
      r.close()
    }
  },
)

it('设置前后台已休眠，回到无服务的页面会重新检查服务但不启动翻译', async () => {
  const r = await start()
  try {
    r.receive({ type: 'service', available: false })
    r.drop()
    r.send.mockClear()
    document.dispatchEvent(new Event('visibilitychange'))
    r.receive({ type: 'ready' })
    r.receive({ type: 'service', available: true })
    expect(r.command('status')).toMatchObject({ setup: false, active: false, requests: 0 })
    expect(r.send.mock.calls.some(([m]) => m.type === 'start')).toBe(false)
  } finally {
    r.close()
  }
})
it('后台休眠后主动重译要重新提交原文，等待期间保留已读中文', async () => {
  const r = await start({}, 'maxroll', '<main><div class="entry-content"><p>Read.</p></div></main>')
  try {
    r.receive({ type: 'text', id: 'b1', text: '旧译文。', origin: 'cache' })
    r.command('status')
    r.drop()
    r.send.mockClear()
    r.command('force-start')
    expect(r.command('status')).toMatchObject({ active: true, settled: false, remaining: 1 })
    r.receive({ type: 'ready' })
    expect(r.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'sync',
        force: true,
        items: [expect.objectContaining({ id: 'b2', text: 'Read.' })],
      }),
    )
    expect(r.send).toHaveBeenCalledWith({ type: 'start' })
    expect(document.querySelector('p')?.textContent).toBe('旧译文。')
    r.receive({ type: 'text', id: 'b2', text: '新译文。', origin: 'engine' })
    expect(r.command('status')).toMatchObject({ complete: true, remaining: 0 })
    expect(document.querySelector('p')?.textContent).toBe('新译文。')
  } finally {
    r.close()
  }
})

it('正文重挂后当次恢复同段缓存和新链接，保留原文切换，不重新请求', async () => {
  const body =
    '<h4><strong data-lexical-text>Cyclone will improve.</strong></h4><p>Read <a href="/skills/a">Cyclone</a> first.</p>'
  const r = await start(
    {},
    'mobalytics',
    '<main><section><h2>Build Overview</h2><div data-lexical-editor>' +
      body +
      '</div></section></main>',
  )
  try {
    const items = r.send.mock.calls.find(([m]) => m.type === 'sync')?.[0].items
    for (const item of items) {
      const text =
        item.text === 'Build Overview'
          ? '构筑概览'
          : item.text === 'Cyclone'
            ? '旋风斩'
            : item.inline
              ? '先看〚Cyclone〛。'
              : '旋风斩即将加强。'
      r.receive({ type: 'text', id: item.id, text, origin: item.local ? 'dictionary' : 'cache' })
    }
    expect(r.command('status')).toMatchObject({ complete: true, requests: 0 })
    r.send.mockClear()
    const host = document.querySelector('[data-lexical-editor]') as HTMLElement
    host.innerHTML = body
    const anchor = host.querySelector('a')
    // 不读 status，它会主动清掉常规延迟并触发扫描，掩盖玩家看到的闪回。
    await new Promise((resolve) => setTimeout(resolve, 32))
    expect(host.querySelector('h4')?.textContent).toBe('旋风斩即将加强。')
    expect(host.querySelector('p')?.textContent).toBe('先看旋风斩。')
    expect(host.querySelector('a')).toBe(anchor)
    expect(r.send.mock.calls.filter(([m]) => m.type === 'sync' || m.type === 'start')).toHaveLength(
      0,
    )
    r.command('toggle')
    expect(host.querySelector('p')?.textContent).toBe('Read Cyclone first.')
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/skills/a')
    host.innerHTML = body
    await new Promise((resolve) => setTimeout(resolve, 32))
    expect(host.querySelector('h4')?.textContent).toBe('Cyclone will improve.')
  } finally {
    r.close()
  }
})

it('宿主在原节点写回原句时立即恢复，换成新句时绝不套用旧译文', async () => {
  const r = await start()
  try {
    const row = r.send.mock.calls
      .find(([m]) => m.type === 'sync')?.[0]
      .items.find((t: { local: boolean }) => !t.local)
    r.receive({ type: 'text', id: row.id, text: '跟随第一阶段。', origin: 'engine' })
    r.command('status')
    const node = document.querySelector('p')?.firstChild as Text
    node.data = row.text
    await new Promise((resolve) => setTimeout(resolve, 32))
    expect(node.data).toBe('跟随第一阶段。')
    node.data = 'Follow another stage.'
    await new Promise((resolve) => setTimeout(resolve, 32))
    expect(node.data).toBe('Follow another stage.')
    await vi.waitFor(() =>
      expect(r.send).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'sync',
          items: [expect.objectContaining({ text: 'Follow another stage.' })],
        }),
      ),
    )
    expect(node.data).toBe('Follow another stage.')
  } finally {
    r.close()
  }
})

it('含链接的正文在非首个文字节点写回原句时立即恢复，保留新句和原文模式', async () => {
  const r = await start(
    {},
    'mobalytics',
    '<main><section><h2>Build Overview</h2><p>Read <a href="/skills/a">Cyclone</a> first.</p></section></main>',
  )
  try {
    const row = r.send.mock.calls
      .find(([m]) => m.type === 'sync')?.[0]
      .items.find((t: { inline: boolean }) => t.inline)
    r.receive({ type: 'text', id: row.id, text: '先看〚Cyclone〛。', origin: 'cache' })
    r.command('status')
    const p = document.querySelector('p') as HTMLElement
    const tail = p.lastChild as Text
    const head = p.firstChild as Text
    tail.data = ' first.'
    await new Promise((resolve) => setTimeout(resolve, 32))
    expect(tail.data).toBe('。')
    head.data = 'Read '
    await new Promise((resolve) => setTimeout(resolve, 32))
    expect(head.data).toBe('先看')
    r.command('toggle')
    expect(p.textContent).toBe('Read Cyclone first.')
    r.command('toggle')
    head.data = 'Read '
    tail.data = ' last.'
    await new Promise((resolve) => setTimeout(resolve, 32))
    expect(p.textContent).toBe('Read Cyclone last.')
  } finally {
    r.close()
  }
})

it('正文重挂只恢复已译内容，不把同一轮临时出现的段落发给后台', async () => {
  const r = await start({ guideAuto: ['mobalytics'] })
  try {
    const row = r.send.mock.calls
      .find(([m]) => m.type === 'sync')?.[0]
      .items.find((t: { local: boolean }) => !t.local)
    r.receive({ type: 'text', id: row.id, text: '第一阶段。', origin: 'cache' })
    r.command('status')
    r.send.mockClear()
    const section = document.querySelector('section') as Element
    section.innerHTML = '<h2>Skill Gems</h2><p>Follow the first stage.</p><p>Temporary stage.</p>'
    await new Promise((resolve) => setTimeout(resolve, 32))
    expect(section.querySelector('p')?.textContent).toBe('第一阶段。')
    section.lastElementChild?.remove()
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(r.send.mock.calls.filter(([m]) => m.type === 'sync')).toHaveLength(0)
  } finally {
    r.close()
  }
})

it('正文重挂时技能控件稍后才填入，期间读取进度不能提前送译缺了技能的半句', async () => {
  const line =
    '<p><span>Use </span><span data-lexical-decorator><a>Cyclone</a></span><span> after leveling.</span></p>'
  const r = await start(
    { guideAuto: ['mobalytics'] },
    'mobalytics',
    `<main><section><h2>Build Overview</h2>${line}</section></main>`,
  )
  try {
    const row = r.send.mock.calls
      .find(([m]) => m.type === 'sync')?.[0]
      .items.find((t: { inline: string }) => t.inline)
    r.receive({ type: 'text', id: row.id, text: '升级后使用〚Cyclone〛。', origin: 'cache' })
    r.command('status')
    r.send.mockClear()
    const section = document.querySelector('section') as Element
    const paragraph = section.querySelector('p') as Element
    paragraph.outerHTML = line.replace('<a>Cyclone</a>', '')
    await new Promise((resolve) => setTimeout(resolve, 32))
    r.command('status')
    const link = section.querySelector('[data-lexical-decorator]') as Element
    link.innerHTML = '<a>Cyclone</a>'
    await new Promise((resolve) => setTimeout(resolve, 290))
    expect(r.send.mock.calls.filter(([m]) => m.type === 'sync')).toHaveLength(0)
    expect(section.querySelector('p')?.textContent).toBe('升级后使用Cyclone。')
    r.command('toggle')
    expect(section.querySelector('p')?.textContent).toBe('Use Cyclone after leveling.')
  } finally {
    r.close()
  }
})

const initialPage =
  '<main><section><h2>Build Overview</h2><div class="lexical-rich-text-content"><p>Preloaded text.</p></div></section></main>'
it('首屏编辑器挂载稳定后才翻译，跳过静态预览和中间版本', async () => {
  vi.useFakeTimers()
  const r = await start({ guideAuto: ['mobalytics'] }, 'mobalytics', initialPage)
  try {
    await vi.advanceTimersByTimeAsync(450)
    const editor = document.querySelector('.lexical-rich-text-content') as Element
    editor.setAttribute('data-lexical-editor', 'true')
    editor.innerHTML = '<p><span data-lexical-text>Temporary text.</span></p>'
    await vi.advanceTimersByTimeAsync(230)
    editor.innerHTML = '<p><span data-lexical-text>Final text.</span></p>'
    r.command('status')
    expect(r.send.mock.calls.filter(([m]) => ['sync', 'start'].includes(m.type))).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(490)
    const calls = r.send.mock.calls.filter(([m]) => m.type === 'sync')
    expect(calls).toHaveLength(1)
    expect(calls[0]?.[0].items.filter((t: { local: boolean }) => !t.local)).toEqual([
      expect.objectContaining({ text: 'Final text.' }),
    ])
    expect(r.send.mock.calls.filter(([m]) => m.type === 'start')).toHaveLength(1)
  } finally {
    r.close()
    vi.useRealTimers()
  }
})

it('首屏编辑器一直未挂载仍能读静态正文，等待期间停止禁止自动送译', async () => {
  vi.useFakeTimers()
  const r = await start({ guideAuto: ['mobalytics'] }, 'mobalytics', initialPage)
  try {
    r.command('stop')
    await vi.advanceTimersByTimeAsync(3400)
    expect(r.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'sync',
        items: expect.arrayContaining([expect.objectContaining({ text: 'Preloaded text.' })]),
      }),
    )
    expect(r.send).not.toHaveBeenCalledWith({ type: 'start' })
  } finally {
    r.close()
    vi.useRealTimers()
  }
})

const rewardMarkup = `<main><section><h2>Build Overview</h2><p>Read this guide.</p></section>
  <section><h2>Quest Rewards</h2><button aria-haspopup="listbox"><span></span></button>
  <span id="boss">The Crowbell</span></section></main>`
async function rewardPage() {
  const r = await start({}, 'mobalytics', rewardMarkup)
  for (const item of r.send.mock.calls.find(([m]) => m.type === 'sync')?.[0].items ?? []) {
    if (item.scope === 'quest' && item.text === 'The Crowbell')
      r.receive({ type: 'skip', id: item.id })
    else
      r.receive({
        type: 'text',
        id: item.id,
        origin: item.local ? 'dictionary' : 'cache',
        text: item.text === 'Quest Rewards' ? '任务奖励' : item.local ? '构筑概览' : '阅读攻略。',
      })
  }
  return r
}
it.each([true, false])('奖励筛选就绪再报告仍存在的缺词，筛选移除项目 %s', async (removed) => {
  const r = await rewardPage()
  try {
    expect(r.command('status')).toMatchObject({
      cached: 1,
      settled: true,
      complete: false,
      unrecognized: 0,
      pendingRewards: true,
      retained: 0,
      remaining: 0,
      requests: 0,
    })
    expect(document.querySelector('p')?.textContent).toBe('阅读攻略。')
    if (removed) document.querySelector('#boss')?.remove()
    const select = document.querySelector('button span') as HTMLElement
    select.textContent = removed ? 'Choices' : 'All'
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({
        pendingRewards: false,
        unrecognized: removed ? 0 : 1,
      }),
    )
    expect(r.send).not.toHaveBeenCalledWith({ type: 'start' })
  } finally {
    r.close()
  }
})

it('奖励筛选一直为空时恢复真实缺词数，不能永久隐去未识别项', async () => {
  vi.useFakeTimers()
  const r = await rewardPage()
  try {
    expect(r.command('status')).toMatchObject({ unrecognized: 0, complete: false })
    await vi.advanceTimersByTimeAsync(10001)
    expect(r.command('status')).toMatchObject({
      pendingRewards: false,
      unrecognized: 1,
      complete: false,
      requests: 0,
    })
  } finally {
    r.close()
    vi.useRealTimers()
  }
})

it('只传本篇已展开技能栏与该段重合的名称，重新扫描用原名，单词待核对不变成失败重试', async () => {
  const r = await start(
    {},
    'mobalytics',
    `<main>
    <section><h2>Build Overview</h2><h4><strong data-lexical-text>Cyclone will use Momentum and Blink.</strong></h4></section>
    <section><h2>Skill Gems</h2><p>Cyclone</p><p hidden>Blink</p><p>Dash</p></section>
    <section><h2>Comments</h2><p>Momentum</p></section></main>`,
  )
  try {
    const items = r.send.mock.calls.find(([m]) => m.type === 'sync')?.[0].items
    const row = items.find((t: { text: string }) => t.text.startsWith('Cyclone will'))
    expect(row.skills).toEqual(['Cyclone'])
    const gem = items.find((t: { text: string }) => t.text === 'Cyclone')
    r.receive({ type: 'text', id: gem.id, text: '旋风斩', origin: 'dictionary' })
    r.receive({
      type: 'text',
      id: row.id,
      text: '旋风斩使用 Momentum 和闪现。',
      origin: 'engine',
      unresolved: 'Momentum',
    })
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ unrecognized: 0, review: 1, failed: 0 }),
    )
    r.send.mockClear()
    document.querySelector('h4')?.insertAdjacentHTML('afterend', '<p>Cyclone is useful.</p>')
    await vi.waitFor(() =>
      expect(r.send).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'sync',
          items: [expect.objectContaining({ text: 'Cyclone is useful.', skills: ['Cyclone'] })],
        }),
      ),
    )
    r.receive({ type: 'text', id: row.id, text: '旋风斩使用动量和闪现。', origin: 'engine' })
    await vi.waitFor(() => expect(r.command('status')).toMatchObject({ review: 0 }))
  } finally {
    r.close()
  }
})

it('折叠技能栏不为仍在阅读的同一段再次排队，也不向新段落沿用隐藏的技能', async () => {
  const r = await start(
    { guideAuto: ['mobalytics'] },
    'mobalytics',
    '<main><section><h2>Build Overview</h2><p>Cyclone will improve.</p></section><section id="gems"><h2>Skill Gems</h2><p>Cyclone</p></section></main>',
  )
  try {
    const items = r.send.mock.calls.find(([m]) => m.type === 'sync')?.[0].items
    const row = items.find((t: { text: string }) => t.text.startsWith('Cyclone will'))
    expect(row.skills).toEqual(['Cyclone'])
    r.receive({ type: 'text', id: row.id, text: '旋风斩将获得加强。', origin: 'engine' })
    await vi.waitFor(() =>
      expect(document.querySelector('p')?.textContent).toBe('旋风斩将获得加强。'),
    )
    r.send.mockClear()
    document.getElementById('gems')?.setAttribute('hidden', '')
    document.querySelector('p')?.insertAdjacentHTML('afterend', '<p>Cyclone is a word.</p>')
    await vi.waitFor(() =>
      expect(r.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'sync' })),
    )
    const sync = r.send.mock.calls.find(([m]) => m.type === 'sync')?.[0]
    expect(sync.ids).toContain(row.id)
    expect(sync.items).toMatchObject([{ text: 'Cyclone is a word.' }])
    expect(sync.items[0].skills).toBeUndefined()
    expect(document.querySelector('p')?.textContent).toBe('旋风斩将获得加强。')
  } finally {
    r.close()
  }
})

it('划词按需重连只恢复当前文档授权，保留断线前已闭合的译文，不会启动正文补译', async () => {
  const r = await start({ guideAuto: ['mobalytics'] })
  try {
    const id = r.send.mock.calls
      .find(([m]) => m.type === 'sync')?.[0]
      .items.find((x: { local: boolean }) => !x.local).id
    r.receive({ type: 'text', origin: 'engine', id, text: '这句话已经读完。' })
    r.drop()
    r.send.mockClear()
    const connect = selection.mock.lastCall?.[2]
    const opening = connect?.()
    r.receive({ type: 'ready' })
    expect(await opening).toBe(true)
    expect(document.querySelector('p')?.textContent).toBe('这句话已经读完。')
    expect(r.send).not.toHaveBeenCalledWith({ type: 'start' })
    r.drop()
    const aborted = connect?.()
    r.close()
    expect(await aborted).toBe(false)
  } finally {
    r.close()
  }
})

it('启动时刷新首屏排序，保留正在查缓存的段号，章节名不占首批', async () => {
  const r = await start({ readerConsent: true })
  try {
    const box = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(() => new DOMRect(20, 100, 120, 40))
    const source = r.send.mock.calls
      .find(([m]) => m.type === 'sync')?.[0]
      .items.find((x: { local: boolean }) => !x.local)
    r.send.mockClear()
    r.receive({ type: 'service', available: true, provider: 'A' })
    r.command('popup-start')
    expect(r.send.mock.calls.find(([m]) => m.type === 'rank')?.[0].ids[0]).toBe(source.id)
    expect(r.send.mock.calls.some(([m]) => m.type === 'sync')).toBe(false)
    r.receive({ type: 'text', id: source.id, text: '已经翻译过。', origin: 'cache' })
    expect(r.command('status')).toMatchObject({ cached: 1, requests: 0 })
    box.mockRestore()
  } finally {
    vi.restoreAllMocks()
    r.close()
  }
})
it.each(['mobalytics', 'maxroll'] as const)(
  '%s 按屏内位置安排正文，只有 Mobalytics 把作者的小标题当正文排队',
  async (site) => {
    const r = await start(
      { readerConsent: true },
      site,
      `<main class="entry-content"><section>
        <h2>Build Overview</h2>
        <h4><strong data-lexical-text data-y="60">Start with a sword.</strong></h4>
        <p data-y="240">Save this guide.</p>
        <h4><span data-lexical-text data-y="120">Watch for changes.</span></h4>
        <h5 data-y="180">Still in progress.</h5>
        <h6 data-y="300">Finish the campaign.</h6>
        <p data-y="5000">Further down.</p>
        <button><p data-y="30">Follow this player.</p></button>
      </section></main>`,
    )
    try {
      const items = r.send.mock.calls.find(([m]) => m.type === 'sync')?.[0].items
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        return new DOMRect(20, Number(this.getAttribute('data-y')), 120, 30)
      })
      r.send.mockClear()
      r.receive({ type: 'service', available: true, provider: 'A' })
      r.command('popup-start')
      const rank = r.send.mock.calls.find(([m]) => m.type === 'rank')?.[0]
      const label = (id: string) => items.find((x: { id: string }) => x.id === id)?.text
      const visible =
        site === 'mobalytics'
          ? [
              'Start with a sword.',
              'Watch for changes.',
              'Still in progress.',
              'Save this guide.',
              'Finish the campaign.',
            ]
          : ['Save this guide.']
      expect(rank.visible.map(label)).toEqual(visible)
      expect(rank.ids.slice(0, visible.length).map(label)).toEqual(visible)
      expect(rank.ids.map(label)).not.toContain('Follow this player.')
      expect(rank.ids.map(label).at(-1)).toBe('Further down.')
    } finally {
      vi.restoreAllMocks()
      r.close()
    }
  },
)

it('同一页分别记录首个正文分片、合格译文和写入时间，不把本地词条当作模型结果', async () => {
  const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
  const r = await start({ guideAuto: ['mobalytics'] })
  try {
    const items = r.send.mock.calls.find(([m]) => m.type === 'sync')?.[0].items
    const [id, local] = [false, true].map(
      (flag) => items.find((x: { local: boolean }) => x.local === flag).id,
    )
    r.receive({ type: 'request', chars: 40, used: 40 })
    r.receive({ type: 'text', id: local, origin: 'dictionary', text: '技能宝石' })
    now.mockReturnValue(1240)
    r.receive({ type: 'stream' })
    now.mockReturnValue(1500)
    r.receive({ type: 'stream' })
    expect(r.command('status')).toMatchObject({
      timing: { firstRequest: 1000, firstDelta: 1240, firstAccepted: 0, firstWrite: 0 },
    })
    r.receive({ type: 'text', id, origin: 'engine', text: '第一段。' })
    now.mockReturnValue(1520)
    expect(r.command('status')).toMatchObject({
      first: 500,
      timing: { firstAccepted: 1500, firstWrite: 1520 },
    })
    for (let used = 1; used <= 30; used++) r.receive({ type: 'batch', sample: { used } })
    expect(r.command('status').timing?.batches).toHaveLength(24)
  } finally {
    r.close()
    now.mockRestore()
  }
})

it('首段耗时从发出请求算起，切换原文再继续也不重置', async () => {
  const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
  const r = await start({ guideAuto: ['mobalytics'] })
  try {
    const id = r.send.mock.calls
      .find(([m]) => m.type === 'sync')?.[0]
      .items.find((x: { local: boolean }) => !x.local).id
    now.mockReturnValue(2000)
    r.receive({ type: 'request', used: 50, chars: 50 })
    r.command('toggle')
    now.mockReturnValue(10000)
    r.command('toggle')
    r.command('resume')
    now.mockReturnValue(41000)
    r.receive({ type: 'text', origin: 'engine', id, text: '第一段。' })
    expect(r.command('status')).toMatchObject({ first: 39000 })
  } finally {
    r.close()
    now.mockRestore()
  }
})

it('手动停止保留已经显示的完整译段，重试不回传这一段', async () => {
  const r = await start({ guideAuto: ['mobalytics'], readerConsent: true })
  try {
    const id = r.send.mock.calls
      .find(([m]) => m.type === 'sync')?.[0]
      .items.find((x: { local: boolean }) => !x.local).id
    r.receive({ type: 'text', origin: 'engine', id, text: '第一段。' })
    r.command('stop')
    expect(document.querySelector('p')?.textContent).toBe('第一段。')
    expect(r.command('status')).toMatchObject({ done: 1, failed: 1, remaining: 0 })
    r.send.mockClear()
    r.command('retry')
    expect(
      r.send.mock.calls
        .filter(([m]) => m.type === 'sync')
        .flatMap(([m]) => m.items)
        .every((x) => x.local),
    ).toBe(true)
  } finally {
    r.close()
  }
})

it.each(['retry', 'one', 'start', 'popup-start'])(
  '唤醒期间 %s 不误报完成，握手失败后保留可重试段落',
  async (action) => {
    const r = await start({ guideAuto: ['mobalytics'], readerConsent: true })
    try {
      const items = r.send.mock.calls.find(([m]) => m.type === 'sync')?.[0].items
      for (const item of items)
        r.receive(
          item.local
            ? { type: 'text', id: item.id, text: '已翻译的标题', origin: 'engine' }
            : { type: 'failed', id: item.id, message: '连接超时' },
        )
      expect(r.command('status')).toMatchObject({ done: 1, failed: 1 })
      r.drop()
      r.command(action)
      expect(r.command('status')).toMatchObject({
        settled: false,
        active: false,
        done: 1,
        failed: 1,
        remaining: 0,
      })
      r.drop()
      expect(r.command('status')).toMatchObject({
        settled: false,
        active: false,
        following: false,
        done: 1,
        remaining: 0,
        failed: 1,
      })
      r.send.mockClear()
      r.command('retry')
      r.receive({ type: 'ready' })
      r.receive({ type: 'service', available: true, provider: 'A' })

      const sent = r.send.mock.calls.filter(([m]) => m.type === 'sync').flatMap(([m]) => m.items)
      expect(sent.map((x) => x.text)).toEqual(['Follow the first stage.'])
      r.receive({ type: 'text', id: sent[0].id, text: '继续阅读。', origin: 'engine' })
      expect(r.command('status')).toMatchObject({ settled: true, done: 2, failed: 0 })
    } finally {
      r.close()
    }
  },
)

it('查看原文时迟到的失败不弹出无法使用的重试入口', async () => {
  const r = await start({ guideAuto: ['mobalytics'] })
  try {
    r.command('toggle')
    r.receive({ type: 'halt', error: '连接中断', setup: false })
    expect(shown).not.toHaveBeenCalledWith('error')
    expect(r.command('status')).toMatchObject({ original: true, following: false })
    r.command('toggle')
    expect(r.command('status')).toMatchObject({ original: false, failed: 2, remaining: 0 })
  } finally {
    r.close()
  }
})

it('重试时连接未建立就中断，不能在下一次划词时自动开始付费翻译', async () => {
  const r = await start({ guideAuto: ['mobalytics'], readerConsent: true })
  try {
    r.command('stop')
    r.drop()
    r.command('retry')
    r.drop()
    expect(r.command('status')).toMatchObject({
      following: false,
      active: false,
      failed: 2,
      total: 2,
    })
    r.send.mockClear()
    const opening = selection.mock.lastCall?.[2]()
    r.receive({ type: 'ready' })
    expect(await opening).toBe(true)
    expect(r.send).not.toHaveBeenCalledWith({ type: 'start' })
  } finally {
    r.close()
  }
})
it('后台休眠后恢复只同步缺失段落，不闪回英文或复用旧追加确认', async () => {
  const r = await start({ guideAuto: ['mobalytics'] })
  try {
    document.querySelector('section')?.insertAdjacentHTML('beforeend', '<p>Finish this stage.</p>')
    r.command('status')
    await vi.waitFor(() =>
      expect(r.send.mock.calls.filter(([m]) => m.type === 'sync').length).toBeGreaterThan(1),
    )
    const items = r.send.mock.calls.filter(([m]) => m.type === 'sync').flatMap(([m]) => m.items)
    for (const item of items.filter((x) => x.local))
      r.receive({ type: 'text', id: item.id, text: '技能宝石', origin: 'dictionary' })
    const read = items.find((x) => x.text.includes('Follow'))
    r.receive({ type: 'text', id: read.id, text: '这一段已经读完。', origin: 'engine' })
    r.receive({ type: 'request', chars: 80, used: 80 })
    r.receive({ type: 'ask', ticket: 6, used: 80, count: 1, chars: 60 })
    r.drop()
    expect(r.command('status')).toMatchObject({ paused: true, ask: false, following: false })
    r.send.mockClear()
    r.command('resume')
    r.receive({ type: 'ready', used: 60 })
    expect(document.querySelector('p')?.textContent).toBe('这一段已经读完。')
    const fresh = r.send.mock.calls.filter(([m]) => m.type === 'sync').flatMap(([m]) => m.items)
    expect(fresh.map((v) => v.text)).toEqual(['Finish this stage.'])
    expect(r.send).toHaveBeenCalledWith({ type: 'usage', used: 80 })
    expect(r.send).toHaveBeenCalledWith({ type: 'start' })
    expect(r.command('approve', 6).ok).toBe(false)
  } finally {
    r.close()
  }
})

it.each(['halt', 'stop'])('%s 后没有悬空段落，重试仅发送缺项', async (kind) => {
  const r = await start({ guideAuto: ['mobalytics'], readerConsent: true })
  try {
    const items = r.send.mock.calls.find(([m]) => m.type === 'sync')?.[0].items
    for (const item of items.filter((x: { local: boolean }) => x.local))
      r.receive({ type: 'text', id: item.id, text: '技能宝石', origin: 'dictionary' })
    if (kind === 'halt') r.receive({ type: 'halt', error: '连续连接失败', setup: false })
    else r.command('stop')
    expect(r.command('status')).toMatchObject({
      active: false,
      following: false,
      remaining: 0,
      failed: 1,
    })
    r.send.mockClear()
    r.receive({ type: 'service', available: true, provider: 'A' })
    r.command('retry')
    const fresh = r.send.mock.calls.filter(([m]) => m.type === 'sync').flatMap(([m]) => m.items)
    expect(fresh.map((v) => v.text)).toEqual(['Follow the first stage.'])
    r.receive({ type: 'text', id: fresh[0].id, text: '照第一阶段操作。', origin: 'engine' })
    expect(r.command('status')).toMatchObject({ failed: 0, remaining: 0, settled: true })
  } finally {
    r.close()
  }
})

it('只重试此处时即使展开了新章节，收到所选段落后也能停止', async () => {
  const r = await start({ guideAuto: ['mobalytics'], readerConsent: true })
  try {
    const items = r.send.mock.calls.find(([m]) => m.type === 'sync')?.[0].items
    for (const item of items)
      r.receive(
        item.local
          ? { type: 'skip', id: item.id }
          : { type: 'failed', id: item.id, message: '连接超时' },
      )
    r.command('stop')
    document.querySelector('section')?.insertAdjacentHTML('beforeend', '<p>Finish this stage.</p>')
    r.send.mockClear()
    r.receive({ type: 'service', available: true, provider: 'A' })
    r.command('locate')
    r.command('one')
    const first = r.send.mock.calls
      .filter(([m]) => m.type === 'sync')
      .flatMap(([m]) => m.items)
      .find((x) => x.text.includes('Follow'))
    expect(r.send).toHaveBeenCalledWith({ type: 'start', only: first.id })
    r.receive({ type: 'text', id: first.id, text: '这一段完成。', origin: 'engine' })
    expect(r.command('status')).toMatchObject({
      active: false,
      following: false,
      failed: 0,
      remaining: 1,
    })
    expect(r.send).toHaveBeenLastCalledWith({ type: 'pause' })
  } finally {
    r.close()
  }
})

it('暂停时最后的请求失败，仍能直接重试', async () => {
  const r = await start({ guideAuto: ['mobalytics'], readerConsent: true })
  try {
    const items = r.send.mock.calls.find(([m]) => m.type === 'sync')?.[0].items
    r.command('pause')
    for (const item of items)
      r.receive(
        item.local
          ? { type: 'skip', id: item.id }
          : { type: 'failed', id: item.id, message: '连接超时' },
      )
    expect(r.command('status')).toMatchObject({ paused: false, remaining: 0, failed: 1 })
    r.receive({ type: 'service', available: true, provider: 'A' })
    r.send.mockClear()
    r.command('retry')
    expect(
      r.send.mock.calls.filter(([m]) => m.type === 'sync').flatMap(([m]) => m.items),
    ).toHaveLength(1)
  } finally {
    r.close()
  }
})

it.each([true, false])('升级只清理旧的原文偏好，支持读取键名 %s', async (modern) => {
  const old = 'readerOriginal:https://example.com/guide'
  const keys = [old, 'readerConsent', 'guide', 'another:readerOriginal:']
  const get = vi.fn(async () => Object.fromEntries(keys.map((k) => [k, true])))
  const remove = vi.fn(async () => {})
  await clearOriginalHistory({ get, remove, ...(modern ? { getKeys: async () => keys } : {}) })
  expect(remove).toHaveBeenCalledWith([old])
  expect(get).toHaveBeenCalledTimes(modern ? 0 : 1)
})

it('累计按标签页和攻略隔离，后退、尾斜线或更换阶段不能绕过限额，不保留网址', async () => {
  const url = 'https://maxroll.gg/poe2/guides/starter'
  const a = await readerUsageKey(12, url)
  expect(await readerUsageKey(12, `${url}/?stage=2`)).toBe(a)
  expect(await readerUsageKey(12, `${url}2`)).not.toBe(a)
  expect(await readerUsageKey(13, url)).not.toBe(a)
  expect(a).not.toContain('starter')
})

it.each([true, false])('无明确正文时只用本地词库，自动翻译开关 %s', async (auto) => {
  const r = await start({ guideAuto: auto ? ['maxroll'] : [] }, 'maxroll')
  try {
    expect(r.command('status')).toMatchObject({ localOnly: true, following: false, settled: false })
    r.command('popup-start')
    expect(shown).not.toHaveBeenCalledWith('confirm')
    expect(r.send.mock.calls.some(([m]) => m.type === 'start')).toBe(false)
  } finally {
    r.close()
  }
})

it.each([true, false])(
  '最后一段返回后原文态不留下假暂停，换阶段需再次确认，先暂停 %s',
  async (first) => {
    const r = await start()
    try {
      r.receive({ type: 'service', available: true, provider: 'A' })
      r.command('popup-start')
      const items = r.send.mock.calls.find(([m]) => m.type === 'sync')?.[0].items
      r.send.mockClear()
      r.command('confirm-start')
      if (first) r.command('toggle')
      for (const { id, local } of items)
        r.receive({ type: 'text', id, text: '已译。', origin: local ? 'dictionary' : 'engine' })
      if (!first) r.command('toggle')
      await vi.waitFor(() =>
        expect(r.command('status')).toMatchObject({ original: true, paused: false, settled: true }),
      )
      r.send.mockClear()
      shown.mockClear()
      document.querySelector('section')?.insertAdjacentHTML('beforeend', '<p>Next stage.</p>')
      await vi.waitFor(() => expect(r.command('status')).toMatchObject({ settled: false }))
      r.command('toggle')
      r.command('popup-start')
      expect(shown).toHaveBeenCalledWith('confirm')
      expect(r.send.mock.calls.some(([m]) => m.type === 'start')).toBe(false)
    } finally {
      r.close()
    }
  },
)

it('未开始时不能用暂停与恢复绕过首次发送确认', async () => {
  const r = await start()
  try {
    r.receive({ type: 'service', available: true, provider: 'A' })
    r.command('pause')
    r.command('popup-start')
    expect(shown).toHaveBeenCalledWith('confirm')
    expect(r.send.mock.calls.some(([m]) => m.type === 'start')).toBe(false)
  } finally {
    r.close()
  }
})

it('查看原文即暂停跟随，切阶段、恢复中文和迟到的追加确认都不续费', async () => {
  const r = await start({ guideAuto: ['mobalytics'] })
  try {
    expect(r.send).toHaveBeenCalledWith({ type: 'start' })
    const id = r.send.mock.calls
      .find(([m]) => m.type === 'sync')?.[0]
      .items.find((v: { local: boolean }) => !v.local).id
    r.receive({ type: 'ask', ticket: 1, used: 4995, chars: 84, count: 3 })
    r.send.mockClear()
    r.command('toggle')
    expect(r.send).toHaveBeenCalledWith({ type: 'pause', hold: true })
    r.receive({ type: 'text', id, text: '第一阶段。', origin: 'engine' })
    r.receive({ type: 'ask', ticket: 2, used: 4995, chars: 84, count: 3 })
    r.command('approve')
    expect(r.command('status')).toMatchObject({ original: true, following: false, ask: false })
    expect(document.querySelector('p')?.textContent).toBe('Follow the first stage.')
    document
      .querySelector('section')
      ?.insertAdjacentHTML('beforeend', '<p>Follow the next stage.</p>')
    await vi.waitFor(() =>
      expect(r.send).toHaveBeenCalledWith(expect.objectContaining({ type: 'sync' })),
    )
    r.command('popup-start')
    expect(r.command('status')).toMatchObject({ original: false, paused: true, following: false })
    expect(document.querySelector('p')?.textContent).toBe('第一阶段。')
    expect(r.send.mock.calls.some(([m]) => ['approve', 'start'].includes(m.type))).toBe(false)
    r.command('resume')
    expect(r.send).toHaveBeenCalledWith({ type: 'start' })
    expect(
      r.set.mock.calls
        .flatMap(([v]) => Object.keys(v))
        .some((k) => k.startsWith('readerOriginal:')),
    ).toBe(false)
  } finally {
    r.close()
  }
})

it('追加用量提示撤销后旧按钮无效，确认只发当前票据，统计继续累计', async () => {
  const r = await start({ guideAuto: ['mobalytics'] })
  try {
    r.receive({ type: 'ask', ticket: 1, used: 4995, chars: 84, count: 3 })
    expect(shown).toHaveBeenCalledWith('limit')
    r.receive({ type: 'withdraw', ticket: 1 })
    r.command('approve')
    expect(r.send.mock.calls.some(([m]) => m.type === 'approve')).toBe(false)
    r.receive({ type: 'ask', ticket: 2, used: 4995, chars: 52, count: 2 })
    expect(r.command('approve', 1).ok).toBe(false)
    r.command('approve', 2)
    expect(r.send).toHaveBeenCalledWith({ type: 'approve', ticket: 2 })
    r.receive({ type: 'request', chars: 52 })
    expect(r.command('status')).toMatchObject({ used: 5047, ask: false })
  } finally {
    r.close()
  }
})

const popupArticle =
  '<main><div class="entry-content"><p>Read this guide.</p><p>Next step.</p></div></main>'
it('链接语境计算完才允许确认，迟到的其他段字数不生效', async () => {
  const r = await start(
    {},
    'mobalytics',
    '<main><section><h2>Build Overview</h2><p>Use <a href="#skill">Fireball</a> on the boss.</p></section></main>',
  )
  try {
    r.receive({ type: 'service', available: true, provider: 'api.example' })
    const row = r.send.mock.calls
      .find(([m]) => m.type === 'sync')?.[0]
      .items.find((e: { inline?: boolean }) => e.inline)
    expect(row?.id).toBeTruthy()
    expect(r.popup()).toMatchObject({ loading: true, plans: {} })
    r.command('start')
    r.receive({ type: 'estimates', sizes: [['old', 99]] })
    expect(shown).not.toHaveBeenCalledWith('confirm')
    expect(r.popup().plans?.start).toBeUndefined()
    r.receive({ type: 'estimates', sizes: [[row.id, 121]] })
    expect(r.popup().plans?.start).toMatchObject({ count: 1, chars: 121 })
    expect(shown).toHaveBeenCalledWith('confirm')
    expect(r.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'start' }))
  } finally {
    r.close()
  }
})
it('弹窗原位确认绑定本篇和段落，即使同字数换段也要重新核对', async () => {
  const r = await start({}, 'maxroll', popupArticle)
  try {
    r.receive({ type: 'service', available: true, provider: 'api.example', limit: 20000 })
    const state = r.popup()
    expect(state.plans?.start).toMatchObject({ count: 2, chars: 26 })
    expect(state.provider).toBe('api.example')
    expect(r.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'start' }))
    document.querySelector('p')!.textContent = 'Open this guide.'
    expect(r.popup('start', state.plans?.start?.stamp).ok).toBe(false)
    expect(r.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'start' }))
    const current = r.popup()
    expect(r.popup('start', current.plans?.start?.stamp).ok).toBe(true)
    expect(r.send).toHaveBeenCalledWith({ type: 'start' })
    expect(shown).not.toHaveBeenCalledWith('confirm')
  } finally {
    r.close()
  }
})

it('弹窗分开新展开、失败、全部未译，新增授权不能带出前两种旧段', async () => {
  const r = await start({}, 'maxroll', popupArticle)
  try {
    r.receive({ type: 'service', available: true, provider: 'api.example' })
    r.receive({ type: 'failed', id: 'b1', message: '超时' })
    r.command('toggle')
    document
      .querySelector('p')!
      .parentElement!.insertAdjacentHTML('beforeend', '<p>New paragraph.</p>')
    r.command('toggle')
    const { plans } = r.popup()
    expect(plans?.start?.count).toBe(3)
    expect(plans?.retry?.count).toBe(1)
    expect(plans?.added?.count).toBe(1)
    expect(r.popup('added', plans?.added?.stamp).ok).toBe(true)
    expect(r.send).toHaveBeenCalledWith({ type: 'start', only: 'b3' })
    expect(r.popup('retry', plans?.retry?.stamp).ok).toBe(false)
  } finally {
    r.close()
  }
})

it('弹窗只有当前追加单可以批准，手动显球不撤销全局隐藏', async () => {
  const r = await start({ readerHiddenAll: true, readerConsent: true }, 'maxroll', popupArticle)
  try {
    r.receive({ type: 'service', available: true, provider: 'api.example' })
    expect(r.popup().orbHidden).toBe(true)
    r.popup('show')
    expect(r.set).not.toHaveBeenCalled()
    r.command('start')
    const ask = { type: 'ask', ticket: 17, count: 2, chars: 26, used: 999, provider: 'api.example' }
    r.receive(ask)
    const state = r.popup()
    expect(state.offer).toMatchObject({ ticket: 17, count: 2, chars: 26, provider: 'api.example' })
    r.receive({ type: 'withdraw', ticket: 17 })
    r.receive({ ...ask, ticket: 18 })
    expect(r.popup('approve', state.offer?.stamp).ok).toBe(false)
    expect(r.popup('approve', r.popup().offer?.stamp).ok).toBe(true)
    expect(r.send).toHaveBeenCalledWith({ type: 'approve', ticket: 18 })
  } finally {
    r.close()
  }
})

it('手动停止等待已发段落，未发送的部分不算失败，收尾后再开放操作', async () => {
  const r = await start({ readerConsent: true }, 'maxroll', popupArticle)
  try {
    r.receive({ type: 'service', available: true, provider: 'A' })
    r.command('start')
    r.receive({ type: 'request', ids: ['b1'], chars: 16 })
    r.command('stop')
    expect(r.send).toHaveBeenCalledWith({ type: 'stop', settle: true })
    expect(r.popup()).toMatchObject({ ending: true, failed: 0, plans: {} })
    expect(r.command('start').ok).toBe(false)
    r.receive({ type: 'text', origin: 'engine', id: 'b1', text: '最后一段。' })
    r.receive({ type: 'halt', error: '已停止', unsent: ['b2'] })
    expect(r.popup()).toMatchObject({ ending: false, failed: 0, done: 1, remaining: 1 })
    expect(document.querySelector('p')?.textContent).toBe('最后一段。')
  } finally {
    r.close()
  }
})

it('同服务只免确认实际发过的失败段，换服务后只确认并发送当前定位的一段', async () => {
  const r = await start({}, 'maxroll', popupArticle)
  try {
    const service = (provider: string) => r.receive({ type: 'service', available: true, provider })
    service('A')
    r.popup('start', r.popup().plans?.start?.stamp)
    r.receive({ type: 'request', ids: ['b1', 'b2'], chars: 26 })
    for (const id of ['b1', 'b2']) r.receive({ type: 'failed', id, message: '失败' })
    expect(r.popup().plans?.retry?.approved).toBe(true)
    r.refreshService()
    r.receive({ type: 'ready' })
    service('B')
    expect(r.popup().plans?.retry?.approved).toBeFalsy()
    r.command('locate')
    r.command('one')
    expect(shown).toHaveBeenCalledWith('confirm')
    r.command('confirm-start')
    const sent = r.send.mock.calls.filter(([m]) => m.type === 'start').at(-1)?.[0].only
    expect(typeof sent).toBe('string')
    r.receive({ type: 'request', ids: [sent], chars: 16 })
    r.receive({ type: 'failed', id: sent, message: '失败' })
    expect(r.popup().plans?.retry?.approved).toBeFalsy()
    r.command('locate')
    r.command('locate')
    shown.mockClear()
    r.command('one')
    expect(shown).toHaveBeenCalledWith('confirm')
  } finally {
    r.close()
  }
})

it('浮球确认期间同字数换段必须重选，新增只发送当前新增段', async () => {
  const r = await start({}, 'maxroll', popupArticle)
  try {
    r.receive({ type: 'service', available: true, provider: 'Gemini' })
    r.command('start')
    document.querySelector('p')!.textContent = 'Open this guide.'
    expect(r.command('confirm-start').ok).toBe(false)
    expect(r.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'start' }))
    r.command('toggle')
    document.querySelector('p')!.insertAdjacentHTML('afterend', '<p>New stage.</p>')
    r.command('toggle')
    r.command('status')
    r.command('added')
    expect(r.command('confirm-start').ok).toBe(true)
    expect(r.send).toHaveBeenCalledWith({ type: 'start', only: 'b4' })
  } finally {
    r.close()
  }
})
it.each(['readerGuideConsent', 'readerConsent', 'guideAuto'])(
  '撤销 %s 使已发失败段恢复确认',
  async (key) => {
    const r = await start({}, 'maxroll', popupArticle)
    try {
      r.receive({ type: 'service', available: true, provider: 'A' })
      r.popup('start', r.popup().plans?.start?.stamp)
      r.receive({ type: 'request', ids: ['b1', 'b2'], chars: 26 })
      for (const id of ['b1', 'b2']) r.receive({ type: 'failed', id, message: '失败' })
      const plan = r.popup().plans?.retry
      expect(plan?.approved).toBe(true)
      r.preferences({
        [key]: {
          oldValue: key === 'guideAuto' ? ['maxroll'] : true,
          newValue: key === 'guideAuto' ? [] : false,
        },
      })
      expect(r.popup().plans?.retry?.approved).toBeFalsy()
      expect(r.popup('retry', plan?.stamp).ok).toBe(false)
    } finally {
      r.close()
    }
  },
)

it('收尾中可强制停止，只将已发送且尚无结果的段落计入失败', async () => {
  const r = await start({ readerConsent: true }, 'maxroll', popupArticle)
  try {
    r.receive({ type: 'service', available: true, provider: 'A' })
    r.command('start')
    r.receive({ type: 'request', ids: ['b1'], chars: 16 })
    r.command('stop')
    expect(r.popup('stop').ok).toBe(true)
    expect(r.send).toHaveBeenCalledWith({ type: 'stop' })
    expect(r.popup()).toMatchObject({ ending: false, failed: 1, remaining: 1 })
  } finally {
    r.close()
  }
})
it('唤醒后才在原页确认，未发送的段落在停止后仍可主动翻译', async () => {
  const r = await start({}, 'maxroll', popupArticle)
  try {
    const service = { type: 'service', available: true, provider: 'A' }
    r.receive(service)
    r.drop()
    r.command('start')
    r.receive({ type: 'ready' })
    r.receive(service)
    expect(shown).toHaveBeenCalledWith('confirm')
    expect(r.send.mock.calls.filter(([m]) => m.type === 'start')).toHaveLength(0)
    expect(r.command('confirm-start').ok).toBe(true)
    r.command('stop')
    r.receive({ type: 'halt', error: '已停止' })
    expect(r.popup()).toMatchObject({ ending: false, failed: 0, remaining: 2 })
  } finally {
    r.close()
  }
})

it('同一连接切换服务也撤回已发段重试和核对确认，等待新服务时不能沿用旧豁免', async () => {
  const r = await start(
    { readerGuideConsent: JSON.stringify(['zh-CN', 'A']) },
    'maxroll',
    popupArticle,
  )
  try {
    const service = (provider: string) => r.receive({ type: 'service', available: true, provider })
    service('A')
    r.receive({ type: 'request', ids: ['b1'], chars: 12 })
    r.receive({ type: 'failed', id: 'b1', message: '超时' })
    r.receive({ type: 'text', id: 'b2', text: '旧译。', review: '石板', origin: 'cache' })
    expect(r.popup().plans?.retry?.approved).toBe(true)
    r.command('review-locate')
    r.command('review-one')
    service('B')
    expect(r.command('review-send').ok).toBe(false)
    expect(r.popup().plans?.retry?.approved).toBe(false)
    service('A')
    r.refreshService()
    r.receive({ type: 'ready' })
    r.command('popup-start')
    expect(r.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'start' }))
    service('B')
    expect(shown).toHaveBeenCalledWith('confirm')
    expect(r.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'start' }))
  } finally {
    r.close()
  }
})
