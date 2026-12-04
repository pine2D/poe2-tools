import { readFileSync } from 'node:fs'
import { createMatcher, type GuideDocument, prepareBlock } from '@poe2-tools/guide-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createReadingView, type ReadingHandlers } from '../src/guide/view-reading'

const handlers = (): ReadingHandlers => ({
  onStage: vi.fn(),
  onRetryBlock: vi.fn(),
  onStop: vi.fn(),
  onReload: vi.fn(),
  onSettings: vi.fn(),
  onScope: vi.fn(),
  onSelection: vi.fn(),
  onBegin: vi.fn(),
  onMode: vi.fn(),
  onLocate: vi.fn(),
  onRestore: vi.fn(),
  onIntroSeen: vi.fn(),
})
const matcher = createMatcher({
  schemaVersion: 1,
  locale: 'zh-CN',
  hash: 'h',
  entries: [{ id: 'gem:C', en: 'Contagion', zh: '瘟疫', kind: 'gem', tier: 'gray' }],
  abbreviations: [{ en: 'ES', note: 'Energy Shield，能量护盾' }],
})
const doc: GuideDocument = {
  version: 1,
  game: 'poe2',
  targetLocale: 'zh-CN',
  source: {
    url: 'https://mobalytics.gg/poe-2/builds/x',
    title: 'Build X',
    siteId: 'mobalytics',
    extractedAt: '2026-10-07T00:00:00Z',
    scope: 'full',
  },
  stages: [
    { id: 's1', name: 'Leveling', current: true },
    { id: 's2', name: 'Endgame', current: false },
  ],
  blocks: [
    { id: 'b0', kind: 'paragraph', text: 'Use Contagion with ES.', stageId: 's1' },
    { id: 'b1', kind: 'paragraph', text: '<img src=x onerror=alert(1)>', stageId: 's2' },
  ],
}
const prepared = doc.blocks.map((b) => prepareBlock(b, matcher))
const mount = (h = handlers()) => {
  const v = createReadingView(document, h, '0.5.0')
  document.body.append(v.root)
  v.showDocument(doc, prepared, 's1')
  return { v, h }
}
afterEach(() => {
  document.body.textContent = ''
})

