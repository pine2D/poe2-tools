import { expect, it } from 'vitest'
import { Pool } from '../src/background/pool'
import { Paragraph, scanPage } from '../src/extract/native'
import { originalSelection } from '../src/extract/original'
import { guideSite } from '../src/guide/sites'

it.each([
  ['maxroll', 'post-content'],
  ['poe2', 'entry-content'],
  ['vault', 'article-content'],
  ['domistae', 'guide-content'],
] as const)('%s 只送译唯一正文，外层容器、旁栏和无明确边界的页面只用本地词库', (site, content) => {
  const scan = () => scanPage(document, site, new Map())
  const sent = () =>
    scan()
      .filter((p) => !p.local)
      .map((p) => p.text)
  document.body.innerHTML = `<main id="main-content" class="container">
  <p>Outside.</p><article><p>Outside article body.</p><div class="${content}">
  <p>Current guide.</p><aside><p>Related person.</p></aside></div></article>
  <aside><div class="${content}"><p>Sidebar.</p></div></aside></main>`
  expect(sent()).toEqual(['Current guide.'])
  document.body.insertAdjacentHTML('beforeend', '<article><p>More builds.</p></article>')
  expect(sent()).toEqual(['Current guide.'])
  document.body.innerHTML = '<main id="main-content" class="container"><p>Local only.</p></main>'
  expect(sent()).toEqual([])
  expect(scan().map((p) => p.text)).toContain('Local only.')
  document.body.innerHTML = '<article><p>First.</p></article><article><p>Second.</p></article>'
  expect(sent()).toEqual([])
  document.body.innerHTML = '<div style="display:none"><article><p>Hidden.</p></article></div>'
  expect(sent()).toEqual([])
  document.body.innerHTML = '<main><article><p>First card before the guide.</p></article></main>'
  expect(sent()).toEqual([])
  document.body.innerHTML = `<main><p>Outside.</p><article class="${content}"><header><p>Person.</p></header><time>Tuesday</time><div>Other.</div><div class="rating"><p>Vote.</p></div><p>Inside.</p></article></main>`
  expect(sent()).toEqual(['Inside.'])
})

it.each([
  '<div class="index-container">BODY</div>',
  '<div class="container"><main class="main">BODY</main></div>',
])('Domistae 只取总览或章节正文 %s', (template) => {
  document.body.innerHTML = `<nav>All acts</nav>${template.replace('BODY', '<div class="step">Enter town.</div><footer>Footer</footer>')}<div class="consent">Consent</div>`
  expect(
    scanPage(document, 'domistae', new Map())
      .filter((p) => !p.local)
      .map((p) => p.text),
  ).toEqual(['Enter town.'])
})

it('网格及链接可原位替换，保留节点并拒绝过期写入', () => {
  document.body.innerHTML =
    '<main style="display:grid"><p>Use <a href="#gem">Cyclone</a> for damage.</p><section hidden>Other stage</section><div class="comments">Private text</div><textarea>secret</textarea></main>'
  const link = document.querySelector('a')
  const parts = scanPage(document, 'mobalytics', new Map())
  expect(parts.map((p) => p.text)).toEqual(['Use', 'Cyclone', 'for damage.'])
  const part = parts[1]
  if (!link || !part) throw Error('未提取到链接')
  expect(part.write('旋风斩')).toBe(true)
  expect(document.querySelector('a')).toBe(link)
  expect(link.textContent).toBe('旋风斩')
  part.restore()
  expect(link.textContent).toBe('Cyclone')
  part.node.data = 'New stage'
  expect(part.write('旧阶段')).toBe(false)
  part.restore()
  expect(link.textContent).toBe('New stage')
})
it('仅识别攻略路径', () => {
  expect(guideSite('https://maxroll.gg/poe2/category/build-guides/duelist')).toBeNull()
  expect(guideSite('https://mobalytics.gg/poe-2/builds/test')).toBe('mobalytics')
  expect(guideSite('https://mobalytics.gg/poe-2/builds/')).toBeNull()
  expect(guideSite('https://poe2.com.example.com/article')).toBeNull()
})
it('队列执行前重算阅读位置', async () => {
  const pool = new Pool(1)
  const order: number[] = []
  let priority = 4
  const job = (n: number, p: () => number) =>
    pool.submit(p, async () => {
      order.push(n)
    })
  const first = job(1, () => 0)
  const second = job(2, () => 2)
  const third = job(3, () => priority)
  priority = 1
  await Promise.all([first, second, third])
  expect(order).toEqual([1, 3, 2])
})
it('台服展示和检索使用独立词条，装备导入仍接受两服原文', async () => {
  const { realmTerms } = await import('../src/content/locale')
  const { createGameLexicon } = await import('@poe2-tools/l10n-core')
  const t = { en: 'Test', domain: 'base' as const, version: '1.0' }
  const terms = realmTerms(
    [
      { ...t, id: 'cn', zh: '测试', source: 'zh-CN' },
      { ...t, id: 'tw', zh: '測試', source: 'zh-TW', inputOnly: true },
    ],
    'zh-TW',
  )
  const lex = createGameLexicon(terms)
  expect(lex.translate('Test', 'base')).toBe('測試')
  expect(lex.search('測試', 'base')).toHaveLength(1)
  expect(lex.search('测试', 'base')).toHaveLength(0)
})

