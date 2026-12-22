import { afterEach, expect, it, vi } from 'vitest'
import { runQuick } from '../src/background/quick'
import { scanPage } from '../src/extract/native'
import { startQuick } from '../src/extract/quick'
import { streamChat } from '../src/guide/engines/openai'
import { DEFAULT_PREFS } from '../src/guide/prefs'
import type { Site } from '../src/guide/sites'
import { createMemoryStore } from '../src/guide/store/memory'

// 保留各站的结构差异，文案均为合成。禁区标记同时检查正文、行内占位符和附带语境。
const excluded = `
  <div class="recommendations"><p>Excluded suggestion.</p></div>
  <div data-ad-slot="banner"><p>Excluded offer.</p></div>
  <div role="dialog"><p>Excluded dialog.</p></div>
  <div class="comments"><p>Excluded comment.</p></div>
  <div class="profile"><p>Excluded profile.</p></div>
  <aside><p>Excluded sidebar.</p></aside>
  <p hidden>Excluded stage.</p><p contenteditable="true">Excluded edit.</p>`
const maxroll = (body: string) => `<main><article>
  <header><p>Excluded author.</p></header><section class="_PremiumStrip_x"><p>Excluded promotion.</p></section>
  <div id="main-article">${body}</div></article></main>`
const card = '<article class="_ArticleCard_x"><p>Excluded teaser.</p></article>'
const pages = [
  ['maxroll', maxroll('<p>BODY</p>NOISE')],
  [
    'poe2',
    `<div id="main-content"><main><div class="grid">
    <div class="juice-box-enter"><p>Excluded directory.</p></div>
    <div class="juice-box-detail-enter"><h1>Guide</h1><div class="session-board">
    <ul class="StrategyDiagram_legend__x"><li>Excluded legend.</li></ul>
    <div class="session-socket"><ol><li>BODY</li></ol>NOISE</div></div></div>
    <p>Excluded outside.</p></div></main></div>`,
  ],
  [
    'vault',
    `<main id="__main-content"><article><header><p>Excluded metadata.</p></header>
    <div class="ArticleContent_article_wrapper__y"><div class="ArticleContent_article_content__z">
    <p>BODY</p>NOISE</div></div><p>Excluded biography.</p></article></main>`,
  ],
  ['domistae', '<div class="index-container"><p class="section-intro">BODY</p>NOISE</div>'],
  [
    'domistae',
    '<div class="container"><main class="main"><div class="step"><div class="step-content">BODY</div></div>NOISE</main></div>',
  ],
  [
    'mobalytics',
    '<main><section><h2>Build Overview</h2><p>BODY</p>NOISE</section><section><h2>Comments</h2><p>Excluded reply.</p></section></main>',
  ],
] as const