describe('createReadingView', () => {
  it('准备与生成分别表达，同为忙碌的阶段变化不移动外部焦点', () => {
    const { v } = mount()
    v.setReady(true)
    v.setBusy(true, 'preparing')
    expect(document.querySelector('.guide-begin')?.textContent).toBe('正在准备…')
    const outside = document.createElement('button')
    document.body.append(outside)
    outside.focus()
    v.setBusy(true, 'translating')
    expect(document.querySelector('.guide-begin')?.textContent).toBe('正在生成…')
    expect(document.activeElement).toBe(outside)
  })
  it('摘要按全部已完成段计待核对，不按问题条数或当前挂载段计数', () => {
    const { v } = mount()
    v.showDocument(doc, prepared, null)
    v.setProgress({ selected: 2, completed: 2, preserved: 0, failed: 0, characters: 80 })
    v.setTranslation('b0', '瘟疫', 'engine', [
      { kind: 'number-mismatch', detail: '数字一' },
      { kind: 'number-mismatch', detail: '数字二' },
    ])
    v.setTranslation('b1', '另一段', 'cache', [{ kind: 'number-mismatch', detail: '数字三' }])
    expect(document.querySelector('.guide-progress')?.textContent).toContain('待核对 2 段')
    v.setBlockState('b1', 'pending')
    expect(document.querySelector('.guide-progress')?.textContent).toContain('待核对 1 段')
    v.setTranslation('b0', '瘟疫', 'engine', [])
    expect(document.querySelector('.guide-progress')?.textContent).not.toContain('待核对')
  })
  it('清空与重建文档都清掉旧发送摘要、进度和提示', () => {
    const { v } = mount()
    const seed = () => {
      v.setReady(true)
      v.setProgress({ selected: 2, completed: 1, preserved: 0, failed: 0, characters: 80 })
      v.setSendSummary?.({ blocks: 1, chars: 80, host: 'api.example.com', preserved: 0 })
    }
    const cleared = () => {
      expect(document.querySelector('.guide-progress')?.textContent).toBe('')
      expect(document.querySelector('.guide-progress')?.getAttribute('title')).toBe('')
      expect(document.querySelector<HTMLProgressElement>('.guide-meter')?.value).toBe(0)
      expect(document.querySelector('.guide-send-summary')?.textContent).toBe('')
    }
    seed()
    v.clearDocument()
    cleared()
    v.setTranslation('b0', '旧更新', 'engine', [{ kind: 'number-mismatch', detail: '旧提示' }])
    cleared()
    v.showDocument(doc, prepared, 's1')
    seed()
    v.showDocument(doc, prepared, 's2')
    cleared()
  })
  it('主操作采用绯红暖金与 Zone B 2px 微角，译文保持可读字号与无衬线', () => {
    const style = document.createElement('style')
    style.textContent = [
      'packages/ui-theme/src/tokens.css',
      'packages/ui-theme/src/components/btn.css',
      'apps/poe2-extension/src/guide/guide.css',
    ]
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n')
    document.head.append(style)
    try {
      const { v } = mount()
      v.setReady(true)
      v.setTranslation('b0', '保留任意攻略正文', 'engine', [])
      const button = document.querySelector<HTMLElement>('.guide-begin')
      const dst = document.querySelector<HTMLElement>('.dst')
      if (!button || !dst) throw Error('missing reading controls')
      expect(getComputedStyle(button).backgroundColor).toBe('#aa2e25')
      expect(Number.parseFloat(getComputedStyle(button).borderRadius)).toBe(2)
      expect(getComputedStyle(dst).fontSize).toBe('17px')
      expect(getComputedStyle(dst).lineHeight).toBe('1.85')
      expect(getComputedStyle(dst).fontFamily).toContain('system-ui')
    } finally {
      style.remove()
    }
  })
  it('确认限额期间显示等待确认，确认后仍准备，实际生成才切换状态', async () => {
    const { v } = mount()
    v.setReady(true)
    v.setBusy(true)
    const response = v.ask('超过限额', '继续翻译')
    expect(document.querySelector('.guide-begin')?.textContent).toBe('等待确认…')
    document.querySelector<HTMLButtonElement>('.ask-ok')?.click()
    await expect(response).resolves.toBe(true)
    expect(document.querySelector('.guide-begin')?.textContent).toBe('正在准备…')
    v.setBusy(true, 'translating')
    expect(document.querySelector('.guide-begin')?.textContent).toBe('正在生成…')
  })
  it.each(['waiting', 'complete'])('主按钮 %s 禁用状态悬停时仍保留可读实色背景', (state) => {
    const style = document.createElement('style')
    // happy-dom 无鼠标伪类，把 :hover 等价替换为同 specificity 的测试类，验证真实级联。
    style.textContent = [
      'packages/ui-theme/src/tokens.css',
      'packages/ui-theme/src/components/btn.css',
      'apps/poe2-extension/src/guide/guide.css',
    ]
      .map((file) => readFileSync(file, 'utf8').replaceAll(':hover', '.test-hover'))
      .join('\n')
    document.head.append(style)
    try {
      const { v } = mount()
      v.setReady(true)
      if (state === 'waiting') {
        v.setBusy(true)
        void v.ask('超过限额', '继续翻译')
      } else {
        v.setProgress({ selected: 1, completed: 1, preserved: 0, failed: 0, characters: 100 })
      }
      const button = document.querySelector<HTMLButtonElement>('.guide-begin')
      if (!button) throw Error('missing begin button')
      expect(button.disabled).toBe(true)
      const normal = getComputedStyle(button).backgroundColor
      expect(normal).not.toBe('rgba(0, 0, 0, 0)')
      button.classList.add('test-hover')
      expect(getComputedStyle(button).backgroundColor).toBe(normal)
      expect(getComputedStyle(button).color).not.toBe(normal)
      document.querySelector<HTMLButtonElement>('.ask-cancel')?.click()
    } finally {
      style.remove()
    }
  })
  it('仅侧栏收起常态工具，失败原因和重试仍常驻，恢复后归回工具区', () => {
    const { v } = mount()
    document.querySelector<HTMLButtonElement>('[data-mode=sidebar]')?.click()
    v.setTranslation('b0', '正文译文', 'engine', [])
    const tools = document.querySelector<HTMLElement>('[data-id=b0] .block-tools')
    expect(tools?.hidden).toBe(true)
    expect(tools?.querySelector('.block-status')?.textContent).toBe('机器译文')
    v.setBlockState('b0', 'failed', '网络断开，请重试')
    expect(document.querySelector('.block-notices .block-status')?.textContent).toContain(
      '网络断开',
    )
    expect(document.querySelector('.block-notices .retry-block')).not.toBeNull()
    v.setTranslation('b0', '恢复译文', 'engine', [])
    expect(tools?.querySelector('.retry-block')).not.toBeNull()
    expect(tools?.hidden).toBe(true)
  })
  it('失败重试进入等待时，焦点回到可见工具按钮，不藏进折叠内容', () => {
    const { v } = mount()
    document.querySelector<HTMLButtonElement>('[data-mode=sidebar]')?.click()
    v.setBlockState('b0', 'failed', '请求失败')
    document.querySelector<HTMLButtonElement>('.retry-block')?.focus()
    v.setBlockState('b0', 'pending')
    expect(document.activeElement).toBe(document.querySelector('.block-tools-toggle'))
    v.setTranslation('b0', '完成译文', 'engine', [])
    expect(document.activeElement).toBe(document.querySelector('.block-tools-toggle'))
  })
  it('目录保留标题层级和父级语境，译文同步中文标签且可核对英文', () => {
    const { v, h } = mount()
    const blocks: GuideDocument['blocks'] = [
      { id: 'a', kind: 'heading', text: 'Act one', context: { headingLevel: 1 } },
      { id: 'a1', kind: 'heading', text: 'Route notes', context: { headingLevel: 2 } },
      { id: 'b', kind: 'heading', text: 'Act two', context: { headingLevel: 1 } },
      { id: 'b1', kind: 'heading', text: 'Route notes', context: { headingLevel: 2 } },
    ]
    v.showDocument(
      { ...doc, blocks, stages: [] },
      blocks.map((b) => prepareBlock(b, matcher)),
      null,
    )
    v.setTranslation('a', '第一章', 'engine', [])
    v.setTranslation('a1', '路线要点', 'engine', [])
    const first = document.querySelector<HTMLButtonElement>('.guide-directory-link[data-target=a1]')
    expect(first?.dataset.level).toBe('2')
    expect(first?.textContent).toContain('第一章')
    expect(first?.querySelector('.directory-title')?.textContent).toBe('路线要点')
    expect(first?.title).toContain('Route notes')
    expect(document.querySelector('.guide-directory-link[data-target=b1]')?.textContent).toContain(
      'Act two',
    )
    v.setBlockState('a1', 'failed')
    expect(first?.querySelector('.directory-title')?.textContent).toBe('Route notes')
    first?.click()
    expect(h.onBegin).not.toHaveBeenCalled()
  })
  it('关闭首次说明后将键盘焦点交给可用的阅读操作', () => {
    const { v, h } = mount()
    v.showIntro(true)
    const dismiss = document.querySelector<HTMLButtonElement>('.guide-intro button')
    if (!dismiss) throw Error('missing intro action')
    dismiss.focus()
    dismiss.click()
    expect(h.onIntroSeen).toHaveBeenCalledOnce()
    expect(document.activeElement?.getAttribute('aria-label')).toBe('设置翻译服务')
  })

  it('待译状态的复制和重试按钮在实际样式下不可见', () => {
    const style = document.createElement('style')
    style.textContent = readFileSync('apps/poe2-extension/src/guide/guide.css', 'utf8')
    document.head.append(style)
    try {
      mount()
      for (const selector of ['.copy-block', '.retry-block']) {
        const button = document.querySelector<HTMLElement>(selector)
        if (!button) throw Error('missing action')
        expect(button.hidden).toBe(true)
        expect(getComputedStyle(button).display).toBe('none')
      }
    } finally {
      style.remove()
    }
  })

  it('标题、阶段条与当前阶段的段落', () => {
    mount()
    expect(document.querySelector('.guide-title')?.textContent).toBe('Build X')
    const tabs = [...document.querySelectorAll<HTMLButtonElement>('.stage')]
    expect(tabs.map((t) => [t.textContent, t.getAttribute('aria-pressed')])).toEqual([
      ['Leveling', 'true'],
      ['Endgame', 'false'],
    ])
    const visible = [...document.querySelectorAll<HTMLElement>('.block')]
      .filter((b) => !b.hidden)
      .map((b) => b.dataset.id)
    expect(visible).toEqual(['b0'])
  })
  it('术语与简称标注带说明，原文按纯文本显示', () => {
    const { v } = mount()
    const term = document.querySelector('.term')
    expect(term?.textContent).toBe('Contagion')
    expect(term?.getAttribute('title')).toContain('瘟疫')
    expect(term?.getAttribute('tabindex')).toBe('0')
    expect(document.querySelector('abbr')?.getAttribute('title')).toBe('Energy Shield，能量护盾')
    expect(document.querySelector('img')).toBeNull()
    const mode = document.querySelector<HTMLButtonElement>('.reading-mode [data-mode=sidebar]')
    if (!mode) throw Error('missing mode')
    mode.click()
    v.showStage('s2')
    expect(document.querySelector('[data-id="b1"] .src')?.textContent).toBe(
      '<img src=x onerror=alert(1)>',
    )
  })
  it('切换阶段调用处理函数，showStage 切换可见段落', () => {
    const { v, h } = mount()
    document.querySelectorAll<HTMLButtonElement>('.stage')[1]?.click()
    expect(h.onStage).toHaveBeenCalledWith('s2')
    v.showStage('s2')
    const visible = [...document.querySelectorAll<HTMLElement>('.block')]
      .filter((b) => !b.hidden)
      .map((b) => b.dataset.id)
    expect(visible).toEqual(['b1'])
  })
  it('写入译文、核对提示与失败重试', () => {
    const { v, h } = mount()
    v.setTranslation('b0', '配合 ES 使用瘟疫。', 'engine', [
      { kind: 'number-mismatch', detail: '缺少 3' },
    ])
    expect(document.querySelector('[data-id="b0"] .dst')?.textContent).toBe('配合 ES 使用瘟疫。')
    expect(document.querySelector('[data-id="b0"] .issues')?.textContent).toContain('缺少 3')
    v.setBlockState('b0', 'failed', '网络错误')
    const retry = document.querySelector<HTMLButtonElement>('[data-id="b0"] .retry-block')
    expect(retry?.hidden).toBe(false)
    retry?.click()
    expect(h.onRetryBlock).toHaveBeenCalledWith('b0')
  })
  it('站点行常驻说明：Mobalytics 正常读取时只有域名；通用提取与回退时说明适用范围', () => {
    const { v } = mount()
    const site = () => document.querySelector('.guide-site')?.textContent
    expect(site()).toBe('mobalytics.gg')
    const generic = {
      ...doc,
      source: { ...doc.source, url: 'https://example.com/g', siteId: 'generic' as const },
    }
    v.showDocument(generic, prepared, 's1')
    expect(site()).toBe('example.com · 通用提取，仅支持 PoE2 术语')
    const fallback = { ...doc, stages: [], source: { ...doc.source, fallback: true as const } }
    v.showDocument(fallback, prepared, null)
    expect(site()).toBe(
      'mobalytics.gg · 通用提取，仅支持 PoE2 术语 · 页面数据与地址不一致，已改用通用读取；刷新页面可恢复完整阶段',
    )
    const other = {
      ...doc,
      stages: [],
      source: {
        ...doc.source,
        url: 'https://pathofexile2.com/forum/x',
        siteId: 'poe2com' as const,
        fallback: true as const,
      },
    }
    v.showDocument(other, prepared, null)
    expect(site()).toBe(
      'pathofexile2.com · 通用提取，仅支持 PoE2 术语 · 站点可能改版，可检查扩展更新',
    )
  })
  it('clearDocument 清空标题、阶段条与段落', () => {
    const { v } = mount()
    v.clearDocument()
    expect(document.querySelector('.guide-title')?.textContent).toBe('')
    expect(document.querySelector('.guide-site')?.textContent).toBe('')
    expect(document.querySelectorAll('.stage')).toHaveLength(0)
    expect(document.querySelector<HTMLElement>('.guide-stages')?.hidden).toBe(true)
    expect(document.querySelectorAll('.block')).toHaveLength(0)
    // 清空后旧段号的状态更新不报错、不留痕
    v.setBlockState('b0', 'failed', 'x')
    v.setStageState('s1', 'done')
    expect(document.querySelectorAll('.block')).toHaveLength(0)
  })
  it('阶段状态有文字说明', () => {
    const { v } = mount()
    const first = document.querySelector<HTMLButtonElement>('.stage')
    expect(first?.getAttribute('aria-description')).toBe('未翻译')
    v.setStageState('s1', 'done')
    expect([first?.dataset.state, first?.getAttribute('aria-description')]).toEqual([
      'done',
      '已翻译',
    ])
  })
  it('ask 返回用户选择', async () => {
    const { v } = mount()
    const answer = v.ask('超过上限，继续吗？', '继续')
    document.querySelector<HTMLButtonElement>('.ask-ok')?.click()
    await expect(answer).resolves.toBe(true)
  })
  it('ask 在中止或被新确认框取代时按取消结束', async () => {
    const { v } = mount()
    const abort = new AbortController()
    const first = v.ask('第一次', '继续', abort.signal)
    abort.abort()
    await expect(first).resolves.toBe(false)
    expect(document.querySelector<HTMLElement>('.guide-ask')?.hidden).toBe(true)
    const second = v.ask('第二次', '继续')
    const third = v.ask('第三次', '继续')
    await expect(second).resolves.toBe(false)
    expect(document.querySelector('.guide-ask p')?.textContent).toBe('第三次')
    document.querySelector<HTMLButtonElement>('.ask-ok')?.click()
    await expect(third).resolves.toBe(true)
    const done = new AbortController()
    done.abort()
    await expect(v.ask('已中止', '继续', done.signal)).resolves.toBe(false)
  })
})