it('Mobalytics 仅允许正文节进入 AI，随机编号的评论区和未识别章节不发送', () => {
  document.body.innerHTML =
    '<main><p>Account text</p><section><header><h2>Build Overview</h2></header><p>Use this skill.</p><section><h2>Comments</h2><p>Private reply</p></section></section><section id="0a3c3ef3"><header><div><h2>Comments</h2></div></header><p>Player message</p></section><section><h2>Other builds</h2><p>Recommendation</p></section></main>'
  const parts = scanPage(document, 'mobalytics', new Map())
  expect(parts.filter((p) => !p.local).map((p) => p.text)).toEqual(['Use this skill.'])
  expect(parts.some((p) => p.text === 'Player message')).toBe(false)
})

it.each([null, 2000, 180000])(
  '某服务限流时长 %j 毫秒（null 为响应头不可见），其他服务仍按全局并发上限运行',
  async (delay) => {
    const { EngineError } = await import('../src/guide/engines/openai')
    const { vi } = await import('vitest')
    vi.useFakeTimers()
    try {
      const pool = new Pool(1)
      const a = vi.fn(async () => true)
      const b = vi.fn(async () => true)
      const hit = pool
        .submit(
          () => 0,
          async () => {
            throw new EngineError('rate', '稍后重试', delay)
          },
          'a',
        )
        .catch((e) => e.kind)
      const queued = pool.submit(() => -1, a, 'a').catch((e) => e.kind)
      const other = pool.submit(() => 1, b, 'b').catch((e) => e.kind)
      expect(b).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(b).toHaveBeenCalledOnce()
      expect(a).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync((delay ?? 1500) - 2)
      expect(a).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(await Promise.all([hit, queued, other])).toEqual([
        'rate',
        delay === 180000 ? 'rate' : true,
        true,
      ])
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  },
)

it('过长限流立即退回排队请求，限流期间不重发，到期恢复', async () => {
  const { EngineError } = await import('../src/guide/engines/openai')
  const { vi } = await import('vitest')
  vi.useFakeTimers()
  try {
    const pool = new Pool(1)
    const job = vi.fn(async () => true)
    const blocked = pool.submit(
      () => 0,
      async () => {
        throw new EngineError('rate', '稍后重试', 180000)
      },
    )
    const queued = expect(pool.submit(() => 0, job)).rejects.toMatchObject({ kind: 'rate' })
    await expect(blocked).rejects.toMatchObject({ kind: 'rate' })
    await vi.advanceTimersByTimeAsync(0)
    expect(vi.getTimerCount()).toBe(0)
    await queued
    await expect(pool.submit(() => 0, job)).rejects.toMatchObject({ kind: 'rate' })
    expect(job).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(60001)
    await expect(pool.submit(() => 0, job)).resolves.toBe(true)
  } finally {
    vi.useRealTimers()
  }
})
it('慢响应与超时都降低并发，不阻塞后续请求，恢复后才逐步增加', async () => {
  const { EngineError } = await import('../src/guide/engines/openai')
  const { vi } = await import('vitest')
  vi.useFakeTimers()
  try {
    const pool = new Pool()
    await expect(
      pool.submit(
        () => 0,
        async () => {
          throw new EngineError('timeout', '超时')
        },
      ),
    ).rejects.toThrow('超时')
    await Promise.all(
      [1, 2, 3].map(() =>
        pool.submit(
          () => 0,
          async () => {
            vi.setSystemTime(Date.now() + 23000)
            return true
          },
        ),
      ),
    )
    let count = 0
    const jobs = Array.from({ length: 4 }, () =>
      pool.submit(
        () => 0,
        async () => {
          count++
          return true
        },
      ),
    )
    expect(count).toBe(1)
    await Promise.all(jobs)
    let recovered = 0
    const fast = Array.from({ length: 6 }, () =>
      pool.submit(
        () => 0,
        async () => {
          recovered++
          return true
        },
      ),
    )
    expect(recovered).toBeGreaterThan(1)
    expect(recovered).toBeLessThan(6)
    await Promise.all(fast)
  } finally {
    vi.useRealTimers()
  }
})

it('保留行内控件，整句翻译后可重扫、还原，拒绝缺标和阶段过期', () => {
  document.body.innerHTML =
    '<main><section><h2>Skill Gems</h2><p><span>Colored supports are needed to get buffs from </span><span><img>Gem Enthusiast</span><span>.</span></p></section></main>'
  const p = document.querySelector('p')
  if (!p) throw Error('缺少段落')
  const before = p.innerHTML
  const gem = p.children[1]
  if (!gem) throw Error('缺少技能')
  const parts = scanPage(document, 'mobalytics', new Map())
  const group = parts.find((x) => !x.local)
  if (!group) throw Error('未找到正文')
  expect(group.text).toBe('Colored supports are needed to get buffs from 〚Gem Enthusiast〛.')
  expect(group.write('缺失')).toBe(false)
  expect(group.write('〚Gem Enthusiast〛〚Gem Enthusiast〛')).toBe(false)
  expect(group.write('要获得〚Gem Enthusiast〛的增益，需要特定颜色的辅助宝石。')).toBe(true)
  expect(p.textContent).toBe('要获得Gem Enthusiast的增益，需要特定颜色的辅助宝石。')
  expect(scanPage(document, 'mobalytics', new Map(parts.map((x) => [x.node, x])))).toContain(group)
  group.restore()
  expect(p.innerHTML).toBe(before)
  expect(p.children[1]).toBe(gem)
  gem.textContent = 'Other skill'
  expect(group.write('旧译〚Gem Enthusiast〛')).toBe(false)
})

it('两个普通链接可移动，恢复点击目标、原节点和后来追加的文字', () => {
  document.body.innerHTML =
    '<main><section><h2>Equipment</h2><p>Replace <a href="#a">Alpha</a> with <a href="#b">Beta</a></p></section></main>'
  const p = document.querySelector('p')
  if (!p) throw Error('缺少段落')
  const before = p.innerHTML
  const link = p.querySelector('a')
  if (!link) throw Error('缺少链接')
  let clicked = false
  link.onclick = (event) => {
    event.preventDefault()
    clicked = true
  }
  const group = scanPage(document, 'mobalytics', new Map()).find((x) => !x.local)
  if (!group) throw Error('未找到正文')
  expect(group.write('用〚Beta〛替换〚Alpha〛。')).toBe(true)
  expect(p.textContent).toBe('用Beta替换Alpha。')
  expect(p.querySelectorAll('a')[1]).toBe(link)
  expect(group.write('把〚Alpha〛替换成〚Beta〛。')).toBe(true)
  expect(p.textContent).toBe('把Alpha替换成Beta。')
  expect(p.querySelectorAll('a')[0]).toBe(link)
  link.click()
  expect(clicked).toBe(true)
  expect(group.write('用〚Beta〛替换〚Alpha〛。')).toBe(true)
  p.append(' Use a staff.')
  group.restore()
  expect(p.innerHTML).toBe(`${before} Use a staff.`)
})

it.each(['data-tooltip', 'data-lexical-text', 'role="button"'])(
  '交互节点 %s 不参与链接换序',
  (attr) => {
    document.body.innerHTML = `<main><section><h2>Equipment</h2><p>Try <a ${attr} href="#a">Alpha</a> and <a href="#b">Beta</a>.</p></section></main>`
    const p = document.querySelector('p')
    if (!p) throw Error('未找到交互段落')
    const html = p.innerHTML
    const group = scanPage(document, 'mobalytics', new Map()).find((x) => !x.local)
    if (group instanceof Paragraph) expect(group.write('先用〚Beta〛再用〚Alpha〛。')).toBe(false)
    expect(p.innerHTML).toBe(html)
  },
)

it.each(['原文顺序', '译文顺序', '只改文字'])('宿主复用链接重写指令时保留新顺序，%s', (mode) => {
  document.body.innerHTML =
    '<main><section><h2>Equipment</h2><p>Replace <a href="#a">Alpha</a> with <a href="#b">Beta</a>.</p></section></main>'
  const p = document.querySelector('p')
  const [a, b] = document.querySelectorAll('p a')
  if (!p || !a || !b) throw Error('未找到指令链接')
  const parts = scanPage(document, 'mobalytics', new Map())
  const group = parts.find((item) => item instanceof Paragraph)
  expect(group?.write('用〚Beta〛替换〚Alpha〛。')).toBe(true)
  if (mode === '只改文字') {
    const [first, , middle, , last] = p.childNodes
    if (!first || !middle || !last) throw Error('指令文字不完整')
    first.textContent = 'New '
    middle.textContent = ' instead of '
    last.textContent = '!'
  } else {
    const same = mode === '译文顺序'
    p.replaceChildren('New ', same ? b : a, ' instead of ', same ? a : b)
  }
  const next = p.innerHTML
  scanPage(document, 'mobalytics', new Map(parts.map((t) => [t.node, t])))
  expect(p.innerHTML).toBe(next)
})

it('同名不同目标的链接维持原顺序，不能挪动到另一操作', () => {
  document.body.innerHTML =
    '<main><section><h2>Equipment</h2><p>Use <a href="#a">Blue</a> with <a href="#b">Red</a>, then <a href="#c">Blue</a>.</p></section></main>'
  const group = scanPage(document, 'mobalytics', new Map()).find(
    (item) => item instanceof Paragraph,
  )
  expect(group?.fixed).toBe(true)
  expect(group?.write('先用〚Blue〛和〚Blue〛，再用〚Red〛。')).toBe(false)
})

it('两服动态按钮和属性保留原数值', async () => {
  const { labels } = await import('../src/background/labels')
  expect(labels('zh-CN')('Support Gem Capacity')).toBe('辅助宝石容量')
  expect(labels('zh-TW')('Spirit Budget')).toBe('精魂預算')
  expect(labels('zh-TW')('Character:')).toBe('角色：')
  expect(labels('zh-CN')('Collapse Priority')).toBe('收起优先级')
  expect(labels('zh-TW')('Expand Skills')).toBe('展開技能')
  expect(labels('zh-TW')('Spirit 30')).toBe('精魂 30')
  expect(labels('zh-CN')('Act 3')).toBe('第 3 章')
  expect(labels('zh-CN')('Attack, Sword, Melee')).toBe('攻击、剑、近战')
  expect(labels('zh-CN')('Level:')).toBe('等级：')
})
it('悬停内容和隐藏的账号信息不进入模型', () => {
  document.body.innerHTML =
    '<main><section><h2>Equipment</h2><p>Here <span hidden>Account Owner</span><a>Alpha</a></p></section></main><div data-popper-placement="top"><span>Level:</span><span>Attack, Sword</span></div>'
  const parts = scanPage(document, 'mobalytics', new Map())
  expect(parts.some((p) => p.local && p.text === 'Level:')).toBe(true)
  expect(parts.filter((p) => !p.local).map((p) => p.text)).toEqual(['Here'])
})

it('正文外新建的悬停卡按原文和交易链接区分装备与辅助宝石，重用节点时不串类', () => {
  document.body.innerHTML = `<main></main>
    <div data-tippy-root><p>Greatsword</p><a href="https://www.pathofexile.com/trade2/search/league">
      <button>Find on PoE2 Trade</button></a></div>
    <div data-tippy-root data-popper-placement="bottom"><p>Living Lightning</p><p>Support · Minion, Trigger</p></div>
    <div role="tooltip"><p>Greatsword</p></div>`
  const parts = scanPage(document, 'mobalytics', new Map())
  expect(parts.every((p) => p.local)).toBe(true)
  expect(parts.map((p) => p.scope)).toEqual([
    'equipment',
    'equipment',
    'support',
    'support',
    'tooltip',
  ])
  expect(parts[3]?.cardTitle).toBe('Living Lightning')
  parts[2]?.write('活体闪电')
  parts[3]?.write('辅助 · 召唤生物、触发')
  document.querySelector('a')?.remove()
  const next = scanPage(document, 'mobalytics', new Map(parts.map((p) => [p.node, p])))
  expect(next.map((p) => p.scope)).toEqual(['tooltip', 'support', 'support', 'tooltip'])
  expect(next[2]?.cardTitle).toBe('Living Lightning')
})

it('只按卡片自身区分技能、天赋标题和说明，复用节点时重新判别', () => {
  document.body.innerHTML = `<main></main><div data-tippy-root><div>
    <div><img src="/game/Art/2DArt/SkillIcons/SomeSkill.webp"><div><p>Conduit</p><p>Buff, Persistent</p></div></div>
    <div><div><div><span>Conduit</span></div></div></div>
  </div></div><div role="tooltip"><p>Conduit</p></div>`
  const first = scanPage(document, 'mobalytics', new Map())
  expect(first.map((p) => p.scope)).toEqual(['gem-title', 'tooltip', 'tooltip', 'tooltip'])
  expect(first[2]?.cardTitle).toBe('Conduit')
  expect(first.every((p) => p.local)).toBe(true)
  const known = new Map(first.map((p) => [p.node, p]))
  first[0]?.write('導雷')
  const header = document.querySelector('[data-tippy-root] > div > div')
  header?.querySelector('img')?.replaceWith(document.createElement('svg'))
  header?.querySelector('p:last-child')?.remove()
  header?.append(document.createElement('svg'))
  const next = scanPage(document, 'mobalytics', known)
  expect(next.map((p) => p.scope)).toEqual(['passive-title', 'tooltip', 'tooltip'])
  expect(next[0]?.text).toBe('Conduit')
  header?.querySelector('svg')?.remove()
  expect(scanPage(document, 'mobalytics', known)[0]?.scope).toBe('tooltip')
})

it('辅助卡标题过长无法附带上下文时，后续说明仍是普通详情', () => {
  document.body.innerHTML = `<main></main><div data-tippy-root><p>${'A'.repeat(121)}</p><p>Support</p><p>Sacrifice</p></div>`
  const parts = scanPage(document, 'mobalytics', new Map())
  expect(parts.map((p) => p.scope)).toEqual(['support', 'tooltip', 'tooltip'])
})

it('遗物也能带交易链接，不能套普通装备消歧。悬停层尚未显示时不取文', () => {
  document.body.innerHTML = `<main></main><div data-tippy-root style="opacity:0">
    <p>Golden Relic</p><a href="https://www.pathofexile.com/trade2/search/league">Find on PoE2 Trade</a>
  </div>`
  const scan = () => scanPage(document, 'mobalytics', new Map())
  expect(scan()).toHaveLength(0)
  document.querySelector('[data-tippy-root]')?.removeAttribute('style')
  expect(scan().map((p) => p.scope)).toEqual(['tooltip', 'tooltip'])
})

it('整段处理不收录本地专用的账号标签，重绘隐藏文字时退回原文', () => {
  document.body.innerHTML =
    '<main><section><h2>Equipment</h2><p><span class="account">Private account</span>Use <a>Alpha</a></p></section></main>'
  const initial = scanPage(document, 'mobalytics', new Map())
  expect(initial.filter((p) => !p.local).map((p) => p.text)).toEqual(['Use'])
  const p = document.querySelector('p')
  if (!p) throw Error('缺少段落')
  p.innerHTML = '<span>Use </span><a>Alpha</a>'
  const parts = scanPage(document, 'mobalytics', new Map())
  const group = parts.find((x) => !x.local)
  if (!group) throw Error('缺少段落')
  group.write('使用〚Alpha〛。')
  p.firstElementChild?.setAttribute('hidden', '')
  const next = scanPage(document, 'mobalytics', new Map(parts.map((x) => [x.node, x])))
  expect(next.some((x) => !x.local)).toBe(false)
  expect(p.textContent).toBe('Use Alpha')
})

it('Mobalytics 独立说明后的纯网址留在原位，重扫复用正文，切回原文保留格式', () => {
  document.body.innerHTML =
    '<main><section><h2>Build Overview</h2><p><strong data-lexical-text>Read more here: </strong><a href="https://example.org/guide"><span>example.org/guide</span></a></p></section></main>'
  const host = document.querySelector('p')
  const link = document.querySelector('a')
  if (!host || !link) throw Error('缺少测试链接')
  const before = host.innerHTML
  const parts = scanPage(document, 'mobalytics', new Map())
  const body = parts.filter((p) => !p.local)
  expect(body.map((p) => p.text)).toEqual(['Read more here:'])
  expect(parts.some((p) => p.local && p.text === 'example.org/guide')).toBe(true)
  expect(body[0]?.write('查看详情')).toBe(true)
  const next = scanPage(document, 'mobalytics', new Map(parts.map((p) => [p.node, p])))
  expect(next.find((p) => !p.local)).toBe(body[0])
  expect(host.querySelector('strong')?.textContent).toBe('查看详情 ')
  expect(host.querySelector('a')).toBe(link)
  body[0]?.restore()
  expect(host.innerHTML).toBe(before)
})

it('句中网址、末尾技能名和多处样式仍保留完整行内标记', () => {
  document.body.innerHTML = `<main><section><h2>Build Overview</h2>
    <p>Read <a>example.org/guide</a> before playing.</p>
    <p>Start with <a>Cyclone</a></p>
    <p><strong>Check </strong>the guide at <a>example.org/guide</a></p>
  </section></main>`
  const parts = scanPage(document, 'mobalytics', new Map())
  expect(parts.filter((p) => !p.local).map((p) => p.text)).toEqual([
    'Read 〚example.org/guide〛 before playing.',
    'Start with 〚Cyclone〛',
    '〚+0〛Check 〚-0〛the guide at 〚example.org/guide〛',
  ])
})

it('无链接的多段文字也按整句处理，避免丢失句末标点', () => {
  document.body.innerHTML =
    '<main><section><h2>Equipment</h2><p><span>Raise </span><span>your defences</span><span>.</span></p></section></main>'
  const p = document.querySelector('p')
  if (!p) throw Error('缺少段落')
  const before = p.innerHTML
  const parts = scanPage(document, 'mobalytics', new Map()).filter((x) => !x.local)
  expect(parts.map((x) => x.text)).toEqual(['Raise your defences.'])
  expect(parts[0]?.write('提高防御。')).toBe(true)
  expect(p.textContent).toBe('提高防御。')
  parts[0]?.restore()
  expect(p.innerHTML).toBe(before)
})

it('嵌套实体隐藏后禁止回写，选中局部中文返回整段英文', async () => {
  document.body.innerHTML =
    '<main><section><h2>Equipment</h2><p>Use <a><span>Alpha</span></a> here.</p></section></main>'
  const parts = scanPage(document, 'mobalytics', new Map())
  const group = parts.find((p) => !p.local)
  const span = document.querySelector('a span')
  if (!group || !(span instanceof HTMLElement)) throw Error('缺少嵌套实体')
  const close = originalSelection(new Map(parts.map((p) => [p.node, p])))
  try {
    expect(group.write('在这里使用〚Alpha〛。')).toBe(true)
    const r = document.createRange()
    r.selectNodeContents(group.node)
    expect((globalThis as { __guideEnglish?: (r: Range) => string }).__guideEnglish?.(r)).toBe(
      'Use Alpha here.',
    )
    span.style.display = 'none'
    expect(group.write('使用〚Alpha〛')).toBe(false)
  } finally {
    close()
  }
})

it('带强调的正文整句翻译，允许强调位置前移并还原格式', () => {
  document.body.innerHTML =
    '<main><section><h2>Equipment</h2><p><span>Colored supports are needed </span><strong>to get buffs</strong><span> from Gem Enthusiast.</span></p></section></main>'
  const p = document.querySelector('p')
  if (!p) throw Error('缺少段落')
  const before = p.innerHTML
  const parts = scanPage(document, 'mobalytics', new Map()).filter((p) => !p.local)
  expect(parts.map((p) => p.text)).toEqual([
    'Colored supports are needed 〚+0〛to get buffs〚-0〛 from Gem Enthusiast.',
  ])
  expect(parts[0]?.write('要从宝石爱好者〚+0〛获得增益〚-0〛，需要特定颜色的辅助宝石。')).toBe(true)
  expect(p.querySelector('strong')?.textContent).toBe('获得增益')
  expect(parts[0]?.english).toBe('Colored supports are needed to get buffs from Gem Enthusiast.')
  parts[0]?.restore()
  expect(p.innerHTML).toBe(before)
})

it('Lexical 保持装饰器原位，禁止移动内部链接，并保留末尾换行', () => {
  document.body.innerHTML =
    '<main><section><h2>Equipment</h2><p><span>Basic </span><span data-lexical-decorator="true"><a href="#a">Cyclone</a></span><span> if you have </span><span data-lexical-decorator="true"><a href="#b">Greentusk</a></span><br></p></section></main>'
  const p = document.querySelector('p')
  if (!p) throw Error('缺少段落')
  const before = p.innerHTML
  const original = Array.from(p.children)
  const parts = scanPage(document, 'mobalytics', new Map())
  const group = parts.find((x) => !x.local)
  expect(group?.write('如果有〚Greentusk〛，使用〚Cyclone〛。')).toBe(false)
  expect(p.innerHTML).toBe(before)
  expect(group?.write('使用〚Cyclone〛的前提是拥有〚Greentusk〛。')).toBe(true)
  expect(p.textContent).toBe('使用Cyclone的前提是拥有Greentusk。')
  expect(p.querySelector('a')?.getAttribute('href')).toBe('#a')
  expect(original.every((n, i) => p.children[i] === n)).toBe(true)
  expect(p.lastChild?.nodeName).toBe('BR')
  expect(group?.valid()).toBe(true)
  group?.restore()
  expect(p.innerHTML).toBe(before)
})

it('技能与装备悬停的等级需求保留区间和小数', async () => {
  const { labels } = await import('../src/background/labels')
  expect(labels('zh-CN')('Level (22-90), (24-86) Str, (24-86) Dex')).toBe(
    '等级 (22-90)、力量 (24-86)、敏捷 (24-86)',
  )
  expect(labels('zh-TW')('Level 78, 102 Str, 73 Dex')).toBe('等級 78、力量 102、敏捷 73')
  expect(labels('zh-CN')('(15.5-49.3) mana')).toBe('(15.5-49.3) 魔力')
  expect(labels('zh-CN')('Level 78, unknown')).toBeUndefined()
})

it('回查只认本段完整术语，选中部分文字仍返回原文', () => {
  document.body.innerHTML =
    '<main><section><h2>Equipment</h2><p>Use Cyclone to move.</p></section></main>'
  const parts = scanPage(document, 'mobalytics', new Map())
  const group = parts.find((p) => !p.local)
  if (!group) throw Error('未提取正文')
  group.terms = [['旋风斩', 'Cyclone']]
  const cleanup = originalSelection(new Map(parts.map((p) => [p.node, p])))
  try {
    expect(group.write('使用旋风斩移动。')).toBe(true)
    const r = document.createRange()
    r.setStart(group.node, 2)
    r.setEnd(group.node, 5)
    const read = (globalThis as { __guideEnglish?: (r: Range) => string }).__guideEnglish
    expect(read?.(r)).toBe('Cyclone')
    r.setEnd(group.node, 4)
    expect(read?.(r)).toBe('Use Cyclone to move.')
  } finally {
    cleanup()
  }
})

it('仅技能宝石章节的列表标签按宝石消歧，正文和其他章节保持原判定', () => {
  document.body.innerHTML =
    '<main><section><h2>Skill Gems</h2><div>Momentum</div><p>Momentum</p></section><section><h2>Passive Tree</h2><div>Momentum</div></section></main>'
  const parts = scanPage(document, 'mobalytics', new Map())
  expect(parts.filter((p) => p.text === 'Momentum').map((p) => p.gem)).toEqual([true, false, false])
})

it('原站把链接重设为原词时复用已译段落，不拆掉周围中文', () => {
  document.body.innerHTML =
    '<main><section><h2>Build Overview</h2><p><span>Use </span><a><span>Cyclone</span></a><span> here.</span></p></section></main>'
  const parts = scanPage(document, 'mobalytics', new Map())
  const group = parts.find((p) => !p.local)
  const link = parts.find((p) => p.text === 'Cyclone')
  if (!group || !link) throw Error('未提取链接')
  expect(group.write('这里使用〚Cyclone〛。')).toBe(true)
  link.write('旋风斩')
  link.node.data = 'Cyclone'
  const next = scanPage(document, 'mobalytics', new Map(parts.map((p) => [p.node, p])))
  expect(next.includes(group)).toBe(true)
  expect(next.includes(link)).toBe(true)
  expect(document.querySelector('p')?.textContent).toBe('这里使用Cyclone。')
  link.write('旋风斩')
  expect(document.querySelector('p')?.textContent).toBe('这里使用旋风斩。')
  link.node.data = 'Different Skill'
  const changed = scanPage(document, 'mobalytics', new Map(next.map((p) => [p.node, p])))
  expect(changed.includes(group)).toBe(false)
  expect(link.write('旋风斩')).toBe(false)
})

it('同名任务奖励只在对应章节命中，切换章节时重新判定', () => {
  document.body.innerHTML =
    '<main><section><h2>Quest Rewards</h2><span>Medallion</span></section><section><h2>Passive Tree</h2><span>Defensive Styles</span></section><div>Medallion</div></main>'
  const parts = scanPage(document, 'mobalytics', new Map())
  expect(parts.map((p) => p.scope)).toEqual(['quest', 'quest', 'passive', 'passive', ''])
  const heading = document.querySelector('h2')
  if (!heading) throw Error('未找到标题')
  heading.textContent = 'Equipment'
  expect(scanPage(document, 'mobalytics', new Map(parts.map((p) => [p.node, p])))[1]?.scope).toBe(
    '',
  )
})

it('首行换行和加粗空格不切断 Lexical 正文，完整恢复原始节点', () => {
  document.body.innerHTML =
    '<main><section><h2>Build Overview</h2><p><br><span data-lexical-decorator><a>Cyclone</a></span><strong> </strong><span>needs setup. Use </span><span data-lexical-decorator><a>Charged Slash</a></span><span> until then.</span></p></section></main>'
  const p = document.querySelector('p')
  if (!p) throw Error()
  const before = p.innerHTML
  const parts = scanPage(document, 'mobalytics', new Map())
  const prose = parts.filter((x) => !x.local)
  expect(prose.map((x) => x.text)).toEqual([
    '〚Cyclone〛 needs setup. Use 〚Charged Slash〛 until then.',
  ])
  const block = prose[0]
  expect(block?.write('〚Cyclone〛需要准备，暂时用〚Charged Slash〛。')).toBe(true)
  expect(p.querySelector('strong')?.textContent?.trim()).toBe('')
  expect(p.textContent).toBe('Cyclone需要准备，暂时用Charged Slash。')
  expect(scanPage(document, 'mobalytics', new Map(parts.map((x) => [x.node, x])))).toContain(block)
  block?.restore()
  expect(p.innerHTML).toBe(before)
})
it('保留段落中间的硬换行', () => {
  document.body.innerHTML =
    '<main><section><h2>Build Overview</h2><p>First line.<br>Second line.</p></section></main>'
  expect(
    scanPage(document, 'mobalytics', new Map())
      .filter((p) => !p.local)
      .map((p) => p.text),
  ).toEqual(['First line.', 'Second line.'])
})

it('Lexical 接管链接后用原链接显示译名，不再和编辑器反复改写文本', () => {
  document.body.innerHTML =
    '<main><section><h2>Build Overview</h2><p>Use <a href="#gem"><span data-lexical-text="true">Cyclone</span></a> here.</p></section></main>'
  const parts = scanPage(document, 'mobalytics', new Map())
  const link = parts.find((p) => p.text === 'Cyclone')
  const a = document.querySelector('a')
  if (!link || !a) throw Error()
  const known = new Map(parts.map((p) => [p.node, p]))
  link.write('旋风斩')
  link.node.data = 'Cyclone'
  expect(scanPage(document, 'mobalytics', known)).toContain(link)
  expect(link.write('旋风斩')).toBe(true)
  expect(a.textContent).toBe('Cyclone')
  expect(a.getAttribute('data-poe2-link-label')).toBe('旋风斩')
  expect(scanPage(document, 'mobalytics', known)).toContain(link)
  link.restore()
  expect(a.hasAttribute('data-poe2-link-label')).toBe(false)
  expect(a.getAttribute('href')).toBe('#gem')
  expect(link.write('旋风斩')).toBe(true)
  link.node.data = 'New Skill'
  expect(link.valid()).toBe(false)
  link.restore()
  expect(a.textContent).toBe('New Skill')
  expect(a.hasAttribute('data-poe2-link-label')).toBe(false)
})

// 旋风斩实页截短的九行。只保留文字容器分布和强调位置，文案为合成。
it.each([
  ['名称后说明', ['River Guard', ' can help you here.']],
  ['阶段提示', [' ❗', 'Choose another stage.']],
  ['防御提醒', ['❗', 'Raise armour first.']],
  ['后半句', ['Pick a sword ', 'with high damage.']],
  ['武器', [' ', 'Power ', '>', ' ', 'Damage ', ' ', '>', ' ', 'Speed ']],
  ['戒指', ['Power ', '>', ' Life ', '>', ' Recovery ', '*', ' Defence']],
  ['手套', ['Power ', '*', ' Damage ', '>', ' Speed ', '>', ' Life ', '>', ' Defence']],
  ['鞋子', ['Speed ', '>', ' Life ', '>', ' Defence']],
  ['项链', ['Power ', '>', ' Attributes ', '>', ' Life ', '>', ' Defence']],
] as const)('Lexical %s 清理空容器后保留整段，重写与还原不换节点', (_, pieces) => {
  const html = pieces
    .map((s) =>
      s === '*'
        ? '<strong data-lexical-text="true">&gt;</strong>'
        : `<span data-lexical-text="true">${s}</span>`,
    )
    .join('')
  document.body.innerHTML = `<main><section><h2>Equipment</h2><p>${html}</p></section></main>`
  const p = document.querySelector('p')
  if (!p) throw Error('缺少段落')
  const original = p.innerHTML
  const nodes = [...p.childNodes]
  const parts = scanPage(document, 'mobalytics', new Map())
  const known = new Map(parts.map((part) => [part.node, part]))
  const paragraph = parts.find((part) => !part.local)
  if (!paragraph) throw Error('未提取正文')
  for (const prefix of ['优先伤害', '提高防御']) {
    const mark = pieces.some((s) => s === '*') ? '〚+0〛>〚-0〛' : ''
    expect(paragraph.write(`${prefix}${mark}保留结尾`)).toBe(true)
    for (const el of p.querySelectorAll('[data-lexical-text]')) if (!el.textContent) el.remove()
    const again = scanPage(document, 'mobalytics', known)
    expect(again.find((part) => !part.local) === paragraph).toBe(true)
    expect(p.textContent?.replaceAll(' ', '')).toBe(`${prefix}${mark ? '>' : ''}保留结尾`)
  }
  paragraph.restore()
  expect(p.innerHTML).toBe(original)
  for (const [i, node] of nodes.entries()) expect(p.childNodes[i]).toBe(node)
})

it('有文字节点拒绝写入时撤回同段其他写入，保留原文', () => {
  document.body.innerHTML =
    '<main><section><h2>Equipment</h2><p><span data-lexical-text>First</span><span data-lexical-text> part.</span></p></section></main>'
  const p = document.querySelector('p')
  const last = p?.lastElementChild?.firstChild
  if (!p || !last) throw Error('缺少文字节点')
  const original = p.innerHTML
  const block = scanPage(document, 'mobalytics', new Map()).find((part) => !part.local)
  // 模拟宿主保留自己的文字，不能把中英混排的半成品记为成功。
  Object.defineProperty(last, 'data', { get: () => ' part.', set: () => {} })
  expect(block?.write('第一段。')).toBe(false)
  expect(p.innerHTML).toBe(original)
  expect(block?.valid()).toBe(true)
})

it('译文以装备名开头时，Lexical 清理空节点不能丢掉原文开头或触发重复送译', () => {
  document.body.innerHTML =
    '<main><section><h2>Skill Gems</h2><h4><span>Is</span><span> </span><span data-lexical-decorator><a>Shield</a></span><span> </span><span>necessary?</span><br><span>Not always.</span></h4></section></main>'
  const host = document.querySelector('h4')
  if (!host) throw Error()
  const before = host.innerHTML
  const parts = scanPage(document, 'mobalytics', new Map())
  const known = new Map(parts.map((p) => [p.node, p]))
  const paragraph = parts.find((p) => !p.local)
  expect(paragraph?.write('〚Shield〛是必需的吗？〚line break〛不一定。')).toBe(true)
  // 原站编辑器在同一轮绘制后移除已写空的文字容器。
  for (const span of host.querySelectorAll(':scope > span')) if (!span.textContent) span.remove()
  expect(scanPage(document, 'mobalytics', known).filter((p) => !p.local)).toEqual([paragraph])
  paragraph?.restore()
  expect(host.innerHTML).toBe(before)
})

it('技能问答标题整句保留换行和宝石位置，切回原文恢复所有节点', () => {
  document.body.innerHTML =
    '<main><section><h2>Skill Gems</h2><h4><span>Is </span><span data-lexical-decorator><a>Cyclone</a></span><span> necessary?</span><br><span>Try </span><span data-lexical-decorator><a>Slash</a></span><span>.</span></h4></section></main>'
  const h = document.querySelector('h4')
  if (!h) throw Error()
  const before = h.innerHTML
  const parts = scanPage(document, 'mobalytics', new Map())
  const block = parts.find((p) => !p.local)
  expect(block?.text).toBe('Is 〚Cyclone〛 necessary?〚line break〛Try 〚Slash〛.')
  expect(block?.write('必须用〚Cyclone〛吗？〚line break〛试试〚Slash〛。')).toBe(true)
  expect(h.querySelector('br')?.nextSibling?.textContent).toBe('试试')
  expect(scanPage(document, 'mobalytics', new Map(parts.map((p) => [p.node, p])))).toContain(block)
  block?.restore()
  expect(h.innerHTML).toBe(before)
})

it('升华误拼只在标题明确指向武器大师的决斗者构筑中消歧', () => {
  document.body.innerHTML =
    '<main><h1>Master At Arms Duelist Build</h1><section><h2>Build Overview</h2><p><span>Master of Arms</span></p></section></main>'
  const scan = () =>
    scanPage(document, 'mobalytics', new Map()).find((p) => p.text === 'Master of Arms')
  expect(scan()?.scope).toBe('ascendancy')
  document.querySelector('h1')?.remove()
  expect(scan()?.scope).toBe('')
})