// 真实的原页扫描、调度、请求序列化及写回。仅替换浏览器端口、内存词库和网络。
function reader(
  site: Site,
  html: string,
  pending?: Promise<void>,
  reply?: (prompt: string) => Response,
  model = 'test',
  { auto = true, charLimit = DEFAULT_PREFS.charLimit } = {},
) {
  document.body.innerHTML = html
  const bodies: string[] = []
  const store = createMemoryStore({ capacityBytes: 1e6, now: () => 1 })
  // 网络已替换为本地响应，模拟已配置的服务。
  store.getKey = async () => ({
    provider: 'custom',
    model,
    origin: 'https://example.invalid',
    baseUrl: 'https://example.invalid',
    apiKey: '',
  })
  let fromPage: (v: unknown) => void = () => {}
  let toPage: (v: unknown) => void = () => {}
  let close = () => {}
  runQuick(
    {
      name: 'native',
      postMessage: (v) => queueMicrotask(() => toPage(v)),
      disconnect: () => close(),
      onMessage: {
        addListener: (fn) => {
          fromPage = fn
        },
      },
      onDisconnect: {
        addListener: (fn) => {
          close = fn
        },
      },
    },
    async () => ({
      dictionary: async () => ({
        schemaVersion: 1,
        locale: 'zh-CN',
        hash: 'test',
        readerNames: [
          ['item:Overseer Tablet', '霸主石板'],
          ['npc:The Archivist', '档案管理员'],
        ],
        details: [['Uncut Skill Gem (Level 5)', '未切割的技能宝石（等级 5）']],
        entries: [
          ...[
            ['Rings', '测试甲'],
            ['Belts', '测试乙'],
            ['Gloves', '测试丙'],
            ['Body Armour', '测试丁'],
          ].map(([en, zh]) => ({
            id: `base:${en}`,
            en: en as string,
            zh: zh as string,
            kind: 'base' as const,
            tier: 'gray' as const,
          })),
          {
            id: 'kw:waystone',
            en: 'Waystone',
            zh: '引路石',
            kind: 'keyword',
            tier: 'manual',
            matchWithoutContext: true,
          },
        ],
        abbreviations: [],
      }),
      prefs: async () => ({ ...DEFAULT_PREFS, charLimit }),
      stats: {
        hash: 'test',
        ruleVersion: 'v1',
        resolve: () => ({ status: 'unmatched', text: null, candidates: [] }),
      },
      store,
      engine: async () => ({
        provider: 'custom',
        model,
        params: '',
        costText: () => '',
        runner: {
          run: (messages, onText, signal, options) =>
            streamChat(
              {
                provider: 'custom',
                model,
                baseUrl: 'https://example.invalid/v1',
                apiKey: '',
              },
              messages,
              {
                ...options,
                signal,
                onText,
                fetchImpl: async (_url, init) => {
                  const body = String(init?.body)
                  bodies.push(body)
                  if (pending) await pending
                  const prompt: string = JSON.parse(body).messages[1].content
                  if (reply) return reply(prompt)
                  const content = [...prompt.matchAll(/<s id="([^"]+)">([\s\S]*?)<\/s>/g)]
                    .map(([, id, source]) => {
                      const tokens = source?.match(/⟦\d+⟧/g) ?? []
                      return `<t id="${id}">继续向前。${tokens.join('')}</t>`
                    })
                    .join('')
                  return Response.json({
                    choices: [{ message: { content }, finish_reason: 'stop' }],
                  })
                },
              },
            ),
        },
      }),
      random: () => 'R',
    }),
    site,
    'zh-CN',
  )
  vi.stubGlobal('chrome', {
    runtime: {
      connect: () => ({
        postMessage: (v: unknown) => queueMicrotask(() => fromPage(v)),
        disconnect: () => close(),
        onDisconnect: { addListener: vi.fn() },
        onMessage: {
          addListener: (fn: typeof toPage) => {
            toPage = fn
            queueMicrotask(() => fn({ type: 'ready' }))
          },
        },
      }),
    },
    storage: {
      local: {
        get: async () => ({ guideAuto: auto ? [site] : [], readerConsent: true }),
        set: vi.fn(),
      },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  })
  return { ...startQuick(site), bodies }
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

// 按跨服务实测遇到的响应形态合成，不保存玩家原文、密钥或真实响应。
// 每种形态都用同一段恢复逻辑；从请求提取本次段号，不能依赖 DOM 扫描顺序。
const replayFrames = (parts: string[], finish = 'stop') =>
  new Response(
    parts
      .map((content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`)
      .join('') +
      `data: ${JSON.stringify({ choices: [{ finish_reason: finish }] })}\n\ndata: [DONE]\n\n`,
    {
      headers: { 'content-type': 'text/event-stream' },
    },
  )

it('宿主载入期间先取译文，状态查询和重扫都不能提前改写正文', async () => {
  const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive')
  const html = '<p>Open the wooden gate.</p><p>Build Overview</p>'
  const r = reader('maxroll', `<script type="module"></script>${maxroll(html)}`)
  try {
    await vi.waitFor(() => expect(r.bodies).toHaveLength(1))
    await vi.waitFor(() => expect(r.command('status').timing?.firstAccepted).toBeTruthy())
    const article = document.querySelector('#main-article')
    if (!article) throw Error('缺少攻略正文')
    expect(article.innerHTML).toBe(html)
    expect(r.popup().done).toBe(0)
    article.innerHTML = html
    expect(r.command('status').done).toBe(0)
    expect(article.innerHTML).toBe(html)
    state.mockReturnValue('complete')
    window.dispatchEvent(new Event('load'))
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(article.innerHTML).toBe(html)
    article.innerHTML = html
    await vi.waitFor(() => expect(article.querySelector('p')?.textContent).toBe('继续向前。'))
    expect(r.bodies).toHaveLength(1)
  } finally {
    state.mockRestore()
    r.close()
  }
})

it.each([false, true])(
  '载入长时间未结束时能显示已取得的译文，关闭后不再写入（关闭 %s）',
  async (close) => {
    vi.useFakeTimers()
    const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive')
    const r = reader(
      'maxroll',
      `<script type="module"></script>${maxroll('<p>Build Overview</p>')}`,
    )
    try {
      await vi.waitFor(() => expect(r.command('status').timing?.firstLocal).toBeTruthy())
      const line = document.querySelector('#main-article p')
      expect(line?.textContent).toBe('Build Overview')
      if (close) {
        window.dispatchEvent(new Event('load'))
        r.close()
        window.dispatchEvent(new Event('load'))
      }
      await vi.advanceTimersByTimeAsync(5100)
      expect(line?.textContent).toBe(close ? 'Build Overview' : '构筑概览')
      expect(r.bodies).toHaveLength(0)
    } finally {
      if (!close) r.close()
      state.mockRestore()
      vi.useRealTimers()
    }
  },
)

it('Domistae 只翻译任务动作，保留人名和独立奖励的原节点', async () => {
  const row =
    '<div class="step-content">Talk to <span class="npc">Rian</span> <span class="reward-tag gem">Skill Gem</span></div>'
  const r = reader(
    'domistae',
    `<div class="container"><main class="main"><div class="step">${row}<button>Excluded control.</button></div></main></div>`,
    undefined,
    (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      return replayFrames([`<t id="${id}">与⟦0⟧交谈</t>`])
    },
  )
  try {
    const line = document.querySelector('.step-content')
    if (!line) throw Error('缺少任务行')
    const [npc, reward] = line.children
    await vi.waitFor(() => expect(r.bodies.length).toBeGreaterThan(0))
    const prompt = JSON.parse(r.bodies[0] ?? '{}').messages[1].content
    expect(prompt.match(/<s id=/g)).toHaveLength(1)
    expect(prompt).toContain('Talk to ⟦0⟧</s>')
    expect(prompt).not.toMatch(/Excluded|Rian|Skill Gem/)
    await vi.waitFor(() => expect(line.textContent).toBe('与Rian交谈 技能宝石'))
    expect(line.firstElementChild).toBe(npc)
    expect(line.lastElementChild).toBe(reward)
    expect(reward?.textContent).toBe('技能宝石')
    r.command('toggle')
    expect(line.outerHTML).toBe(row)
    r.command('toggle')
    expect(line.textContent).toBe('与Rian交谈 技能宝石')
    expect(r.bodies).toHaveLength(1)
  } finally {
    r.close()
  }
})

it('任务行可同时保护同名技能、词库中的人物、多个尾部徽标和原有空格', async () => {
  const row =
    '<div class="step-content">Talk to <span class="npc">Waystone</span> and <span class="npc">The Archivist</span> <span class="reward-tag">Uncut Skill Gem Lv5</span> <span class="reward-tag">Mystery Badge</span></div>'
  const r = reader(
    'domistae',
    `<div class="index-container"><div class="step">${row}</div></div>`,
    undefined,
    (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      return replayFrames([`<t id="${id}">与⟦0⟧和⟦1⟧交谈</t>`])
    },
  )
  try {
    const el = document.querySelector('.step-content')
    await vi.waitFor(() => expect(r.popup().done).toBe(1))
    expect(r.bodies).toHaveLength(1)
    const request = JSON.parse(r.bodies[0] ?? '{}').messages[1].content
    expect(request).toContain('Talk to ⟦0⟧ and ⟦1⟧</s>')
    expect(request).not.toMatch(/Waystone|Archivist|Skill Gem|Badge/)
    expect(el?.textContent).toBe(
      '与Waystone和档案管理员交谈 未切割的技能宝石（等级 5） Mystery Badge',
    )
    expect(r.command('status')).toMatchObject({ review: 0, failed: 0 })
    r.command('toggle')
    expect(el?.outerHTML).toBe(row)
  } finally {
    r.close()
  }
})

it('不同人物只共用纯动作，保留自己的名字、译名与奖励，条件和动作不同分别发送', async () => {
  const rows = [
    ['Talk to', 'Rian', '', 'Uncut Skill Gem Lv5'],
    ['Talk to', 'The Archivist', '', 'Skill Gem'],
    ['Talk to', 'Mila', '', 'Badge'],
    ['Talk to', 'Mila', ' in town.', 'Badge'],
    ['Speak with', 'Rian', '', 'Badge'],
  ]
    .map(
      ([action, name, extra, reward]) =>
        `<div class="step"><div class="step-content">${action} <span class="npc">${name}</span>${extra} <span class="reward-tag">${reward}</span></div></div>`,
    )
    .join('')
  const r = reader(
    'domistae',
    `<div class="index-container">${rows}</div>`,
    undefined,
    (prompt) =>
      replayFrames(
        [...prompt.matchAll(/<s id="([^"]+)">([^<]+)<\/s>/g)].map(
          ([, id, src]) =>
            `<t id="${id}">${src?.includes('town') ? '在镇上' : ''}与⟦0⟧${src?.startsWith('Speak') ? '对话' : '交谈'}</t>`,
        ),
      ),
    'test',
    { auto: false },
  )
  try {
    await vi.waitFor(() => expect(r.popup().plans?.start?.count).toBe(3))
    const plan = r.popup().plans?.start
    expect(r.popup('start', plan?.stamp).ok).toBe(true)
    await vi.waitFor(() => expect(r.popup().done).toBe(5))
    expect(r.popup().used).toBe(plan?.chars)
    expect(r.popup().plans?.force?.count).toBe(3)
    const sent = r.bodies.map((b) => JSON.parse(b).messages[1].content).join('\n')
    expect(sent.match(/>Talk to ⟦0⟧<\/s>/g)).toHaveLength(1)
    expect(sent.match(/<s id=/g)).toHaveLength(3)
    expect(sent).not.toMatch(/Rian|Mila|Archivist|Badge|Skill Gem/)
    const visible = () => [...document.querySelectorAll('.step-content')].map((n) => n.textContent)
    const expected = [
      '与Rian交谈 未切割的技能宝石（等级 5）',
      '与档案管理员交谈 技能宝石',
      '与Mila交谈 Badge',
      '在镇上与Mila交谈 Badge',
      '与Rian对话 Badge',
    ]
    expect(visible()).toEqual(expected)
    r.command('toggle')
    expect(document.querySelector('.index-container')?.innerHTML).toBe(rows)
    r.command('toggle')
    expect(visible()).toEqual(expected)
  } finally {
    r.close()
  }
})

it('任务中间的奖励和普通强调仍留在句中，不能把任务目标拆出去', async () => {
  const row =
    '<div class="step-content">Give <span class="reward-tag">a letter</span> to <span class="npc">Mila</span> in <strong>town</strong>.</div>'
  const r = reader(
    'domistae',
    `<div class="index-container"><div class="step">${row}</div></div>`,
    undefined,
    (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      return replayFrames([`<t id="${id}">把⟦0⟧信⟦1⟧交给⟦2⟧，地点在⟦3⟧镇上⟦4⟧。</t>`])
    },
  )
  try {
    await vi.waitFor(() => expect(r.bodies).toHaveLength(1))
    expect(r.bodies[0]).toContain('Give ⟦0⟧a letter⟦1⟧ to ⟦2⟧ in ⟦3⟧town⟦4⟧.')
    await vi.waitFor(() =>
      expect(document.querySelector('.step-content')?.textContent).toBe(
        '把信交给Mila，地点在镇上。',
      ),
    )
    r.command('toggle')
    expect(document.querySelector('.step-content')?.outerHTML).toBe(row)
  } finally {
    r.close()
  }
})

it('前后对照的短指令只继承本节明确的活动，不送邻段，也不越过小节', async () => {
  const r = reader(
    'poe2',
    '<div class="entry-content"><section><h2>Mapping</h2><p>Use spare waystones. Private clue.</p><p>Count maps before and after.</p><h2>Notes</h2><p>Count maps before and after.</p></section><section><p>Log your waystone drops.</p><p>Record the totals before and after.</p></section></div>',
  )
  try {
    await vi.waitFor(() => expect(r.popup().settled).toBe(true))
    const inputs = r.bodies.flatMap((b) => JSON.parse(b).messages[1].content)
    const all = inputs.join('\n')
    expect(all.match(/>Count maps before and after\.<\/s>/g)).toHaveLength(2)
    expect(all.match(/"topic":"刷图前后"/g)).toHaveLength(2)
    expect(all.match(/<context[^>]*>.*Private clue/g)).toBeNull()
    expect(JSON.parse(r.bodies[0] ?? '{}').messages[0].content).toContain('分别')
  } finally {
    r.close()
  }
})

it.each([
  ['Do not collect ', 'Do not collect ⟦0⟧a letter⟦1⟧', '不要领取⟦0⟧信件⟦1⟧'],
  ['Give <span class="npc">Rian</span> ', 'Give ⟦0⟧ ⟦1⟧a letter⟦2⟧', '给⟦0⟧⟦1⟧信件⟦2⟧'],
  [
    'Talk to <span class="npc">Rian</span> for ',
    'Talk to ⟦0⟧ for ⟦1⟧a letter⟦2⟧',
    '与⟦0⟧交谈领取⟦1⟧信件⟦2⟧',
  ],
  [
    'Talk to <span class="npc">Mila</span>, then give <span class="npc">Rian</span> ',
    'Talk to ⟦0⟧, then give ⟦1⟧ ⟦2⟧a letter⟦3⟧',
    '与⟦0⟧交谈，然后给⟦1⟧⟦2⟧信件⟦3⟧',
  ],
])('句尾的奖励仍是动作对象时保持完整指令 %s', async (action, expected, translation) => {
  const row = `<div class="step-content">${action}<span class="reward-tag">a letter</span></div>`
  const r = reader(
    'domistae',
    `<div class="index-container"><div class="step">${row}</div></div>`,
    undefined,
    (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      return replayFrames([`<t id="${id}">${translation}</t>`])
    },
  )
  try {
    await vi.waitFor(() => expect(r.bodies).toHaveLength(1))
    expect(r.bodies[0]).toContain(expected)
    await vi.waitFor(() => expect(document.querySelector('.reward-tag')?.textContent).toBe('信件'))
    r.command('toggle')
    expect(document.querySelector('.step-content')?.outerHTML).toBe(row)
  } finally {
    r.close()
  }
})

it('列表中的动作和嵌套链接整句发送，序号、链接与空容器原位保留', async () => {
  const row =
    '<li><span>1</span><span><span>Stage </span><a href="#item">Ancient tablets</a><span></span></span></li>'
  const r = reader(
    'poe2',
    `<div class="entry-content"><ol>${row}</ol>${excluded}</div>`,
    undefined,
    (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      return replayFrames([`<t id="${id}">备好⟦0⟧。</t>`])
    },
  )
  try {
    const anchor = document.querySelector('li a')
    await vi.waitFor(() => expect(r.bodies.length).toBeGreaterThan(0))
    const prompt = JSON.parse(r.bodies[0] ?? '{}').messages[1].content
    expect(prompt).toContain('Stage ⟦0⟧</s>')
    expect(prompt).toContain('"name":"Ancient tablets"')
    expect(prompt).not.toContain('Excluded')
    await vi.waitFor(() =>
      expect(document.querySelector('li')?.textContent).toBe('1备好Ancient tablets。'),
    )
    expect(r.bodies).toHaveLength(1)
    r.command('toggle')
    expect(document.querySelector('li')?.outerHTML).toBe(row)
    expect(document.querySelector('li a')).toBe(anchor)
    r.command('toggle')
    expect(document.querySelector('li')?.textContent).toBe('1备好Ancient tablets。')
  } finally {
    r.close()
  }
})

it('任务指令丢失动作时保留奖励和译文，只提示核对，不补发', async () => {
  const row =
    '<div class="step-content">Speak to <span class="npc">Rian</span> <span class="reward-tag">Skill Gem</span></div>'
  const r = reader(
    'domistae',
    `<div class="index-container"><div class="step">${row}</div></div>`,
    undefined,
    (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      return replayFrames([`<t id="${id}">与⟦0⟧</t>`])
    },
  )
  try {
    await vi.waitFor(() => expect(r.popup().done).toBe(1))
    expect(r.command('status')).toMatchObject({ review: 1, failed: 0 })
    expect(r.bodies).toHaveLength(1)
    expect(document.querySelector('.reward-tag')?.textContent).toBe('技能宝石')
    r.command('toggle')
    expect(document.querySelector('.step-content')?.outerHTML).toBe(row)
  } finally {
    r.close()
  }
})

it('正文简称只引用本句、本节可确认的完整术语，不转发旁文或猜测冲突指代', async () => {
  const r = reader(
    'maxroll',
    maxroll(`
    <section><h2>Waystone supply</h2><p>Keep these stones.</p>
      <p>Prefer stones with waystone drop chance (no % stash AND). Count the pool.</p>
      <p>Store the soul stones.</p><p>Check the stones.</p>
      <p>Do this carefully.</p><p>Use the stones.</p></section>
    <section><h2>Other notes</h2><p hidden>Excluded Waystone notes</p><p>Keep these stones.</p></section>
    <section><p>Save extra Waystones for tomorrow.</p><p>Sort the stones.</p>
      <p>Compare gemstones and waystones before using the stones.</p></section>
    <section><p>Store the stones.</p><p>Pick up soul stones.</p><p>Collect more Waystones.</p></section>`),
  )
  try {
    await vi.waitFor(() => expect(r.popup().settled).toBe(true))
    const prompts = r.bodies.map((b) => JSON.parse(b).messages[1].content).join('\n')
    expect(prompts.match(/>Keep these stones\.<\/s>/g)).toHaveLength(2)
    expect(prompts.match(/stones 指 Waystone（引路石）/g)).toHaveLength(3)
    expect(prompts.match(/^- stones → 引路石$/gm)).toHaveLength(3)
    expect(prompts).toMatch(
      /物资库存.*stones 指 Waystone（引路石）.*<\/context>\n<s [^>]+>Prefer stones with waystone drop chance \(⟦0⟧\)/,
    )
    expect(prompts).toMatch(/stones 指 Waystone（引路石）.*<\/context>\n<s [^>]+>Sort the stones\./)
    expect(prompts).not.toMatch(/Excluded|<context[^>]*>.*(?:Waystone supply|for tomorrow)/)
  } finally {
    r.close()
  }
})

it('后文链接可确认本节指代，另一标题下的同名简称保持独立', async () => {
  const r = reader(
    'maxroll',
    maxroll(
      '<h2>Maps</h2><p>Stage Overseers.</p><p>Use <a href="#o">Overseer tablets</a> today.</p><h2>Other notes</h2><p>Stage Overseers.</p>',
    ),
  )
  try {
    await vi.waitFor(() => expect(r.popup().settled).toBe(true))
    const prompts = r.bodies.map((b) => JSON.parse(b).messages[1].content).join('\n')
    expect(prompts.match(/>Stage Overseers\.<\/s>/g)).toHaveLength(2)
    expect(prompts.match(/Overseers 指 Overseer Tablet（霸主石板）/g)).toHaveLength(1)
    expect(prompts.match(/^- Overseers → 霸主石板$/gm)).toHaveLength(1)
    expect(document.querySelector('a')?.textContent).toBe('霸主石板')
    expect(prompts).not.toContain('today.</context>')
  } finally {
    r.close()
  }
})

it('只收紧中文与中文行内链接间的空格，保留英文、数字、链接节点和原文', async () => {
  const line =
    '<p>Use <a href="#r">Rings</a> to gain <a href="#n">New Item</a> and <a href="#b">Belts</a> for damage. 2 <a href="#g">Gloves</a> help.</p>'
  const r = reader('maxroll', maxroll(line), undefined, (prompt) => {
    const id = prompt.match(/<s id="([^"]+)">/)?.[1]
    return replayFrames([`<t id="${id}">使用 ⟦0⟧ 获得 ⟦1⟧ 和 ⟦2⟧ DPS 加成。⟦3⟧ ⟦4⟧ 有用。</t>`])
  })
  const p = document.querySelector('#main-article p')
  const link = p?.querySelector('a')
  try {
    await vi.waitFor(() => expect(r.popup().settled).toBe(true))
    for (let i = 0; i < 2; i++) {
      expect(p?.textContent).toBe('使用测试甲获得 New Item 和测试乙 DPS 加成。2 测试丙有用。')
      expect(p?.querySelector('a')).toBe(link)
      r.command('toggle')
      expect(p?.outerHTML).toBe(line)
      r.command('toggle')
    }
    expect(r.bodies).toHaveLength(1)
  } finally {
    r.close()
  }
})

it('同一句按本节区分库存和词缀池，隔离下一节和隐藏说明，不外发旁文', async () => {
  const line = '<p>Check the pool.</p>'
  const r = reader(
    'maxroll',
    maxroll(`
    <section><h3>Waystone sustain</h3><p hidden>Excluded modifier pool.</p>${line}
      <p>Keep your stash search with AND.</p></section>
    <section><h3>Crafting modifiers</h3>${line}
      <p>Slot in a better <a href="#chest">Body Armour</a>.</p></section>
    <section><h3>General notes</h3>${line}</section>
    <section><h2>Waystone sustain</h2><h3>Crafting modifiers</h3><p>Inspect the pool.</p></section>${excluded}`),
  )
  try {
    await vi.waitFor(() => expect(r.popup().settled).toBe(true))
    const prompts = r.bodies.map((b) => JSON.parse(b).messages[1].content).join('\n')
    expect(prompts.match(/>Check the pool\.<\/s>/g)).toHaveLength(3)
    expect(prompts).toMatch(/"topic":"物资库存".*<\/context>\n<s [^>]+>Check the pool\./)
    expect(prompts).toMatch(/"topic":"词缀池".*<\/context>\n<s [^>]+>Check the pool\./)
    expect(prompts).toMatch(/"topic":"词缀池".*<\/context>\n<s [^>]+>Inspect the pool\./)
    expect(prompts).toContain('"topic":"仓库搜索"')
    expect(prompts).toContain('"topic":"更换装备"')
    expect(prompts).toContain('"name":"Body Armour"')
    expect(prompts).not.toMatch(/Excluded|<context[^>]*>.*(?:Waystone sustain|Crafting modifiers)/)
  } finally {
    r.close()
  }
})

it('宿主补挂子标题和嵌套章节后，外层已译段落沿用原主题且不重发', async () => {
  const r = reader(
    'maxroll',
    maxroll('<section><h2>Waystone sustain</h2><p id="stock">Count the pool.</p></section>'),
  )
  try {
    const p = document.querySelector('#stock')
    if (!p) throw Error('缺少库存段落')
    await vi.waitFor(() => expect(p.textContent).toBe('继续向前。'))
    p.insertAdjacentHTML(
      'beforebegin',
      '<h3>Run order</h3><section><h4>Crafting modifiers</h4><p id="craft">Check the pool.</p></section>',
    )
    p.insertAdjacentHTML('afterend', '<p id="later">Switch back once the pool is stable.</p>')
    await vi.waitFor(() => expect(document.querySelector('#later')?.textContent).toBe('继续向前。'))
    const prompts = r.bodies.map((b) => JSON.parse(b).messages[1].content).join('\n')
    expect(prompts.match(/>Count the pool\.<\/s>/g)).toHaveLength(1)
    expect(prompts).toMatch(/"topic":"词缀池".*<\/context>\n<s [^>]+>Check the pool\./)
    expect(prompts).toMatch(/"topic":"物资库存".*<\/context>\n<s [^>]+>Switch back/)
    expect(p.textContent).toBe('继续向前。')
    r.command('toggle')
    expect(p.textContent).toBe('Count the pool.')
  } finally {
    r.close()
  }
})

it('用量预估包含主题和行内实体，装备、武器组和插槽分别判断', async () => {
  const r = reader(
    'maxroll',
    maxroll(`
    <section><h2>Body Armour</h2><p>Slot in the unique one.</p></section>
    <section><p>Use <a href="#jump">Leap</a> on Weapon Set 2.</p>
    <p>Slot in a support gem in the socket.</p>
    <p>Keep your mana pool full.</p></section>`),
    undefined,
    undefined,
    'test',
    { auto: false },
  )
  try {
    await vi.waitFor(() => expect(r.popup().plans?.start?.count).toBe(4))
    const plan = r.popup().plans?.start
    expect(r.popup('start', plan?.stamp).ok).toBe(true)
    await vi.waitFor(() => expect(r.popup().settled).toBe(true))
    const prompts = r.bodies.map((b) => JSON.parse(b).messages[1].content).join('\n')
    expect(prompts).toContain('"topic":"更换装备"')
    expect(prompts).toContain('"topic":"武器组配置"')
    expect(prompts).toContain('"topic":"插槽镶嵌"')
    expect(prompts.match(/"topic":/g)).toHaveLength(3)
    expect(r.popup().used).toBe(plan?.chars)
  } finally {
    r.close()
  }
})

it('嵌套列表无法合句时就地翻译连接词，不把它们单独送译', async () => {
  const row =
    '<li>Pick <strong>Rings</strong> and <strong>Belts</strong> or <strong>Gloves</strong>.<ul><li>Keep your gear.</li></ul></li>'
  const r = reader('maxroll', maxroll(`<ul>${row}</ul>`))
  try {
    await vi.waitFor(() => expect(document.querySelector('li li')?.textContent).toBe('继续向前。'))
    const prompts = r.bodies.map((body) => JSON.parse(body).messages[1].content).join('')
    expect(prompts).not.toMatch(/<s id="[^"]+">(?:and|or)<\/s>/)
    expect(document.querySelector('li')?.textContent).toContain('测试甲 和 测试乙 或 测试丙')
    r.command('toggle')
    expect(document.querySelector('li')?.outerHTML).toBe(row)
  } finally {
    r.close()
  }
})

it.each([true, false])('图标在请求中或写回后挂载都复用整句，等待响应 %s', async (waiting) => {
  let release!: () => void
  const hold = new Promise<void>((ok) => {
    release = ok
  })
  const line = (icon: boolean) => {
    const item = (s: string) =>
      `<span><span class="item">${icon ? `<span><span class="icon"></span><span>${s}</span></span>` : s}</span></span>`
    return `Learn about ${item('Blue')} and ${item('Red')} properly.`
  }
  const r = reader('maxroll', maxroll(`<ul><li>${line(false)}</li></ul>`), hold, (prompt) => {
    const id = prompt.match(/<s id="([^"]+)">/)?.[1]
    return replayFrames([`<t id="${id}">了解⟦0⟧蓝色⟦1⟧和⟦2⟧红色⟦3⟧。</t>`])
  })
  try {
    const li = document.querySelector('li')
    if (!li) throw Error('未找到列表项')
    await vi.waitFor(() => expect(r.bodies).toHaveLength(1))
    if (!waiting) {
      release()
      await vi.waitFor(() => expect(li.textContent).toBe('了解蓝色和红色。'))
    }
    li.innerHTML = line(true)
    const icon = li.querySelector('.icon')
    await new Promise((ok) => setTimeout(ok, 300))
    release()
    await vi.waitFor(() => expect(li.textContent).toBe('了解蓝色和红色。'))
    expect(r.bodies).toHaveLength(1)
    expect(r.popup()).toMatchObject({ total: 1, done: 1 })
    r.command('toggle')
    expect(li.innerHTML).toBe(line(true))
    expect(li.querySelector('.icon')).toBe(icon)
  } finally {
    release()
    r.close()
  }
})

it('宿主包装层复制已显示的中文时只重绑相同文字，原文恢复到新节点', async () => {
  const r = reader(
    'maxroll',
    maxroll('<ul><li>Use <span><span class="item">Blue</span></span> properly.</li></ul>'),
    undefined,
    (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      return replayFrames([`<t id="${id}">使用⟦0⟧蓝色⟦1⟧。</t>`])
    },
  )
  try {
    const li = document.querySelector('li')
    const item = li?.querySelector('.item')
    if (!li || !item) throw Error('未找到物品')
    await vi.waitFor(() => expect(li.textContent).toBe('使用蓝色。'))
    item.innerHTML = `<span><span class="icon"></span><span class="name">${item.textContent}</span></span>`
    const leaf = item.querySelector('.name')
    if (!leaf) throw Error('未找到物品名称')
    await new Promise((ok) => setTimeout(ok, 350))
    expect(r.bodies).toHaveLength(1)
    expect(li.textContent).toBe('使用蓝色。')
    r.command('toggle')
    expect(leaf.textContent).toBe('Blue')
    expect(li.textContent).toBe('Use Blue properly.')
    r.command('toggle')
    expect(leaf.textContent).toBe('蓝色')
    item.innerHTML = '<span><span></span><span>Red</span></span>'
    // 切回原文会停止跟随。真正换文后应保留新原文，待主动开始再发。
    await vi.waitFor(() => expect(li.textContent).toBe('Use Red properly.'))
    expect(r.bodies).toHaveLength(1)
    expect(r.popup('start', r.popup().plans?.start?.stamp).ok).toBe(true)
    await vi.waitFor(() => expect(r.bodies).toHaveLength(2))
    expect(r.bodies[1]).toContain('Red')
    r.command('toggle')
    expect(li.textContent).toBe('Use Red properly.')
  } finally {
    r.close()
  }
})

it('等待确认时挂载的正文进入新清单，旧按钮不能授权新增内容', async () => {
  const r = reader(
    'maxroll',
    maxroll('<p>Keep the first item.</p>'),
    undefined,
    undefined,
    'test',
    { charLimit: 1 },
  )
  try {
    await vi.waitFor(() => expect(r.popup().offer?.count).toBe(1))
    const old = r.popup().offer
    document
      .querySelector('#main-article')
      ?.insertAdjacentHTML('beforeend', '<p>Read the second step.</p>')
    expect(r.popup('approve', old?.stamp).ok).toBe(false)
    await vi.waitFor(() => expect(r.popup().offer?.count).toBe(2))
    const updated = r.popup().offer
    expect(updated?.stamp).not.toBe(old?.stamp)
    expect(updated?.chars).toBe('Keep the first item.Read the second step.'.length)
    expect(r.bodies).toHaveLength(0)
    expect(r.popup('approve', updated?.stamp).ok).toBe(true)
    await vi.waitFor(() => expect(r.popup()).toMatchObject({ done: 2, settled: true }))
    expect(r.bodies).toHaveLength(1)
  } finally {
    r.close()
  }
})

it('嵌套强调与数值属于同一句，恢复原文不替换强调节点', async () => {
  const html = '<li><span><strong><mark>Magic</mark></strong></span> items have 2 modifiers.</li>'
  const r = reader('maxroll', maxroll(`<ul>${html}</ul>`), undefined, (prompt) => {
    const id = prompt.match(/<s id="([^"]+)">/)?.[1]
    return replayFrames([`<t id="${id}">⟦0⟧魔法⟦1⟧物品有 ⟦2⟧ 条词缀。</t>`])
  })
  try {
    const mark = document.querySelector('#main-article mark')
    await vi.waitFor(() => expect(r.bodies.length).toBeGreaterThan(0))
    expect(JSON.parse(r.bodies[0] ?? '{}').messages[1].content).toContain(
      '⟦0⟧Magic⟦1⟧ items have ⟦2⟧ modifiers.',
    )
    await vi.waitFor(() => expect(mark?.textContent).toBe('魔法'))
    expect(document.querySelector('#main-article li')?.textContent).toBe('魔法物品有 2 条词缀。')
    r.command('toggle')
    expect(document.querySelector('#main-article mark')).toBe(mark)
    expect(document.querySelector('#main-article li')?.outerHTML).toBe(html)
  } finally {
    r.close()
  }
})

it('强调内部的隐藏文字和控件不加入正文或语境', async () => {
  const r = reader(
    'maxroll',
    maxroll(`<ul>
    <li><span><strong><mark style="display:none">Excluded note.</mark></strong></span>Walk to the gate.</li>
    <li><span><strong><button>Excluded action.</button></strong></span>Return to town.</li>
    </ul>`),
  )
  try {
    await vi.waitFor(() => expect(r.popup().done).toBe(2))
    expect(r.bodies.join('')).not.toContain('Excluded')
    expect(document.querySelector('mark')?.textContent).toBe('Excluded note.')
    expect(document.querySelector('#main-article button')?.textContent).toBe('Excluded action.')
  } finally {
    r.close()
  }
})

it.each([
  ['mistral/mistral-small-latest', 'sse'],
  ['deepseek-flash', 'json'],
  ['gemini-4-hydrogen', 'split'],
  ['gemini-helium', 'split'],
  ['unknown-local-model', 'sse'],
] as const)('Domistae 多段回放 %s，标记损坏只补发缺段，保留英文名可核对', async (model, format) => {
  const attempts = new Map<string, number>()
  const groups: string[][] = []
  const rows = Array.from(
    { length: 17 },
    (_, i) => `<li><strong>Pick</strong> a reward after stage ${i + 10}.</li>`,
  )
  const r = reader(
    'domistae',
    `<article class="guide-content"><ul>${rows.join('')}<li>Chaotic Monsters</li></ul>${excluded}</article>`,
    undefined,
    (prompt) => {
      const group: string[] = []
      groups.push(group)
      const parts = [...prompt.matchAll(/<s id="([^"]+)">([\s\S]*?)<\/s>/g)].map(
        ([, id, source]) => {
          const key = id ?? ''
          group.push(key)
          const n = (attempts.get(key) ?? 0) + 1
          attempts.set(key, n)
          if (source === 'Chaotic Monsters') return `<t id="${key}">Chaotic Monsters</t>`
          // 仿照强调标记前多出的尖括号，仅破坏第二批。
          const mark = groups.length === 2 ? '<' : ''
          return `<t id="${key}">${mark}⟦0⟧选择⟦1⟧奖励，阶段⟦2⟧。</t>`
        },
      )
      return format === 'json'
        ? Response.json({
            choices: [{ message: { content: parts.join('') }, finish_reason: 'stop' }],
          })
        : replayFrames(
            format === 'split' ? parts.flatMap((part) => [part.slice(0, 4), part.slice(4)]) : parts,
          )
    },
    model,
  )
  try {
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({
        settled: true,
        done: 18,
        review: 1,
        failed: 0,
      }),
    )
    expect(groups[1]?.length).toBeGreaterThan(1)
    expect(Math.max(...groups.map((g) => g.length))).toBeLessThanOrEqual(7)
    expect([...attempts].filter(([, n]) => n === 2).map(([id]) => id)).toEqual(groups[1])
    expect(attempts.size).toBe(18)
    expect(Math.max(...attempts.values())).toBe(2)
    expect(
      r.bodies.every((body) => JSON.parse(body).model === model && !body.includes('Excluded')),
    ).toBe(true)
    expect([...document.querySelectorAll('li strong')].map((n) => n.textContent)).toEqual(
      Array(17).fill('选择'),
    )
    expect(document.querySelector('ul')?.textContent).toContain('阶段26')
    expect(document.querySelector('ul')?.textContent).not.toContain('<')
    r.command('toggle')
    expect(document.querySelector('ul')?.textContent).toContain('Pick a reward after stage 26.')
  } finally {
    r.close()
  }
})

it('升级总览的末句可能漏译，保留数字和强调，允许定位但不补发', async () => {
  const r = reader(
    'domistae',
    '<article class="guide-content"><ul><li><strong>Keep a safe distance.</strong> Leave at least 3 steps between enemies and gain 1 step per 16 levels. Move back if they get too close.</li></ul></article>',
    undefined,
    (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      return replayFrames([`<t id="${id}">⟦0⟧保持安全距离。⟦1⟧间隔⟦2⟧步，每⟦4⟧级增加⟦3⟧步。</t>`])
    },
  )
  try {
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({
        settled: true,
        complete: false,
        failed: 0,
        review: 1,
        done: 1,
      }),
    )
    expect(document.querySelector('strong')?.textContent).toBe('保持安全距离。')
    expect(document.querySelector('li')?.textContent).toContain('每16级增加1步')
    expect(r.command('review-locate')).toMatchObject({ ok: true })
    r.command('toggle')
    expect(document.querySelector('li')?.textContent).toContain('Move back if')
    r.command('toggle')
    expect(r.bodies).toHaveLength(1)
  } finally {
    r.close()
  }
})

it.each(['json', 'sse'] as const)(
  '%s 拒绝和完整前段一起返回，保留前段，未发送的正文单独继续',
  async (format) => {
    const batches: string[][] = []
    const r = reader(
      'maxroll',
      maxroll(
        ['Go straight.', 'Look up.', 'Walk south.', 'Wait outside.']
          .map((s) => `<p>${s}</p>`)
          .join(''),
      ),
      undefined,
      (prompt) => {
        const ids = [...prompt.matchAll(/<s id="([^"]+)">([^<]*)<\/s>/g)]
        batches.push(ids.map((m) => m[2] ?? ''))
        if (batches.length === 1) {
          const content = `<t id="${ids[0]?.[1]}">走直线。</t><t id="${ids[1]?.[1]}">半句`
          const choice = { finish_reason: 'content_filter' }
          if (format === 'json')
            return Response.json({ choices: [{ ...choice, message: { content } }] })
          return new Response(
            'data: ' +
              JSON.stringify({ choices: [{ ...choice, delta: { content } }] }) +
              '\n\ndata: [DONE]\n\n',
            { headers: { 'content-type': 'text/event-stream' } },
          )
        }
        return replayFrames(ids.map((m) => `<t id="${m[1]}">继续前进。</t>`))
      },
    )
    try {
      await vi.waitFor(() =>
        expect(r.command('status')).toMatchObject({
          active: false,
          done: 1,
          failed: 2,
          remaining: 1,
          setup: false,
        }),
      )
      expect(batches).toHaveLength(1)
      expect(document.querySelector('#main-article p')?.textContent).toBe('走直线。')
      expect(document.body.textContent).not.toContain('半句')
      r.command('retry')
      await vi.waitFor(() =>
        expect(r.command('status')).toMatchObject({
          done: 3,
          failed: 0,
          remaining: 1,
          following: false,
        }),
      )
      expect(batches[1]).toEqual(['Look up.', 'Walk south.'])
      r.command('start')
      await vi.waitFor(() =>
        expect(r.command('status')).toMatchObject({ done: 4, failed: 0, remaining: 0 }),
      )
      expect(batches[2]).toEqual(['Wait outside.'])
    } finally {
      r.close()
    }
  },
)

it('服务拒绝后弹窗只重试原失败项，旧范围失效，重新确认剩余段再发送', async () => {
  const batches: string[][] = []
  const r = reader(
    'maxroll',
    maxroll(
      '<p>Look for another exit.</p><p>Take a short break.</p><p>Wait outside.</p><p>Go inside.</p>',
    ),
    undefined,
    (prompt) => {
      const ids = [...prompt.matchAll(/<s id="([^"]+)">([^<]*)<\/s>/g)]
      batches.push(ids.map((m) => m[2] ?? ''))
      if (batches.length === 1)
        return Response.json({ choices: [{ message: { refusal: 'Declined' } }] })
      return replayFrames(ids.map((m) => `<t id="${m[1]}">继续前进。</t>`))
    },
  )
  try {
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ following: false, failed: 3, remaining: 1 }),
    )
    const { plans } = r.popup()
    expect(plans?.start?.count).toBe(4)
    expect(plans?.retry).toMatchObject({ count: 3, approved: true })
    expect(r.popup('retry', plans?.retry?.stamp).ok).toBe(true)
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ done: 3, failed: 0, remaining: 1 }),
    )
    expect(batches[1]).toEqual(batches[0])
    expect(r.popup('start', plans?.start?.stamp).ok).toBe(false)
    expect(batches).toHaveLength(2)
    const pending = r.popup().plans?.start
    expect(pending?.count).toBe(1)
    expect(r.popup('start', pending?.stamp).ok).toBe(true)
    await vi.waitFor(() => expect(r.command('status')).toMatchObject({ done: 4, failed: 0 }))
    expect(batches[2]).toEqual(['Go inside.'])
  } finally {
    r.close()
  }
})

it.each([false, true])(
  '单段外层标签损坏只补一次，不提示改设置，持续损坏 %s',
  async (persistent) => {
    let calls = 0
    const r = reader('maxroll', maxroll('<p>Wait outside.</p>'), undefined, (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      return replayFrames([
        `<t id="${id}">等在外面。${++calls === 1 || persistent ? '</s>' : '</t>'}`,
      ])
    })
    try {
      await vi.waitFor(() =>
        expect(r.command('status')).toMatchObject({
          requests: 2,
          active: false,
          failed: persistent ? 1 : 0,
          setup: false,
          done: persistent ? 0 : 1,
        }),
      )
      expect(document.querySelector('#main-article p')?.textContent).toBe(
        persistent ? 'Wait outside.' : '等在外面。',
      )
      expect(calls).toBe(2)
    } finally {
      r.close()
    }
  },
)

it.each([
  ['网关超时', () => new Response(null, { status: 504 })],
  [
    '整批拒绝',
    () => Response.json({ choices: [{ message: { refusal: 'Declined' }, finish_reason: 'stop' }] }),
  ],
  [
    '部分闭合后拒绝',
    (id: string) => replayFrames([`<t id="${id}">向前走。</t>`], 'content_filter'),
  ],
] as const)('poe2.com 回放%s，已交付段保留，不自动重发或引导改 Key', async (name, reply) => {
  const r = reader(
    'poe2',
    '<div class="entry-content"><p>Walk forward.</p><p>Read the next page.</p></div>',
    undefined,
    (prompt) => reply(prompt.match(/<s id="([^"]+)">/)?.[1] ?? ''),
  )
  try {
    const done = name === '部分闭合后拒绝' ? 1 : 0
    await vi.waitFor(
      () =>
        expect(r.command('status')).toMatchObject({
          done,
          failed: 2 - done,
          remaining: 0,
          active: false,
          setup: false,
        }),
      { timeout: 2600 },
    )
    expect(r.bodies).toHaveLength(1)
    if (name === '网关超时') expect(r.popup().error).toContain('网关超时')
    if (done) expect(document.querySelector('p')?.textContent).toBe('向前走。')
  } finally {
    r.close()
  }
})

it.each([
  () => Response.json({ candidates: [] }),
  () => Response.json({ choices: [{ message: { content: '请求已收到。' } }] }),
  () =>
    new Response('data: {"error":{"message":"bad"}}\n\ndata: [DONE]\n\n', {
      headers: { 'content-type': 'text/event-stream' },
    }),
])('接口返回不兼容数据时原页停止，保留英文且只发一次 %#', async (reply) => {
  const r = reader('maxroll', maxroll('<p>Walk forward.</p>'), undefined, reply)
  try {
    await vi.waitFor(() => expect(r.command('status')).toMatchObject({ failed: 1, active: false }))
    expect(r.bodies).toHaveLength(1)
    expect(document.body.textContent).toContain('Walk forward.')
  } finally {
    r.close()
  }
})

it.each(['sse', 'json'])('%s 输出耗尽，首批没有正文也能缩批补回，短句只发两次', async (format) => {
  const batches: string[][] = []
  const r = reader(
    'maxroll',
    maxroll('<p>Go north.</p><p>Turn left.</p><p>Wait here.</p>'),
    undefined,
    (prompt) => {
      const ids = Array.from(prompt.matchAll(/<s id="([^"]+)">/g), (m) => m[1] ?? '')
      batches.push(ids)
      if (batches.length === 1) {
        if (format === 'sse') return replayFrames([], 'length')
        return Response.json({ choices: [{ message: { content: null }, finish_reason: 'length' }] })
      }
      return replayFrames(ids.map((id) => `<t id="${id}">向前走。</t>`))
    },
  )
  try {
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ done: 3, failed: 0, setup: false }),
    )
    expect(batches.map((b) => b.length)).toEqual([3, 2, 1])
    expect(batches.slice(1).flat()).toEqual(batches[0])
  } finally {
    r.close()
  }
})

it('同篇已收到合格译文后遇到一次空回复，继续翻译其余正文，只补发缺段', async () => {
  const rows = Array.from(
    { length: 24 },
    (_, i) => `<p>Keep moving along path ${String.fromCharCode(65 + i)}.</p>`,
  )
  const batches: string[][] = []
  const r = reader('maxroll', maxroll(rows.join('')), undefined, (prompt) => {
    const ids = Array.from(prompt.matchAll(/<s id="([^"]+)">/g), (m) => m[1] ?? '')
    batches.push(ids)
    if (batches.length === 2) return replayFrames([], 'stop')
    return replayFrames(ids.map((id) => `<t id="${id}">继续向前。</t>`))
  })
  try {
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ done: 24, failed: 0, setup: false }),
    )
    expect(batches.slice(0, 3).map((b) => b.length)).toEqual([3, 18, 3])
    expect(batches.slice(3).flat()).toEqual(batches[1])
    expect(batches.slice(3).every((b) => b.length <= 4)).toBe(true)
  } finally {
    r.close()
  }
})

it.each(['分段异常', '断线', '网关超时'] as const)(
  '前批已验证服务可用，后批%s不影响剩余正文，传输结果不明时不重复付费',
  async (problem) => {
    const rows = Array.from(
      { length: 24 },
      (_, i) => `<p>Check the next path ${String.fromCharCode(65 + i)}.</p>`,
    )
    const batches: string[][] = []
    const r = reader('maxroll', maxroll(rows.join('')), undefined, (prompt) => {
      const ids = Array.from(prompt.matchAll(/<s id="([^"]+)">/g), (m) => m[1] ?? '')
      batches.push(ids)
      if (batches.length === 2) {
        if (problem === '断线') throw new TypeError('offline')
        if (problem === '网关超时') return new Response(null, { status: 504 })
        return replayFrames(['没有按段号返回。'])
      }
      return replayFrames(ids.map((id) => `<t id="${id}">核对下一条路。</t>`))
    })
    try {
      const failed = problem === '分段异常' ? 0 : 18
      await vi.waitFor(() =>
        expect(r.command('status')).toMatchObject({
          done: 24 - failed,
          failed,
          remaining: 0,
          setup: false,
        }),
      )
      expect(batches.slice(0, 3).map((b) => b.length)).toEqual([3, 18, 3])
      expect(batches.slice(3).flat()).toEqual(failed ? [] : batches[1])
      expect(batches.slice(3).every((b) => b.length <= 4)).toBe(true)
      expect(document.querySelector('#main-article p:last-child')?.textContent).toBe(
        '核对下一条路。',
      )
      expect(document.body.textContent).not.toContain('没有按段号返回')
    } finally {
      r.close()
    }
  },
)

it.each(['stop', null])('中途丢失分段标签只在服务确认正常结束后补发一次（%s）', async (finish) => {
  const r = reader(
    'maxroll',
    maxroll('<p>Walk left.</p><p>Walk right.</p><p>Walk north.</p><p>Stay here.</p>'),
    undefined,
    (prompt) => {
      const ids = Array.from(prompt.matchAll(/<s id="([^"]+)">/g), (m) => m[1])
      if (ids.length === 3) return replayFrames(ids.map((id) => `<t id="${id}">向前走。</t>`))
      return Response.json({
        choices: [{ message: { content: '未分段的回复。' }, finish_reason: finish }],
      })
    },
  )
  try {
    await vi.waitFor(() => expect(r.popup()).toMatchObject({ done: 3, failed: 1, active: false }))
    expect(r.bodies).toHaveLength(finish ? 3 : 2)
    expect(r.popup().error).toContain('分段')
    expect(document.querySelector('#main-article p:last-child')?.textContent).toBe('Stay here.')
  } finally {
    r.close()
  }
})

it.each(['stop', 'length'])('短句一直没有正文（%s），保留原文并避免反复收费', async (finish) => {
  const r = reader('maxroll', maxroll('<p>Go north.</p>'), undefined, () =>
    replayFrames([], finish),
  )
  try {
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ failed: 1, active: false, setup: false }),
    )
    expect(r.bodies).toHaveLength(finish === 'length' ? 2 : 1)
    expect(document.querySelector('#main-article p')?.textContent).toBe('Go north.')
    expect(r.popup().error).toContain(finish === 'length' ? '输出上限' : '空')
  } finally {
    r.close()
  }
})

it('先收到一段完整译文再报错，保留这一段并停止重发', async () => {
  const r = reader(
    'maxroll',
    maxroll('<p>Walk forward.</p><p>Use another path.</p>'),
    undefined,
    (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      const content = `<t id="${id}">继续向前。</t>`
      const data = JSON.stringify({ choices: [{ delta: { content } }] })
      return new Response(`data: ${data}\n\ndata: {"error":{"message":"bad"}}\n\n`, {
        headers: { 'content-type': 'text/event-stream' },
      })
    },
  )
  try {
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ active: false, failed: 1, setup: true }),
    )
    expect(r.bodies).toHaveLength(1)
    expect(document.body.textContent).toContain('继续向前。')
    expect(document.body.textContent).toContain('Use another path.')
  } finally {
    r.close()
  }
})

it('仅在确认后重译定位到的可疑段，原文往返和失败都保留其他译文', async () => {
  let calls = 0
  const r = reader(
    'maxroll',
    maxroll('<p>Chaotic Monsters</p><p>Increase monster density.</p><p>Walk forward.</p>'),
    undefined,
    (prompt) => {
      calls++
      if (calls === 2) return new Response(null, { status: 402 })
      const content = Array.from(
        prompt.matchAll(/<s id="([^"]+)">([^<]*)<\/s>/g),
        ([, id, src]) => {
          const text =
            src === 'Chaotic Monsters'
              ? 'Chaotic Monsters'
              : src === 'Walk forward.'
                ? '向前走。'
                : calls === 1
                  ? '增加稀有度。'
                  : '增加怪物密度。'
          return `<t id="${id}">${text}</t>`
        },
      ).join('')
      return Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] })
    },
  )
  try {
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({
        done: 3,
        total: 3,
        review: 2,
        preservedNames: 1,
        remaining: 0,
        failed: 0,
        complete: false,
        settled: true,
      }),
    )
    expect(r.command('review-send').ok).toBe(false)
    r.command('review-locate')
    r.command('review-locate')
    r.command('review-one')
    expect(r.bodies).toHaveLength(1)
    r.command('review-send')
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({
        setup: true,
        review: 2,
        remaining: 0,
        failed: 0,
      }),
    )
    expect(document.body.textContent).toContain('增加稀有度。')
    r.command('toggle')
    expect(r.command('review-send').ok).toBe(false)
    r.command('toggle')
    r.command('review-locate')
    r.command('review-locate')
    r.command('review-one')
    r.command('review-send')
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({
        review: 1,
        done: 3,
        failed: 0,
        following: false,
      }),
    )
    expect(document.body.textContent).toContain('增加怪物密度。')
    expect(document.body.textContent).toContain('向前走。')
    expect(r.bodies).toHaveLength(3)
    for (const body of r.bodies.slice(1)) {
      expect(body).toContain('Increase monster density.')
      expect(body).not.toContain('Walk forward.')
      expect(body).not.toContain('Chaotic Monsters')
    }
  } finally {
    r.close()
  }
})

it('单段重译被拒绝后不把其他待译段变成重试目标，下次明确启动才补齐', async () => {
  let calls = 0
  const r = reader('maxroll', maxroll('<p>Increase monster density.</p>'), undefined, (prompt) => {
    if (++calls === 2) return new Response(null, { status: 401 })
    const id = prompt.match(/<s id="([^"]+)">/)?.[1]
    const text = calls === 1 ? '提高稀有度。' : '另一段。'
    const content = `<t id="${id}">${text}</t>`
    return Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] })
  })
  try {
    await vi.waitFor(() => expect(r.command('status')).toMatchObject({ review: 1, done: 1 }))
    r.command('stop')
    document
      .querySelector('#main-article')
      ?.insertAdjacentHTML('beforeend', '<p>New unrelated section.</p>')
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({
        review: 1,
        remaining: 1,
        failed: 0,
        following: false,
      }),
    )
    r.command('review-locate')
    r.command('review-one')
    r.command('review-send')
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ setup: true, review: 1, requests: 2 }),
    )
    expect(r.command('status')).toMatchObject({ remaining: 1, failed: 0 })
    expect(r.command('retry').ok).toBe(false)
    expect(r.bodies).toHaveLength(2)
    r.command('start')
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ remaining: 0, done: 2, review: 1 }),
    )
    expect(r.bodies[2]).toContain('New unrelated section.')
    expect(r.bodies[2]).not.toContain('Increase monster density.')
  } finally {
    r.close()
  }
})

it('全部重试按失败段集合发出，不附带刚展开的正文', async () => {
  let calls = 0
  const r = reader(
    'maxroll',
    maxroll('<p>Walk straight.</p><p>Turn left.</p>'),
    undefined,
    (prompt) => {
      if (++calls === 1) return new Response(null, { status: 401 })
      const content = [...prompt.matchAll(/<s id="([^"]+)">/g)]
        .map(([, id]) => `<t id="${id}">向前走。</t>`)
        .join('')
      return Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] })
    },
  )
  try {
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ failed: 2, following: false }),
    )
    document.querySelector('#main-article')?.insertAdjacentHTML('beforeend', '<p>Wait here.</p>')
    await vi.waitFor(() => expect(r.command('status')).toMatchObject({ remaining: 1 }))
    r.command('retry')
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({
        failed: 0,
        done: 2,
        remaining: 1,
        following: false,
      }),
    )
    expect(r.bodies).toHaveLength(2)
    expect(r.bodies[1]).not.toContain('Wait here.')
  } finally {
    r.close()
  }
})

it('首批三句用输入标签返回中文时直接写回，继续下一批且能还原', async () => {
  const r = reader(
    'mobalytics',
    '<main><section><h2>Build Overview</h2><p>Fast clear</p><p>Looks great</p><p>Needs charges</p><p>Walk forward.</p></section></main>',
    undefined,
    (prompt) =>
      replayFrames(
        [...prompt.matchAll(/<s id="([^"]+)">/g)].flatMap(([, id]) => [
          `<s id="${id}">继续`,
          '前进。</',
          's>',
        ]),
      ),
  )
  try {
    await vi.waitFor(() => expect(r.popup()).toMatchObject({ done: 4, failed: 0, cached: 0 }))
    expect(
      r.bodies.map((body) => JSON.parse(body).messages[1].content.match(/<s id=/g).length),
    ).toEqual([3, 1])
    expect([...document.querySelectorAll('p')].map((p) => p.textContent)).toEqual(
      Array(4).fill('继续前进。'),
    )
    r.command('toggle')
    expect(document.querySelector('p')?.textContent).toBe('Fast clear')
  } finally {
    r.close()
  }
})

it.each(['原文回显', '没有段号'])(
  '%s 只发一次，提示分段问题，不将重试引向服务设置',
  async (kind) => {
    const r = reader('maxroll', maxroll('<p>Walk ahead.</p>'), undefined, (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      return replayFrames([kind === '原文回显' ? `<s id="${id}">Walk ahead.</s>` : '向前走。'])
    })
    try {
      await vi.waitFor(() =>
        expect(r.command('status')).toMatchObject({ active: false, failed: 1, setup: false }),
      )
      expect(r.popup().error).toContain('分段')
      expect(document.querySelector('#main-article p')?.textContent).toBe('Walk ahead.')
      expect(r.bodies).toHaveLength(1)
    } finally {
      r.close()
    }
  },
)

it('输入标签内的译文仍须保留数字，失败提示区别于链接换序', async () => {
  const r = reader('maxroll', maxroll('<p>Wait for 10 seconds.</p>'), undefined, (prompt) => {
    const id = prompt.match(/<s id="([^"]+)">/)?.[1]
    return replayFrames([`<s id="${id}">稍等。</s>`])
  })
  try {
    await vi.waitFor(() => expect(r.popup().failed).toBe(1))
    expect(r.popup().error).toContain('格式')
    expect(r.popup().error).not.toContain('链接')
    expect(document.querySelector('#main-article p')?.textContent).toBe('Wait for 10 seconds.')
    expect(r.bodies).toHaveLength(2)
  } finally {
    r.close()
  }
})

it('整段英文回显不报完成，也不自动付费重发', async () => {
  const r = reader(
    'maxroll',
    maxroll('<p>Walk slowly to the next area.</p>'),
    undefined,
    (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      const content = `<t id="${id}">Walk slowly to the next area.</t>`
      return Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] })
    },
  )
  try {
    await vi.waitFor(() => expect(r.command('status')).toMatchObject({ settled: true }))
    expect(r.command('status')).toMatchObject({
      review: 1,
      complete: false,
      failed: 0,
      requests: 1,
    })
  } finally {
    r.close()
  }
})

it.each([401, 402])('重译收到 %i 仍显示上次结果，原文往返并在原页重试', async (status) => {
  let calls = 0
  const r = reader('maxroll', maxroll('<p>Walk forward.</p>'), undefined, (prompt) => {
    const id = prompt.match(/<s id="([^"]+)">/)?.[1]
    if (++calls === 1)
      return Response.json({
        choices: [{ message: { content: `<t id="${id}">往前走。</t>` }, finish_reason: 'stop' }],
      })
    if (calls === 2) return new Response(null, { status })
    return Response.json({
      choices: [{ message: { content: `<t id="${id}">向前走。</t>` }, finish_reason: 'stop' }],
    })
  })
  try {
    const p = document.querySelector('#main-article p')
    await vi.waitFor(() => expect(p?.textContent).toBe('往前走。'))
    r.command('force-start')
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({
        requests: 2,
        remaining: 0,
        failed: 0,
        setup: true,
        complete: false,
      }),
    )
    expect(p?.textContent).toBe('往前走。')
    r.command('toggle')
    expect(p?.textContent).toBe('Walk forward.')
    r.command('toggle')
    expect(p?.textContent).toBe('往前走。')
    expect(r.bodies).toHaveLength(2)
    expect(r.command('force-start')).toMatchObject({ ok: true })
    await vi.waitFor(() => expect(r.bodies).toHaveLength(3))
    await vi.waitFor(() => expect(p?.textContent).toBe('向前走。'))
  } finally {
    r.close()
  }
})

it('坏帧不能把否定句的前后半句拼成肯定句，保留闭合段并允许手动补译缺段', async () => {
  let calls = 0
  const r = reader(
    'maxroll',
    maxroll('<p>Walk forward.</p><p>Do not use the orb.</p>'),
    undefined,
    (prompt) => {
      if (++calls > 1) {
        const id = prompt.match(/<s id="([^"]+)">/)?.[1]
        return Response.json({
          choices: [
            { message: { content: `<t id="${id}">请不要使用通货。</t>` }, finish_reason: 'stop' },
          ],
        })
      }
      const frame = (content: string) =>
        `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`
      return new Response(
        frame('<t id="b1">继续向前。</t><t id="b2">请') +
          'data: {"choices":[{"delta":{"content":"不要"}\n\n' +
          frame('使用通货。</t>') +
          'data: [DONE]\n\n',
        { headers: { 'content-type': 'text/event-stream' } },
      )
    },
  )
  try {
    await vi.waitFor(() =>
      expect(document.querySelector('#main-article p')?.textContent).toBe('继续向前。'),
    )
    expect(r.command('status')).toMatchObject({ failed: 1, active: false })
    expect(document.querySelectorAll('#main-article p')[1]?.textContent).toBe('Do not use the orb.')
    expect(r.bodies).toHaveLength(1)
    r.command('retry')
    await vi.waitFor(() =>
      expect(document.querySelectorAll('#main-article p')[1]?.textContent).toBe('请不要使用通货。'),
    )
    expect(r.bodies).toHaveLength(2)
    expect(r.bodies[1]).not.toContain('Walk forward.')
  } finally {
    r.close()
  }
})

// 旋风斩攻略的搭配、带编号的辅助、条件后置三种句型。模拟模型先颠倒链接，再按原位置改写。
it.each([
  [
    '搭配',
    'For bosses use ',
    ' with ',
    '.',
    '["打首领时以","⟦0⟧","为主，搭配","⟦1⟧","。"]',
    '打首领时以Blue为主，搭配Red。',
  ],
  ['辅助', '5. Use ', ' support on ', '', '["⟦0⟧. 用","⟦1⟧","辅助","⟦2⟧",""]', '5. 用Blue辅助Red'],
  // 句首译文为空时，保留 Lexical 原文字容器的一个空格。
  [
    '条件',
    'The ',
    ' rotation if you have ',
    ' is easy.',
    '["","⟦0⟧","的连招在有","⟦1⟧","时很简单。"]',
    ' Blue的连招在有Red时很简单。',
  ],
])(
  'Mobalytics 双链接%s句保留点击、悬停、原文及重挂缓存',
  async (_, prefix, middle, suffix, answer, expected) => {
    const link = (s: string) =>
      `<span data-lexical-decorator><span><a href="#${s}"><img alt="">${s}</a></span></span>`
    const prose = (s: string) =>
      s ? `<span data-lexical-text>${s}</span>` : '<br data-lexical-managed-linebreak>'
    const html = prose(prefix) + link('Blue') + prose(middle) + link('Red') + prose(suffix)
    const numbered = prefix.startsWith('5.')
    const bad = numbered ? '⟦0⟧. 给⟦2⟧装⟦1⟧' : '用⟦1⟧搭配⟦0⟧。'
    const r = reader(
      'mobalytics',
      `<main><section><h2>Skill Gems</h2><p>${html}</p></section></main>`,
      undefined,
      (prompt) => {
        const id = prompt.match(/<s id="([^"]+)">/)?.[1]
        return replayFrames([`<t id="${id}">${r.bodies.length === 1 ? bad : answer}</t>`])
      },
    )
    try {
      const p = document.querySelector('p')
      if (!p) throw Error('缺少段落')
      const before = p.innerHTML
      const nodes = Array.from(p.childNodes)
      const anchors = Array.from(p.querySelectorAll('a'))
      const actions: string[] = []
      for (const a of anchors) {
        a.onclick = (e) => {
          e.preventDefault()
          actions.push(a.hash)
        }
        a.onmouseenter = () => {
          actions.push(a.hash)
        }
      }
      await vi.waitFor(() => expect(p.textContent).toBe(expected))
      expect(r.bodies).toHaveLength(2)
      for (const body of r.bodies) {
        const [system, user] = JSON.parse(body).messages
        const id = user.content.match(/<s id="([^"]+)">/)?.[1]
        expect(system.content).toContain(`${id} → ${numbered ? '⟦1⟧ ⟦2⟧' : '⟦0⟧ ⟦1⟧'}`)
      }
      for (const [i, a] of p.querySelectorAll('a').entries()) {
        expect(a).toBe(anchors[i])
        a.dispatchEvent(new MouseEvent('mouseenter'))
        a.click()
      }
      expect(actions).toEqual(['#Blue', '#Blue', '#Red', '#Red'])
      r.command('toggle')
      expect(p.innerHTML).toBe(before)
      for (const [i, n] of nodes.entries()) expect(p.childNodes[i]).toBe(n)
      r.command('toggle')
      p.innerHTML = before
      await vi.waitFor(() => expect(p.textContent).toBe(expected))
      expect(r.bodies).toHaveLength(2)
      r.command('toggle')
      expect(p.innerHTML).toBe(before)
    } finally {
      r.close()
    }
  },
)

it.each([
  ['带引号的普通译文', true],
  ['直接返回正文', true],
  ['链接仍旧倒序', false],
  ['数组残缺', false],
] as const)('五个链接倒装后只补译该段，恢复顺序才写回，%s', async (mode, correct) => {
  const source = 'Use A, then B, then A. Press C before B.'
  const links = source.replace(
    /\b[ABC]\b/g,
    (name) => `<a data-tooltip href="#${name}">${name}</a>`,
  )
  let calls = 0
  const r = reader(
    'mobalytics',
    `<main><section><h2>Build Overview</h2><p>Wait first.</p><p>${links}</p></section></main>`,
    undefined,
    (prompt) => {
      const parts = [...prompt.matchAll(/<s id="([^"]+)">([\s\S]*?)<\/s>/g)]
      if (++calls === 1)
        return replayFrames(
          parts.map(
            ([, id, value]) =>
              `<t id="${id}">${value?.includes('Wait') ? '先等待。' : '用⟦0⟧，再用⟦1⟧和⟦2⟧。用⟦4⟧前先按⟦3⟧。'}</t>`,
          ),
        )
      const reply = [
        '用',
        '⟦0⟧',
        '，再用',
        '⟦1⟧',
        '和',
        '⟦2⟧',
        '。先按',
        '⟦3⟧',
        '，再用',
        '⟦4⟧',
        '。',
      ]
      if (mode === '链接仍旧倒序') reply.splice(7, 3, '⟦4⟧', '，再用', '⟦3⟧')
      const answer =
        mode === '带引号的普通译文' ? reply.join('').replace('⟦3⟧', '"⟦3⟧"') : reply.join('')
      return replayFrames([
        `<t id="${parts[0]?.[1]}">${mode === '数组残缺' ? JSON.stringify(reply).slice(1) : answer}</t>`,
      ])
    },
  )
  try {
    const p = document.querySelectorAll('p')[1]
    const anchors = [...(p?.querySelectorAll('a') ?? [])]
    await vi.waitFor(() =>
      expect(r.popup()).toMatchObject({ done: correct ? 2 : 1, failed: correct ? 0 : 1 }),
    )
    expect(calls).toBe(2)
    const retry = JSON.parse(r.bodies[1] ?? '{}').messages
    expect(retry[1].content).not.toContain('Wait first')
    expect(retry[1].content).toContain('Use ⟦0⟧, then ⟦1⟧, then ⟦2⟧. Press ⟦3⟧ before ⟦4⟧.')
    expect(retry[0].content).not.toMatch(/JSON|数组/)
    expect(retry[0].content).toContain('⟦0⟧ ⟦1⟧ ⟦2⟧ ⟦3⟧ ⟦4⟧')
    const expected =
      mode === '带引号的普通译文'
        ? '用A，再用B和A。先按"C"，再用B。'
        : '用A，再用B和A。先按C，再用B。'
    expect(p?.textContent).toBe(correct ? expected : source)
    expect(anchors).toHaveLength(5)
    for (const [i, a] of anchors.entries()) expect(p?.querySelectorAll('a')[i]).toBe(a)
    if (!correct) expect(r.popup().error).toContain('链接顺序')
    r.command('toggle')
    expect(p?.textContent).toBe(source)
  } finally {
    r.close()
  }
})

it('五个普通链接按译文移动，重复名称按出现次序保留事件和原文', async () => {
  const fragment = 'Use A, then B, then A. Press C before B.'.replace(
    /\b[ABC]\b/g,
    (name) => `<a href="#${name}">${name}</a>`,
  )
  const r = reader(
    'mobalytics',
    `<main><section><h2>Build Overview</h2><p>${fragment}</p></section></main>`,
    undefined,
    (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      return replayFrames([`<t id="${id}">用⟦0⟧，再用⟦1⟧和⟦2⟧。用⟦4⟧前先按⟦3⟧。</t>`])
    },
  )
  try {
    const p = document.querySelector('p')
    if (!p) throw Error('未找到链接段落')
    const old = [...p.querySelectorAll('a')]
    const click = vi.fn((event: Event) => event.preventDefault())
    old[4]?.addEventListener('click', click)
    await vi.waitFor(() => expect(p.textContent).toBe('用A，再用B和A。用B前先按C。'))
    expect(p.querySelectorAll('a')[3]).toBe(old[4])
    p.querySelectorAll('a')[3]?.click()
    expect(click).toHaveBeenCalledOnce()
    r.command('toggle')
    expect(p.innerHTML).toBe(fragment)
    for (const [i, a] of old.entries()) expect(p.querySelectorAll('a')[i]).toBe(a)
    r.command('toggle')
    expect(p.querySelectorAll('a')[3]).toBe(old[4])
    expect(r.bodies).toHaveLength(1)
  } finally {
    r.close()
  }
})

it('模型伪造修饰标签和越界编号时只按原文补出错段一次', async () => {
  const r = reader(
    'maxroll',
    maxroll('<p>Keep your gear.</p><p>Increase life.</p>'),
    undefined,
    (prompt) =>
      replayFrames(
        [...prompt.matchAll(/<s id="([^"]+)">([^<]*)<\/s>/g)].map(
          ([, id, source]) =>
            `<t id="${id}">${source?.startsWith('Keep') ? '保留装备。' : r.bodies.length === 1 ? '<m zh="生命">⟦9⟧</m>' : '提高生命。'}</t>`,
        ),
      ),
  )
  try {
    await vi.waitFor(() => expect(r.popup().done).toBe(2))
    expect(r.bodies).toHaveLength(2)
    const retry = JSON.parse(r.bodies[1] ?? '{}').messages
    expect(retry[1].content).not.toContain('Keep your gear.')
    expect(retry[1].content).toContain('Increase life.')
    expect(retry[0].content).toContain('不得新增编号')
    expect(document.querySelector('#main-article')?.textContent).toBe('保留装备。提高生命。')
  } finally {
    r.close()
  }
})

it('普通链接可随译文换序，不补发，网页追加后仍还原原文', async () => {
  const r = reader(
    'maxroll',
    maxroll('<p>Use <a href="#a">Fireball</a> instead of <a href="#b">Comet</a>.</p>'),
    undefined,
    (prompt) => {
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      return Response.json({
        choices: [
          { message: { content: `<t id="${id}">把⟦1⟧换成⟦0⟧。</t>` }, finish_reason: 'stop' },
        ],
      })
    },
  )
  try {
    await vi.waitFor(() => expect(r.bodies.length).toBeGreaterThan(0))
    expect(r.bodies[0]).not.toContain('行内链接位置固定')
    const p = document.querySelector('#main-article p')
    await vi.waitFor(() => expect(p?.textContent).toBe('把Comet换成Fireball。'))
    expect(r.bodies).toHaveLength(1)
    expect(p?.querySelector('a')?.getAttribute('href')).toBe('#b')
    p?.append(' Use a staff.')
    await vi.waitFor(() => expect(r.bodies.some((b) => b.includes('Use a staff.'))).toBe(true))
    r.command('toggle')
    expect(p?.textContent).toBe('Use Fireball instead of Comet. Use a staff.')
  } finally {
    r.close()
  }
})

it.each(pages)('%s 仅向模型提交当前攻略正文，原页可写回和还原', async (site, template) => {
  const r = reader(site, template.replace('BODY', 'Walk forward.').replace('NOISE', excluded))
  try {
    await vi.waitFor(() => expect(document.body.textContent).toContain('继续向前。'))
    expect(r.bodies).toHaveLength(1)
    expect(r.bodies.join('')).not.toContain('Excluded')
    expect(r.bodies.join('')).toContain('Walk forward.')
    expect(r.command('status')).toMatchObject({ remaining: 0, failed: 0 })
    r.command('toggle')
    expect(document.body.textContent).toContain('Walk forward.')
    expect(document.body.textContent).not.toContain('继续向前。')
  } finally {
    r.close()
  }
})

it('Maxroll 卡片先于正文加载、延迟添加、展开与重挂均不扩大请求范围', async () => {
  const r = reader('maxroll', `<main>${card}</main>`)
  try {
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ localOnly: true, following: false }),
    )
    expect(r.bodies).toHaveLength(0)
    const body =
      '<p>Walk forward.</p><details><summary>Open</summary><p>Use the side path.</p></details>'
    document.body.insertAdjacentHTML('afterbegin', maxroll(body))
    const section = document.getElementById('main-article')
    if (!section) throw Error('缺少攻略正文')
    await vi.waitFor(() => expect(section.querySelector('p')?.textContent).toBe('继续向前。'))
    expect(r.bodies).toHaveLength(1)
    expect(r.bodies[0]).not.toMatch(/Excluded|side path/)
    document.body.insertAdjacentHTML('beforeend', card.repeat(5))
    await new Promise((resolve) => setTimeout(resolve, 330))
    expect(section.querySelector('p')?.textContent).toBe('继续向前。')
    expect(r.command('status')).toMatchObject({ following: true, localOnly: false })
    section.innerHTML = body
    section.querySelector('details')?.setAttribute('open', '')
    await vi.waitFor(() => expect(section.querySelectorAll('p')[1]?.textContent).toBe('继续向前。'))
    expect(r.bodies).toHaveLength(2)
    expect(r.bodies[1]).toContain('Use the side path.')
    expect(r.bodies[1]).not.toMatch(/Excluded|Walk forward/)
  } finally {
    r.close()
  }
})

it('正文暂时不唯一时保留有效译文，暂停新请求，过期节点和新段不能继承原授权', async () => {
  const r = reader('maxroll', maxroll('<p>Walk forward.</p>'))
  try {
    const root = document.getElementById('main-article')
    const p = root?.querySelector('p')
    if (!root || !p) throw Error('缺少攻略段落')
    await vi.waitFor(() => expect(root.textContent).toBe('继续向前。'))
    document.body.insertAdjacentHTML('beforeend', maxroll('<p>Excluded other build.</p>'))
    root.insertAdjacentHTML('beforeend', '<p>New section.</p>')
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ localOnly: true, following: false }),
    )
    expect(root.firstChild?.textContent).toBe('继续向前。')
    expect(r.bodies).toHaveLength(1)
    r.command('toggle')
    expect(root.firstChild?.textContent).toBe('Walk forward.')
    r.command('toggle')
    expect(root.firstChild?.textContent).toBe('继续向前。')
    p.textContent = 'Replacement.'
    document.body.lastElementChild?.remove()
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ localOnly: false, following: false }),
    )
    expect(p.textContent).toBe('Replacement.')
    expect(r.bodies).toHaveLength(1)
  } finally {
    r.close()
  }
})

it('无正文标记、两个正文、藏在弹窗或推荐内的正文均只用本地词库', () => {
  for (const html of [
    card,
    maxroll('<p>One.</p>') + maxroll('<p>Two.</p>'),
    `<div role="dialog">${maxroll('<p>Popup.</p>')}</div>`,
    '<div class="recommendations"><div class="entry-content"><p>More.</p></div></div>',
  ]) {
    document.body.innerHTML = html
    expect(scanPage(document, 'maxroll', new Map()).some((p) => !p.local)).toBe(false)
  }
})

it('请求在途时正文出现歧义，只向仍有效的原节点交付，不继续发下一批', async () => {
  let finish = () => {}
  const pending = new Promise<void>((resolve) => {
    finish = resolve
  })
  const r = reader(
    'maxroll',
    maxroll(`<p>Walk forward.</p><p>Find a sword.</p>
    <p>Defeat the enemy.</p><p>Wait here.</p>`),
    pending,
  )
  try {
    await vi.waitFor(() => expect(r.bodies).toHaveLength(1))
    expect(r.bodies[0]).toContain('Defeat the enemy.')
    expect(r.bodies[0]).not.toContain('Wait here.')
    const [kept, changed, removed] = document.querySelectorAll('#main-article p')
    if (!kept || !changed || !removed) throw Error('缺少在途段落')
    document.body.insertAdjacentHTML('beforeend', maxroll('<p>Excluded other build.</p>'))
    changed.textContent = 'A different stage.'
    removed.remove()
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ localOnly: true, following: false }),
    )
    finish()
    await vi.waitFor(() => expect(kept.textContent).toBe('继续向前。'))
    expect(changed.textContent).toBe('A different stage.')
    expect(removed.textContent).toBe('Defeat the enemy.')
    document.body.lastElementChild?.remove()
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({
        localOnly: false,
        following: false,
        remaining: 2,
      }),
    )
    expect(r.bodies).toHaveLength(1)
  } finally {
    finish()
    r.close()
  }
})

it('正文标记消失后只保留原节点的有效译文，恢复标记不自动发送新增段落', async () => {
  const r = reader('maxroll', maxroll('<p>Walk forward.</p>'))
  try {
    const root = document.getElementById('main-article')
    if (!root) throw Error('缺少攻略正文')
    await vi.waitFor(() => expect(root.textContent).toBe('继续向前。'))
    root.removeAttribute('id')
    await vi.waitFor(() =>
      expect(r.command('status')).toMatchObject({ localOnly: true, following: false }),
    )
    expect(root.textContent).toBe('继续向前。')
    root.innerHTML = '<p>Walk forward.</p><p>Wait for confirmation.</p>'
    await new Promise((resolve) => setTimeout(resolve, 330))
    expect(root.firstChild?.textContent).toBe('Walk forward.')
    root.id = 'main-article'
    await vi.waitFor(() => expect(root.firstChild?.textContent).toBe('继续向前。'))
    expect(r.command('status')).toMatchObject({ localOnly: false, following: false, remaining: 1 })
    expect(r.bodies).toHaveLength(1)
  } finally {
    r.close()
  }
})

it('原页保留缺词英文名，能单独选中查词，链接与切回英文都不变', async () => {
  const r = reader(
    'maxroll',
    maxroll('<p>Use Veyrith Nox with <a href="#gem">Cyclone</a>.</p>'),
    undefined,
    (prompt) =>
      replayFrames(
        [...prompt.matchAll(/<s id="([^"]+)">([^<]*)<\/s>/g)].map(
          (m) => `<t id="${m[1]}">使用⟦0⟧搭配⟦1⟧。</t>`,
        ),
      ),
  )
  try {
    const link = document.querySelector('#main-article a')
    const p = link?.parentElement
    if (!p) throw Error('缺少攻略段落')
    await vi.waitFor(() => expect(p.textContent).toBe('使用Veyrith Nox搭配Cyclone。'))
    expect(r.bodies).toHaveLength(1)
    expect(r.bodies[0]).toContain('Use ⟦0⟧ with ⟦1⟧.')
    const node = p.firstChild
    if (!node) throw Error('缺少正文')
    const range = document.createRange()
    range.setStart(node, 2)
    range.setEnd(node, 13)
    expect(range.toString()).toBe('Veyrith Nox')
    const lookup = (globalThis as { __guideEnglish?: (r: Range) => string }).__guideEnglish
    expect(lookup?.(range)).toBe('')
    range.setEnd(node, 2)
    range.setStart(node, 0)
    expect(lookup?.(range)).toContain('Use Veyrith Nox')
    r.command('toggle')
    expect(p.textContent).toBe('Use Veyrith Nox with Cyclone.')
    expect(p.querySelector('a')).toBe(link)
  } finally {
    r.close()
  }
})

it('行内链接照常点击，排除内容不混进相邻语境，切回原文保留原节点', async () => {
  const r = reader(
    'maxroll',
    maxroll(`<p>Go towards <a href="#way">Camp</a></p>
    <p>Walk forward.<span data-ad-slot>Excluded inline.</span> Follow the trail.</p>`),
  )
  try {
    const link = document.querySelector<HTMLAnchorElement>('#main-article a')
    if (!link) throw Error('缺少攻略链接')
    const clicked = vi.fn((event: Event) => event.preventDefault())
    link.addEventListener('click', clicked)
    await vi.waitFor(() => expect(link.parentElement?.textContent).toBe('继续向前。Camp'))
    expect(r.bodies.join('')).not.toContain('Excluded')
    expect(r.bodies.join('')).toContain('Follow the trail.')
    link.click()
    expect(clicked).toHaveBeenCalledTimes(1)
    r.command('toggle')
    expect(document.querySelector('#main-article a')).toBe(link)
    expect(link.parentElement?.textContent).toBe('Go towards Camp')
  } finally {
    r.close()
  }
})

it('默认参数被拒绝时保留首屏优先级，先补回当前三句再发后文', async () => {
  const groups: string[][] = []
  const r = reader(
    'maxroll',
    maxroll('<p>Walk ahead.</p><p>Take cover.</p><p>Wait here.</p><p>Enter the room.</p>'),
    undefined,
    (prompt) => {
      const parts = [...prompt.matchAll(/<s id="([^"]+)">([^<]+)<\/s>/g)]
      groups.push(parts.map((m) => m[2] ?? ''))
      if (groups.length === 1)
        return Response.json(
          { message: "reasoning_effort='low' is not supported" },
          { status: 400 },
        )
      return replayFrames(parts.map(([, id]) => `<t id="${id}">继续向前。</t>`))
    },
  )
  try {
    await vi.waitFor(() => expect(r.popup()).toMatchObject({ done: 4, failed: 0 }))
    const first = ['Walk ahead.', 'Take cover.', 'Wait here.']
    expect(groups).toEqual([first, first, ['Enter the room.']])
    expect(r.bodies.map((body) => JSON.parse(body).reasoning_effort)).toEqual([
      'low',
      undefined,
      undefined,
    ])
  } finally {
    r.close()
  }
})

it.each([
  { error: { message: 'Unsupported parameter: reasoning_effort' } },
  {
    object: 'error',
    message: "reasoning_effort='low' is not supported for this model.",
    param: null,
  },
])('接口拒绝默认低推理时，补发仍计用量、超限等待确认，后续批次沿用兼容参数 %#', async (error) => {
  let n = 0
  const r = reader(
    'maxroll',
    maxroll('<p>Keep walking.</p>'),
    undefined,
    (prompt) => {
      if (!n++) return Response.json(error, { status: 400 })
      const id = prompt.match(/<s id="([^"]+)">/)?.[1]
      return replayFrames([`<t id="${id}">继续向前。</t>`])
    },
    'unknown',
    { charLimit: 14 },
  )
  try {
    await vi.waitFor(() => expect(r.popup().offer).toMatchObject({ count: 1, retryCount: 1 }))
    expect(r.bodies).toHaveLength(1)
    expect(JSON.parse(r.bodies[0] ?? '{}').reasoning_effort).toBe('low')
    expect(r.popup('approve', r.popup().offer?.stamp).ok).toBe(true)
    await vi.waitFor(() => expect(r.popup()).toMatchObject({ done: 1, used: 26, failed: 0 }))
    expect(r.bodies).toHaveLength(2)
    expect(JSON.parse(r.bodies[1] ?? '{}')).not.toHaveProperty('reasoning_effort')
    document.querySelector('#main-article')?.insertAdjacentHTML('beforeend', '<p>Turn around.</p>')
    await vi.waitFor(() => expect(r.popup().offer?.count).toBe(1))
    expect(r.popup('approve', r.popup().offer?.stamp).ok).toBe(true)
    await vi.waitFor(() => expect(r.popup().done).toBe(2))
    expect(JSON.parse(r.bodies[2] ?? '{}')).not.toHaveProperty('reasoning_effort')
  } finally {
    r.close()
  }
})

it('开始、重译确认使用后台实际正文和链接语境长度，重复段落只算一次', async () => {
  const p = '<p>Use <a href="#skill">Fireball</a> for the first wave, then run away.</p>'
  const r = reader(
    'mobalytics',
    `<main><section><h2>Build Overview</h2>${p}${p}<p>Stay outside.</p></section></main>`,
    undefined,
    undefined,
    'unknown',
    { auto: false },
  )
  try {
    await vi.waitFor(() => expect(r.popup().plans?.start?.count).toBe(2))
    const plan = r.popup().plans?.start
    expect(r.bodies).toHaveLength(0)
    expect(r.popup('start', plan?.stamp).ok).toBe(true)
    await vi.waitFor(() => expect(r.popup().done).toBe(2))
    const cost = r.popup().used
    expect(r.bodies.join('')).toContain('<context for=')
    expect(plan?.chars).toBe(cost)
    expect(r.popup().plans?.force?.chars).toBe(cost)
  } finally {
    r.close()
  }
})

it('Mobalytics 保留旧两万限额，64/113 时一次确认其余 49 段，分批写回且只计实际用量', async () => {
  // 弹窗和浮球不计本地汉化的标题。前 64 段共 19,968 字符，余下的短段也需要拆成多批。
  const paragraphs = Array.from({ length: 113 }, (_, i) => {
    const name = String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26))
    const text = `Read the notes for ${name}.${' Stay out of reach.'.repeat(17)}`
    return `${text.slice(0, i < 64 ? 311 : 39)}.`
  })
  const r = reader(
    'mobalytics',
    `<main><section><h2>Build Overview</h2>${paragraphs.map((s) => `<p>${s}</p>`).join('')}</section></main>`,
    undefined,
    undefined,
    'test',
    { charLimit: 20000 },
  )
  try {
    await vi.waitFor(() =>
      expect(r.popup()).toMatchObject({ offer: expect.anything(), done: 64, total: 113 }),
    )
    const offer = r.popup().offer
    expect(offer).toMatchObject({ count: 49, chars: 49 * 40 })
    const before = r.bodies.length
    expect(r.popup('approve', offer?.stamp).ok).toBe(true)
    await vi.waitFor(() =>
      expect(r.popup()).toMatchObject({
        settled: true,
        done: 113,
        remaining: 0,
        failed: 0,
        used: 64 * 312 + 49 * 40,
      }),
    )
    expect(
      r.bodies.slice(before).map((s) => JSON.parse(s).messages[1].content.match(/<s id=/g)?.length),
    ).toEqual([18, 18, 13])
    expect(document.querySelectorAll('p')[112]?.textContent).toBe('继续向前。')
    expect(r.popup('approve', offer?.stamp).ok).toBe(false)
  } finally {
    r.close()
  }
})

it('Mobalytics 清理空容器后不重译残句，整段重挂复用缓存，原文可还原', async () => {
  const html =
    '<span data-lexical-text="true">Raise damage</span><span data-lexical-text="true"> before speed.</span>'
  const r = reader('mobalytics', `<main><section><h2>Equipment</h2><p>${html}</p></section></main>`)
  try {
    const p = document.querySelector('p')
    if (!p) throw Error('缺少段落')
    const original = p.innerHTML
    await vi.waitFor(() => expect(p.textContent?.trim()).toBe('继续向前。'))
    expect(r.bodies[0]).toContain('Raise damage before speed.')
    for (const el of p.querySelectorAll('[data-lexical-text]')) if (!el.textContent) el.remove()
    // 让阅读器实际重扫，不能仅断言第一帧的中文。
    const next = document.createElement('p')
    next.textContent = 'Go to town.'
    p.after(next)
    await vi.waitFor(() => expect(next.textContent).toBe('继续向前。'))
    expect(r.bodies).toHaveLength(2)
    expect(r.bodies[1]).not.toContain('Raise damage')
    r.command('toggle')
    expect(p.innerHTML).toBe(original)
    r.command('toggle')
    p.innerHTML = original
    await vi.waitFor(() => expect(p.textContent?.trim()).toBe('继续向前。'))
    expect(r.command('status')).toMatchObject({ failed: 0, remaining: 0, requests: 2 })
    r.command('toggle')
    expect(p.innerHTML).toBe(original)
    expect(r.bodies).toHaveLength(2)
  } finally {
    r.close()
  }
})

it('Mobalytics 切换阶段只补当前正文，切回前一阶段复用缓存', async () => {
  const r = reader(
    'mobalytics',
    `<main><section><h2>Skill Gems</h2>
    <p>Start with this skill.</p><p hidden>Choose another skill.</p></section></main>`,
  )
  try {
    const [first, second] = document.querySelectorAll('p')
    if (!first || !second) throw Error('缺少两个阶段')
    await vi.waitFor(() => expect(first.textContent).toBe('继续向前。'))
    expect(r.bodies.join('')).not.toContain('another skill')
    first.hidden = true
    second.hidden = false
    await vi.waitFor(() => expect(second.textContent).toBe('继续向前。'))
    expect(first.textContent).toBe('Start with this skill.')
    expect(r.bodies[1]).toContain('another skill')
    first.hidden = false
    second.hidden = true
    await vi.waitFor(() => expect(first.textContent).toBe('继续向前。'))
    expect(r.bodies).toHaveLength(2)
  } finally {
    r.close()
  }
})

it.each(['main', 'div'])(
  'Mobalytics %s 中只请求已展开的攻略正文，可写回并恢复原文',
  async (tag) => {
    const text = 'Walk through the wooden gate.'
    const r = reader(
      'mobalytics',
      `<p>Private account</p><${tag}>
      <section><h2>Build Overview</h2><p id="body">${text}</p>
      <section hidden><p>Private other stage.</p></section>
      <p contenteditable="true">Private text</p>
      </section><section><h2>Skill Gems</h2></section>
      <section><h2>Comments</h2><p>Private comment</p></section>
      <script>window.__PRELOADED_STATE__ = {"body":"Private variant"}</script>
    </${tag}>`,
    )
    try {
      const body = document.getElementById('body')
      await vi.waitFor(() => expect(body?.textContent).toBe('继续向前。'))
      expect(r.bodies.join('')).toContain(text)
      expect(r.bodies.join('')).not.toContain('Private')
      r.command('toggle')
      expect(body?.textContent).toBe(text)
    } finally {
      r.close()
    }
  },
)