it('词典、机器、待核对与原样保留分开，缓存不提升质量等级', () => {
  const { v } = mount()
  const status = () => document.querySelector('[data-id="b0"] .block-status')?.textContent
  v.setTranslation('b0', '中文', 'dictionary', [])
  expect(status()).toBe('词典译文')
  v.setTranslation('b0', '中文', 'engine', [])
  expect(status()).toBe('机器译文')
  v.setTranslation('b0', '中文', 'cache', [{ kind: 'placeholder', detail: '缺失' }])
  expect(status()).toBe('待核对 · 机器译文（缓存）')
  v.setBlockState('b0', 'skipped')
  expect(status()).toBe('原样保留')
})

it('失败后移除上一轮译文和复制入口，保留原文', () => {
  const { v } = mount()
  v.setTranslation('b0', '旧译文', 'engine', [])
  v.setBlockState('b0', 'failed', '译文格式异常')
  expect(document.querySelector('[data-id="b0"] .dst')?.textContent).toBe('')
  expect(document.querySelector<HTMLButtonElement>('[data-id="b0"] .copy-block')?.hidden).toBe(true)
  expect(document.querySelector('[data-id="b0"] .src')?.textContent).toBe('Use Contagion with ES.')
})

it('范围和阅读位置独立操作，开始按钮受预览和忙碌状态控制', () => {
  const { v, h } = mount()
  const begin = document.querySelector<HTMLButtonElement>('.guide-begin')
  expect(begin?.disabled).toBe(true)
  v.setReady(true)
  begin?.click()
  expect(h.onBegin).toHaveBeenCalledOnce()
  v.setBusy(true)
  expect(begin?.disabled).toBe(true)
  v.setBusy(false)
  const scope = document.querySelector<HTMLButtonElement>('[data-scope=selection]')
  if (!scope) throw Error('missing scope')
  scope.click()
  expect(h.onScope).toHaveBeenCalledWith('selection')
  const mode = document.querySelector<HTMLButtonElement>('.reading-mode [data-mode=sidebar]')
  if (!mode) throw Error('missing mode')
  mode.click()
  expect(h.onMode).toHaveBeenCalledWith('sidebar')
  document.querySelector<HTMLButtonElement>('.locate-block')?.click()
  expect(h.onLocate).toHaveBeenCalledWith('b0')
  v.setProgress({ selected: 2, completed: 1, failed: 0, preserved: 1, characters: 80 })
  expect(document.querySelector('.guide-progress')?.textContent).toContain('完成 1 / 2 段')
  expect(document.querySelector('.guide-progress')?.getAttribute('title')).toBe('已选 2 段 / 80 字')
  expect(document.querySelector('.guide-scope')?.textContent).toContain(
    '仅包含当前已加载的可见正文',
  )
})

it('章节取消只返回所选章节块，不扩大到其他阶段', () => {
  const { v, h } = mount()
  const blocks = [
    { id: 'h', kind: 'heading' as const, text: 'First heading', stageId: 's1' },
    { id: 'a', kind: 'paragraph' as const, text: 'First paragraph.', stageId: 's1' },
    { id: 'h2', kind: 'heading' as const, text: 'Second heading', stageId: 's1' },
    { id: 'b', kind: 'paragraph' as const, text: 'Second paragraph.', stageId: 's1' },
    { id: 'outside', kind: 'paragraph' as const, text: 'Other stage.', stageId: 's2' },
  ]
  v.showDocument(
    { ...doc, blocks },
    blocks.map((b) => prepareBlock(b, matcher)),
    's1',
  )
  const choices = document.querySelectorAll<HTMLInputElement>('.chapter-check')
  expect(choices).toHaveLength(2)
  const first = choices[0]
  if (!first) throw Error('missing checkbox')
  first.checked = false
  first.dispatchEvent(new Event('change'))
  expect(h.onSelection).toHaveBeenCalledWith(['h2', 'b'])
  expect(h.onBegin).not.toHaveBeenCalled()
})

it('侧栏保留列表与表格行列，标题保持层级', async () => {
  const { prepareGuideBlocks } = await import('@poe2-tools/guide-core')
  const { v } = mount()
  const blocks: GuideDocument['blocks'] = [
    { id: 'h', kind: 'heading', text: 'Rewards', context: { headingLevel: 2 } },
    { id: 'l', kind: 'list-item', text: 'Collect reward.', context: { listId: 'list' } },
    {
      id: 'c1',
      kind: 'table-cell',
      text: 'Zone',
      context: { tableId: 'table', rowId: 'r1', column: 0, header: true },
    },
    {
      id: 'c2',
      kind: 'table-cell',
      text: 'Reward',
      context: { tableId: 'table', rowId: 'r1', column: 1, header: true },
    },
    {
      id: 'c3',
      kind: 'table-cell',
      text: 'Clearfell',
      context: { tableId: 'table', rowId: 'r2', column: 0 },
    },
    {
      id: 'c4',
      kind: 'table-cell',
      text: 'Permanent bonus.',
      context: { tableId: 'table', rowId: 'r2', column: 1 },
    },
  ]
  const prepared = await prepareGuideBlocks(blocks, matcher, {
    hash: 's',
    ruleVersion: '1',
    resolve: () => ({ status: 'unmatched', text: null, candidates: [] }),
  })
  v.showDocument({ ...doc, blocks, stages: [] }, prepared, null)
  const mode = document.querySelector<HTMLButtonElement>('.reading-mode [data-mode=sidebar]')
  if (!mode) throw Error('missing mode')
  mode.click()
  expect(document.querySelector('[data-id="h"] [aria-level="2"]')).not.toBeNull()
  expect(document.querySelector('ul li [data-id="l"]')).not.toBeNull()
  const rows = document.querySelectorAll('.guide-table tr')
  expect(rows).toHaveLength(2)
  expect(rows[0]?.querySelectorAll('th')).toHaveLength(2)
  expect(rows[1]?.querySelectorAll('td')).toHaveLength(2)
  expect(rows[1]?.querySelectorAll('td')[1]?.textContent).toContain('Permanent bonus.')
})

it('原文旁工作区只挂载当前段，目录与异常跳转不发翻译请求', () => {
  const { v, h } = mount()
  const blocks: GuideDocument['blocks'] = [
    { id: 'h', kind: 'heading', text: 'Chapter' },
    ...Array.from({ length: 99 }, (_, i) => ({
      id: `p${i}`,
      kind: 'paragraph' as const,
      text: `Paragraph ${i}.`,
    })),
  ]
  v.showDocument(
    { ...doc, blocks, stages: [] },
    blocks.map((b) => prepareBlock(b, matcher)),
    null,
  )
  expect(document.querySelectorAll('.guide-blocks .block')).toHaveLength(1)
  v.setBlockState('p20', 'missing', '没有返回这一段，可单独重试')
  v.setTranslation('p30', '合格译文', 'engine', [])
  v.setPageState('p30', { state: 'sidebar', message: '表格需在侧栏阅读' })
  expect(document.querySelector('.guide-placement')?.textContent).toContain('仅侧栏 1')
  const missing = document.querySelector<HTMLButtonElement>('.guide-exceptions [data-target="p20"]')
  expect(missing?.textContent).toContain('没有返回')
  missing?.click()
  expect(document.querySelector('.guide-blocks .block')?.getAttribute('data-id')).toBe('p20')
  expect(h.onLocate).toHaveBeenCalledWith('p20')
  expect(h.onBegin).not.toHaveBeenCalled()
  document.querySelector<HTMLButtonElement>('.retry-block')?.click()
  expect(h.onRetryBlock).toHaveBeenCalledWith('p20')
  v.setTranslation('p20', '已完成', 'engine', [])
  expect(document.querySelector('.guide-exceptions [data-target="p20"]')).toBeNull()
  v.setPageState('p30', { state: 'located', message: '已定位原文' })
  expect(document.querySelector('.guide-placement')?.textContent).toContain('仅侧栏 1')
})
it('目录默认收起，用户展开后译文更新保留展开状态', () => {
  const { v } = mount()
  const directory = document.querySelector<HTMLElement>('.guide-directory')
  expect(directory?.hidden).toBe(true)
  if (!directory) throw Error('缺少目录')
  document.querySelector<HTMLButtonElement>('.guide-directory-toggle')?.click()
  v.setTranslation('b0', '配合 ES 使用瘟疫。', 'engine', [])
  expect(directory.hidden).toBe(false)
})

it('完成状态禁用主操作且用量位于工具区，确认可 Esc 取消并返回焦点', async () => {
  const { v } = mount()
  v.setReady(true)
  v.setProgress({ selected: 1, completed: 1, failed: 0, preserved: 0, characters: 20 })
  const begin = document.querySelector<HTMLButtonElement>('.guide-begin')
  expect(begin?.disabled).toBe(true)
  expect(begin?.textContent).toBe('翻译完成')
  v.setUsage('预计用量')
  expect(document.querySelector('.guide-usage-details .guide-usage')?.textContent).toBe('预计用量')
  const focus = document.querySelector<HTMLButtonElement>('.reading-mode [data-mode=inline]')
  focus?.focus()
  const answer = v.ask('确认', '继续')
  document
    .querySelector('.guide-ask')
    ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await expect(answer).resolves.toBe(false)
  expect(document.activeElement).toBe(focus)
})

it('仅侧栏跳转按当前工具栏高度留位，展开范围后重新测量', () => {
  const { v } = mount()
  v.showDocument(
    doc,
    doc.blocks.map((b) => prepareBlock(b, matcher)),
    null,
  )
  const mode = document.querySelector<HTMLButtonElement>('.reading-mode [data-mode=sidebar]')
  const header = document.querySelector<HTMLElement>('.guide-header')
  if (!mode || !header) throw new Error('缺少阅读控件')
  mode.click()
  v.setBlockState('b1', 'missing')
  const target = document.querySelector<HTMLElement>('[data-id="b1"]')
  const issue = document.querySelector<HTMLButtonElement>('.guide-exceptions [data-target="b1"]')
  if (!target || !issue) throw new Error('缺少定位目标')
  const rect = vi.spyOn(header, 'getBoundingClientRect')
  for (const height of [312, 452]) {
    rect.mockReturnValue(new DOMRect(0, 0, 360, height))
    issue.click()
    expect(target.style.scrollMarginTop).toBe(`${height}px`)
    expect(document.activeElement).toBe(target)
  }
})

it('译文也标注本段术语，复制和重译更新不残留旧标注', () => {
  const { v } = mount()
  v.setTranslation('b0', '使用瘟疫。', 'engine', [])
  const dst = document.querySelector('[data-id="b0"] .dst')
  expect(dst?.textContent).toBe('使用瘟疫。')
  expect(dst?.querySelector('.poe2-term')?.getAttribute('title')).toContain('Contagion')
  v.setTranslation('b0', '无术语的新译文。', 'cache', [])
  expect(dst?.querySelector('.poe2-term')).toBeNull()
})

it('重名章节的可见标签包含父章节，不依赖缩进识别', () => {
  const { v, h } = mount()
  const blocks: GuideDocument['blocks'] = [
    { id: 'act1', kind: 'heading', text: 'Act I', context: { headingLevel: 2 } },
    { id: 'notes1', kind: 'heading', text: 'Route notes', context: { headingLevel: 3 } },
    { id: 'act2', kind: 'heading', text: 'Act II', context: { headingLevel: 2 } },
    { id: 'notes2', kind: 'heading', text: 'Route notes', context: { headingLevel: 3 } },
  ]
  v.showDocument(
    { ...doc, stages: [], blocks },
    blocks.map((b) => prepareBlock(b, matcher)),
    null,
  )
  const rows = [...document.querySelectorAll<HTMLLabelElement>('.guide-chapter')]
  expect(rows.map((row) => row.textContent)).toEqual([
    'Act I · 1 段',
    'Act I › Route notes · 1 段',
    'Act II · 1 段',
    'Act II › Route notes · 1 段',
  ])
  const first = rows[1]?.querySelector('input')
  if (!first) throw new Error('missing chapter')
  first.checked = false
  first.dispatchEvent(new Event('change'))
  expect(h.onSelection).toHaveBeenCalledWith(['act1', 'act2', 'notes2'])
})

describe('紧凑阅读工具区', () => {
  it('范围与目录按钮互斥展开，Escape 收回面板并恢复入口焦点', () => {
    mount()
    const scope = document.querySelector<HTMLButtonElement>('.guide-scope-toggle')
    const directory = document.querySelector<HTMLButtonElement>('.guide-directory-toggle')
    if (!scope || !directory) throw Error('缺少阅读工具按钮')
    const panel = document.getElementById(scope.getAttribute('aria-controls') ?? '')
    const nav = document.getElementById(directory.getAttribute('aria-controls') ?? '')
    expect(panel?.hidden).toBe(true)
    expect(nav?.hidden).toBe(true)
    scope.click()
    expect(scope.getAttribute('aria-expanded')).toBe('true')
    expect(panel?.hidden).toBe(false)
    directory.click()
    expect(scope.getAttribute('aria-expanded')).toBe('false')
    expect(panel?.hidden).toBe(true)
    expect(nav?.hidden).toBe(false)
    const link = nav?.querySelector<HTMLButtonElement>('button')
    link?.focus()
    link?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(nav?.hidden).toBe(true)
    expect(directory.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(directory)
  })

  it('目录跳转收回面板并聚焦正文，切换不发送翻译', () => {
    const { h } = mount()
    document.querySelector<HTMLButtonElement>('[data-mode=sidebar]')?.click()
    const trigger = document.querySelector<HTMLButtonElement>('.guide-directory-toggle')
    if (!trigger) throw Error('缺少目录按钮')
    trigger.click()
    document.querySelector<HTMLButtonElement>('.guide-directory-link')?.click()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelector<HTMLElement>('.guide-directory')?.hidden).toBe(true)
    expect(document.activeElement).toBe(document.querySelector('.block'))
    expect(h.onLocate).toHaveBeenCalledWith('b0')
    expect(h.onBegin).not.toHaveBeenCalled()
  })

  it('段落工具独立展开，Escape 收回并恢复按钮焦点，异常与重试保持可达', () => {
    const { v, h } = mount()
    document.querySelector<HTMLButtonElement>('[data-mode=sidebar]')?.click()
    v.setTranslation('b0', '正文译文', 'engine', [])
    const trigger = document.querySelector<HTMLButtonElement>('.block-tools-toggle')
    if (!trigger) throw Error('缺少段落工具按钮')
    const panel = document.getElementById(trigger.getAttribute('aria-controls') ?? '')
    expect(panel?.hidden).toBe(true)
    trigger.click()
    expect(panel?.hidden).toBe(false)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const locate = panel?.querySelector<HTMLButtonElement>('.locate-block')
    locate?.click()
    expect(h.onLocate).toHaveBeenCalledWith('b0')
    locate?.focus()
    locate?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(panel?.hidden).toBe(true)
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger)
    v.setBlockState('b0', 'failed', '网络断开')
    expect(document.querySelector('.block-notices .block-status')?.textContent).toBe('网络断开')
    document.querySelector<HTMLButtonElement>('.block-notices .retry-block')?.click()
    expect(h.onRetryBlock).toHaveBeenCalledWith('b0')
  })
})

it('重名章节显示足以区分的最近父路径，完整路径仍可核对', () => {
  const { v } = mount()
  const blocks: GuideDocument['blocks'] = [
    { id: 'root', kind: 'heading', text: 'Campaign guide', context: { headingLevel: 1 } },
    { id: 'act1', kind: 'heading', text: 'Act I', context: { headingLevel: 2 } },
    { id: 'route1', kind: 'heading', text: 'Route notes', context: { headingLevel: 3 } },
    { id: 'gear1', kind: 'heading', text: 'Equipment', context: { headingLevel: 3 } },
    { id: 'tip1', kind: 'heading', text: 'Tips', context: { headingLevel: 4 } },
    { id: 'act2', kind: 'heading', text: 'Act II', context: { headingLevel: 2 } },
    { id: 'route2', kind: 'heading', text: 'Route notes', context: { headingLevel: 3 } },
    { id: 'gear2', kind: 'heading', text: 'Equipment', context: { headingLevel: 3 } },
    { id: 'tip2', kind: 'heading', text: 'Tips', context: { headingLevel: 4 } },
  ]
  v.showDocument(
    { ...doc, stages: [], blocks },
    blocks.map((b) => prepareBlock(b, matcher)),
    null,
  )
  const rows = [...document.querySelectorAll<HTMLLabelElement>('.guide-chapter')]
  expect(rows[2]?.textContent).toBe('Act I › Route notes · 1 段')
  expect(rows[6]?.textContent).toBe('Act II › Route notes · 1 段')
  expect(rows[4]?.textContent).toBe('Act I › Equipment › Tips · 1 段')
  expect(rows[8]?.textContent).toBe('Act II › Equipment › Tips · 1 段')
  expect(rows[2]?.title).toBe('Campaign guide › Act I › Route notes')
  expect(rows[2]?.querySelector('input')?.getAttribute('aria-description')).toContain(
    'Campaign guide › Act I › Route notes',
  )
})
