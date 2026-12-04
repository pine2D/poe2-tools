import { readFileSync } from 'node:fs'
import {
  createMatcher,
  type GuideDictionary,
  type GuideDocument,
  prepareBlock,
  prepareGuideBlocks,
} from '@poe2-tools/guide-core'
import { createLexicon } from '@poe2-tools/l10n-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { contrastRatio } from '../../../packages/ui-theme/src/testing/contrast'
import { attachSearch, highlightEnDiff } from '../src/content/search-controller'
import { createPageSession } from '../src/extract/session'
import { createController } from '../src/guide/controller'
import { DEFAULT_PREFS } from '../src/guide/prefs'
import { createMemoryStore } from '../src/guide/store/memory'
import { createReadingView, type ReadingHandlers } from '../src/guide/view-reading'
import { installSelection } from '../src/selection/bubble'
import type { SelectionResult } from '../src/selection/protocol'

function must<T>(value: T | null | undefined, label = 'fixture'): T {
  if (value == null) throw new Error(`missing ${label}`)
  return value
}

const trusted = (event: Event) => {
  Object.defineProperty(event, 'isTrusted', { value: true })
  return event
}

const readingHandlers = (): ReadingHandlers => ({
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

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('M5 CoE 2–3 候选横排平铺与英文差异词高亮', () => {
  it('highlightEnDiff 对差异词、符号数值差异与词序差异准确标出且拼回与原英文一致', () => {
    const basic = highlightEnDiff(['Crystal Focus', 'Runeforged Crystal Focus'])
    expect(basic.map((parts) => parts.map((p) => p.text).join(''))).toEqual([
      'Crystal Focus',
      'Runeforged Crystal Focus',
    ])
    expect(basic[0]?.filter((p) => p.diff)).toEqual([])
    expect(basic[1]?.filter((p) => p.diff).map((p) => p.text)).toEqual(['Runeforged'])

    const signed = highlightEnDiff(['+10% to Fire Resistance', '-10% to Fire Resistance'])
    expect(signed[0]?.filter((p) => p.diff).map((p) => p.text)).toEqual(['+10%'])
    expect(signed[1]?.filter((p) => p.diff).map((p) => p.text)).toEqual(['-10%'])

    const reordered = highlightEnDiff(['Fire Cold', 'Cold Fire'])
    expect(reordered[0]?.some((p) => p.diff)).toBe(true)
    expect(reordered[1]?.some((p) => p.diff)).toBe(true)
  })

  it('2–3 候选启用 flat 横排与差异词高亮，1 候选与 4 候选保持纵向列表；不劫持输入框内左右光标键', () => {
    const lex = createLexicon([
      { id: 's1', en: 'Fire Ring', zh: '火焰戒指', domain: 'base', source: 't', version: 't' },
      { id: 's2', en: 'Cold Ring', zh: '冰霜戒指', domain: 'base', source: 't', version: 't' },
      { id: 's3', en: 'Lightning Ring', zh: '闪电戒指', domain: 'base', source: 't', version: 't' },
      { id: 's4', en: 'Chaos Ring', zh: '混沌戒指', domain: 'base', source: 't', version: 't' },
      { id: 'u1', en: 'Runed Focus', zh: '符文法器', domain: 'base', source: 't', version: 't' },
      { id: 'f1', en: 'Crystal Focus', zh: '水晶法器', domain: 'base', source: 't', version: 't' },
      {
        id: 'f2',
        en: 'Runeforged Crystal Focus',
        zh: '符文水晶法器',
        domain: 'base',
        source: 't',
        version: 't',
      },
    ])
    document.body.innerHTML = '<main><div id="searchItemInput"><input></div></main>'
    const input = must(document.querySelector('input'), 'input')
    input.getBoundingClientRect = () => new DOMRect(20, 80, 240, 42)
    const stop = attachSearch(document, lex)
    try {
      const type = (text: string) => {
        input.value = text
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
      const host = () => document.querySelector<HTMLElement>('[data-poe2-l10n="search"]')

      // 1 候选：不平铺
      type('符文法器')
      expect(host()?.dataset.layout).toBeUndefined()
      expect(host()?.querySelector('[data-diff]')).toBeNull()

      // 2 候选：平铺 + 标出 Runeforged + 保持 360px 宽度契约
      type('水晶')
      expect(host()?.dataset.layout).toBe('flat')
      expect(host()?.dataset.count).toBe('2')
      expect(host()?.style.width).toBe('360px')
      const buttons2 = [...(host()?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
      expect(buttons2).toHaveLength(2)
      expect(buttons2.every((b) => b.hasAttribute('data-flat'))).toBe(true)
      expect(
        [...(buttons2[1]?.querySelectorAll('[slot="candidate-en"][data-diff]') ?? [])].map(
          (n) => n.textContent,
        ),
      ).toEqual(['Runeforged'])
      expect(
        [...(buttons2[1]?.querySelectorAll('[slot="candidate-en"]') ?? [])]
          .map((n) => n.textContent)
          .join(''),
      ).toBe('Runeforged Crystal Focus')

      // 焦点仍在输入框时，ArrowRight 不被劫持（留给文本光标）
      input.focus()
      const inputArrow = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      })
      input.dispatchEvent(inputArrow)
      expect(inputArrow.defaultPrevented).toBe(false)

      // 焦点移入按钮后，ArrowRight / ArrowLeft 可在平铺按钮间横移
      buttons2[0]?.focus()
      const btnArrow = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      })
      buttons2[0]?.dispatchEvent(btnArrow)
      expect(btnArrow.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(buttons2[1])

      // 4 候选（全部“戒指”）：退回纵向列表
      type('戒指')
      expect(host()?.querySelectorAll('button')).toHaveLength(4)
      expect(host()?.dataset.layout).toBeUndefined()
      expect(host()?.querySelector('[data-diff]')).toBeNull()
    } finally {
      stop()
    }
  })

  it('3 候选平铺时放宽到 460px（受视口约束）并高亮三者各自差异词', () => {
    const lex = createLexicon([
      {
        id: 's1',
        en: 'Increased Fire Damage',
        zh: '火焰增伤',
        domain: 'base',
        source: 't',
        version: 't',
      },
      {
        id: 's2',
        en: 'Increased Cold Damage',
        zh: '冰霜增伤',
        domain: 'base',
        source: 't',
        version: 't',
      },
      {
        id: 's3',
        en: 'Increased Lightning Damage',
        zh: '闪电增伤',
        domain: 'base',
        source: 't',
        version: 't',
      },
    ])
    document.body.innerHTML = '<main><div id="searchItemInput"><input></div></main>'
    const input = must(document.querySelector('input'), 'input')
    input.getBoundingClientRect = () => new DOMRect(20, 80, 240, 42)
    const stop = attachSearch(document, lex)
    try {
      input.value = '增伤'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      const panel = document.querySelector<HTMLElement>('[data-poe2-l10n="search"]')
      expect(panel?.dataset.layout).toBe('flat')
      expect(panel?.dataset.count).toBe('3')
      expect(panel?.style.width).toBe('460px')
      const diffs = [...(panel?.querySelectorAll('[slot="candidate-en"][data-diff]') ?? [])].map(
        (n) => n.textContent,
      )
      expect(diffs).toEqual(['Fire', 'Cold', 'Lightning'])
    } finally {
      stop()
    }
  })
})

describe('M5 攻略阅读侧栏：疑点直达、离线迷你术语卡与长短句数字疑点', () => {
  const matcher = createMatcher({
    schemaVersion: 1,
    locale: 'zh-CN',
    hash: 'h',
    entries: [
      { id: 'gem:contagion', en: 'Contagion', zh: '瘟疫', kind: 'gem', tier: 'gray' },
      { id: 'unique:kaom', en: "Kaom's Heart", zh: '冈姆的壮志', kind: 'unique', tier: 'gray' },
    ],
    abbreviations: [],
  })
  const longText =
    'When scaling endgame boss DPS with Contagion and support gems, keep at least 30% increased cast speed and 4 active stacks before detonating the target for consistent uptime across every phase.'
  const guide: GuideDocument = {
    version: 1,
    game: 'poe2',
    targetLocale: 'zh-CN',
    source: {
      url: 'https://example.com/guide',
      title: 'M5 Test Guide',
      siteId: 'generic',
      extractedAt: '2026-12-01T00:00:00Z',
      scope: 'full',
    },
    stages: [],
    blocks: [
      { id: 'short', kind: 'paragraph', text: 'Cast Contagion for 30% more damage.' },
      { id: 'long', kind: 'paragraph', text: longText },
    ],
  }

  const mountSidebar = (h = readingHandlers()) => {
    const v = createReadingView(document, h, '0.13.0')
    document.body.append(v.root)
    v.showDocument(
      guide,
      guide.blocks.map((b) => prepareBlock(b, matcher)),
      null,
    )
    document.querySelector<HTMLButtonElement>('.reading-mode [data-mode="sidebar"]')?.click()
    return { v, h }
  }

  it('顶部「待核对 N 段 ↓」循跳疑点、触发纯 GPU 提示并服从 prefers-reduced-motion', () => {
    const { v, h } = mountSidebar()
    const jump = document.querySelector<HTMLButtonElement>('.guide-doubt-jump')
    expect(jump?.hidden).toBe(true)

    v.setTranslation('short', '施放瘟疫获得 30% 提高伤害。', 'engine', [
      { kind: 'modifier', detail: '原文为 more，译文写了提高' },
    ])
    v.setTranslation('long', '堆叠 30% 次数施法速度并保持 4 层瘟疫。', 'engine', [
      { kind: 'number-unit', detail: '百分比附加了次数' },
    ])
    expect(jump?.hidden).toBe(false)
    expect(jump?.textContent).toBe('待核对 2 段 ↓')

    const shortNode = must(document.querySelector<HTMLElement>('[data-id="short"]'), 'short')
    const longNode = must(document.querySelector<HTMLElement>('[data-id="long"]'), 'long')
    const scrollShort = vi.fn()
    const scrollLong = vi.fn()
    shortNode.scrollIntoView = scrollShort
    longNode.scrollIntoView = scrollLong

    // 非减动效：smooth + pulse
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
    jump?.click()
    expect(scrollShort).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' })
    expect(shortNode.dataset.pulse).toBe('true')
    expect(h.onLocate).toHaveBeenCalledWith('short')

    // 减动效：强制 instant 且不加 pulse 动画
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    jump?.click()
    expect(scrollLong).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' })
    expect(longNode.dataset.pulse).toBeUndefined()
    expect(h.onLocate).toHaveBeenCalledWith('long')
  })

  it('离线迷你术语卡：零网络请求、不暴露 .json、可靠等待剪贴板写入、失败提供可选中文本、Esc 还焦点', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const { v } = mountSidebar()
    v.setTranslation('short', '施放瘟疫并穿冈姆的壮志。', 'engine', [])
    const dst = must(document.querySelector<HTMLElement>('[data-id="short"] .dst'), 'dst')
    const gemTerm = must(dst.querySelector<HTMLElement>('.poe2-term[data-kind="gem"]'), 'gem')

    let resolveFirst: (() => void) | undefined
    let rejectSecond: ((err: Error) => void) | undefined
    const writeText = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(
        () =>
          new Promise<void>((res) => {
            resolveFirst = res
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((_, rej) => {
            rejectSecond = rej
          }),
      )
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    // 点击术语打开卡片，不污染 .dst 纯文本，不发网络，不含 .json
    gemTerm.click()
    const card = must(document.querySelector<HTMLElement>('.term-card'), 'term-card')
    expect(dst.contains(card)).toBe(false)
    expect(dst.textContent).toBe('施放瘟疫并穿冈姆的壮志。')
    expect(card.dataset.kind).toBe('gem')
    expect(card.querySelector('.term-card__kind')?.textContent).toBe('宝石')
    expect(card.querySelector('.term-card__en')?.textContent).toBe('Contagion')
    expect(card.textContent).not.toMatch(/\.json/i)
    expect(fetchSpy).not.toHaveBeenCalled()

    // 点击译名复制：写入未 resolve 前不假报“已复制”
    const copyBtn = must(card.querySelector<HTMLButtonElement>('.term-card__copy'), 'copy')
    copyBtn.click()
    await vi.waitFor(() => expect(resolveFirst).toBeTypeOf('function'))
    expect(card.querySelector('.term-card__status')?.textContent).toBe('')
    resolveFirst?.()
    await vi.waitFor(() =>
      expect(card.querySelector('.term-card__status')?.textContent).toBe('已复制「瘟疫」'),
    )

    // 写入被拒绝时展示失败提示与可手动选中的译名文本
    copyBtn.click()
    await vi.waitFor(() => expect(rejectSecond).toBeTypeOf('function'))
    rejectSecond?.(new Error('denied'))
    await vi.waitFor(() =>
      expect(card.querySelector('.term-card__status')?.textContent).toContain('复制失败'),
    )
    const manual = card.querySelector<HTMLElement>('.term-card__manual')
    expect(manual?.hidden).toBe(false)
    expect(card.querySelector('.term-card__selectable')?.textContent).toBe('瘟疫')

    // Esc 关闭卡片并归还焦点至触发术语
    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelector('.term-card')).toBeNull()
    expect(document.activeElement).toBe(gemTerm)
  })

  it('短句数字疑点默认上下对读并高亮关键词；长段旁挂批注并支持展开/收起原文', () => {
    const { v } = mountSidebar()
    v.setTranslation('short', '施放瘟疫获得 30% 提高伤害。', 'engine', [
      { kind: 'number-mismatch', detail: '数值待核对' },
      { kind: 'modifier', detail: 'more 译为提高' },
    ])
    v.setTranslation('long', '堆叠 30% 次数施法速度并保持 4 层。', 'engine', [
      { kind: 'number-unit', detail: '百分比附加次数' },
    ])

    const shortNode = must(document.querySelector<HTMLElement>('[data-id="short"]'), 'short')
    expect(shortNode.dataset.doubtLayout).toBe('short')
    expect(shortNode.querySelector('.src')?.textContent).toBe('Cast Contagion for 30% more damage.')
    expect(shortNode.querySelector('.dst')?.textContent).toBe('施放瘟疫获得 30% 提高伤害。')
    const shortMarks = [...shortNode.querySelectorAll('mark.doubt-diff')].map((m) => m.textContent)
    expect(shortMarks).toEqual(expect.arrayContaining(['30%', 'more', '提高']))
    expect(shortNode.querySelector('.doubt-src-toggle')).toBeNull()

    const longNode = must(document.querySelector<HTMLElement>('[data-id="long"]'), 'long')
    expect(longNode.dataset.doubtLayout).toBe('margin')
    expect(longNode.dataset.srcOpen).toBe('false')
    expect(
      [...longNode.querySelectorAll('.dst mark.doubt-diff')].map((m) => m.textContent),
    ).toEqual(['30% 次数', '4 层'])
    const toggle = must(longNode.querySelector<HTMLButtonElement>('.doubt-src-toggle'), 'toggle')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(toggle.textContent).toBe('展开原文对照')
    toggle.click()
    expect(longNode.dataset.srcOpen).toBe('true')
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(toggle.textContent).toBe('收起原文')
    toggle.click()
    expect(longNode.dataset.srcOpen).toBe('false')

    // 重译清除疑点后恢复干净状态
    v.setTranslation('long', '保持施法速度与层数稳定。', 'engine', [])
    expect(longNode.dataset.doubtLayout).toBeUndefined()
    expect(longNode.querySelector('mark.doubt-diff')).toBeNull()
    expect(longNode.querySelector<HTMLElement>('.doubt-margin')?.hidden).toBe(true)
  })
})

describe('M5 浅/深划词气泡轻盈浮窗视觉与可靠复制防乱序', () => {
  it('气泡样式零位图且具备现代浅白/深炭双态、32px 迷你触发浮标与可靠复制防乱序守卫', async () => {
    const bubbleSource = readFileSync('apps/poe2-extension/src/selection/bubble.ts', 'utf8')
    expect(bubbleSource).not.toMatch(/url\(/i)
    expect(bubbleSource).toContain('--surface: #ffffff')
    expect(bubbleSource).toContain('--surface: #1d1c1b')
    expect(bubbleSource).toContain('width: 32px; height: 32px')
    expect(bubbleSource).toContain('@media (pointer: coarse)')
    expect(bubbleSource).toContain('#14532d')
    expect(bubbleSource).toContain('#7cd48e')

    document.body.innerHTML = '<p>Keep moving forward.</p>'
    const range = document.createRange()
    range.selectNodeContents(must(document.querySelector('p'), 'p'))
    const sel = must(window.getSelection(), 'selection')
    sel.removeAllRanges()
    sel.addRange(range)

    let rejectFirst: ((err: Error) => void) | undefined
    let resolveSecond: (() => void) | undefined
    const writeText = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(
        () =>
          new Promise<void>((_, rej) => {
            rejectFirst = rej
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((res) => {
            resolveSecond = res
          }),
      )
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    const translate = vi.fn(
      async (): Promise<SelectionResult> => ({
        ok: true,
        text: '继续前进。',
        origin: 'engine',
        issues: [],
        usage: '',
      }),
    )
    const { destroy } = installSelection(document, window, translate)
    try {
      document.dispatchEvent(trusted(new Event('pointerup')))
      const root = must(document.querySelector('[data-poe2-selection]')?.shadowRoot, 'shadow')
      must(root.querySelector('[data-action="translate"]'), 'translate').dispatchEvent(
        trusted(new MouseEvent('click')),
      )
      await vi.waitFor(() => expect(root.querySelector('.output')?.textContent).toBe('继续前进。'))

      const copy = must(root.querySelector<HTMLButtonElement>('[data-action="copy"]'), 'copy')
      const notice = must(
        root.querySelector<HTMLElement>('.panel > .meta[role="status"]'),
        'notice',
      )
      // 第一次点击挂起（稍后失败）
      copy.dispatchEvent(trusted(new MouseEvent('click')))
      await vi.waitFor(() => expect(rejectFirst).toBeTypeOf('function'))
      expect(notice.textContent).not.toContain('已复制')

      // 第二次点击先成功
      copy.dispatchEvent(trusted(new MouseEvent('click')))
      await vi.waitFor(() => expect(resolveSecond).toBeTypeOf('function'))
      resolveSecond?.()
      await vi.waitFor(() => expect(notice.textContent).toBe('已复制译文。'))
      expect(notice.dataset.tone).toBe('ok')

      // 过期的第一次点击随后失败：不得覆盖第二次成功提示
      rejectFirst?.(new Error('late stale error'))
      await Promise.resolve()
      await Promise.resolve()
      expect(notice.textContent).toBe('已复制译文。')
      expect(notice.dataset.tone).toBe('ok')
    } finally {
      destroy()
    }
  })
})

describe('M5 R1 审计回归（B1–B10 与 A1）', () => {
  const dict: GuideDictionary = {
    schemaVersion: 1,
    locale: 'zh-CN',
    hash: 'h-r1',
    entries: [
      { id: 'gem:contagion', en: 'Contagion', zh: '瘟疫', kind: 'gem', tier: 'gray' },
      { id: 'unique:kaom', en: "Kaom's Heart", zh: '冈姆的壮志', kind: 'unique', tier: 'gray' },
    ],
    abbreviations: [],
  }
  const matcher = createMatcher(dict)

  it('A1：仅差标点符号（Weight vs Weight %）仍能标出差异符号', () => {
    const res = highlightEnDiff(['Weight', 'Weight %'])
    expect(res.map((parts) => parts.map((p) => p.text).join(''))).toEqual(['Weight', 'Weight %'])
    expect(res[1]?.filter((p) => p.diff).map((p) => p.text)).toEqual(['%'])
  })

  it('B1 & B2：无 Key 离线预览可点开原文术语卡，点击非交互标题关闭后归还焦点且具备 button 角色', () => {
    const v = createReadingView(document, readingHandlers(), '0.13.0')
    document.body.append(v.root)
    const doc: GuideDocument = {
      version: 1,
      game: 'poe2',
      targetLocale: 'zh-CN',
      source: {
        url: 'https://example.com/guide',
        title: 'Offline Guide',
        siteId: 'generic',
        extractedAt: '2026-12-01T00:00:00Z',
        scope: 'full',
      },
      stages: [],
      blocks: [{ id: 'b0', kind: 'paragraph', text: "Cast Contagion with Kaom's Heart." }],
    }
    v.showDocument(
      doc,
      doc.blocks.map((b) => prepareBlock(b, matcher)),
      null,
    )
    // 无 Key 未调用 setTranslation，直接点击/键盘打开原文 .src .term 迷你卡
    const srcTerm = must(document.querySelector<HTMLElement>('.src .term'), 'src term')
    expect(srcTerm.getAttribute('role')).toBe('button')
    expect(srcTerm.getAttribute('aria-haspopup')).toBe('dialog')
    expect(srcTerm.getAttribute('aria-expanded')).toBe('false')
    srcTerm.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }),
    )
    const card = must(document.querySelector<HTMLElement>('.term-card'), 'term-card')
    expect(card.parentElement).toBe(v.root)
    expect(card.dataset.kind).toBe('gem')
    expect(card.querySelector('.term-card__zh')?.textContent).toBe('瘟疫')
    expect(card.querySelector('.term-card__en')?.textContent).toBe('Contagion')
    expect(srcTerm.getAttribute('aria-expanded')).toBe('true')

    // 点击无独立焦点的文档标题关闭卡片：焦点必须回到触发术语，不掉回 BODY
    must(document.querySelector<HTMLElement>('.guide-title'), 'title').click()
    expect(document.querySelector('.term-card')).toBeNull()
    expect(srcTerm.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(srcTerm)
  })

  it('B3：重译、再次复制等待中与复制失败均立即清除旧的“已复制”图标与文案', async () => {
    const v = createReadingView(document, readingHandlers(), '0.13.0')
    document.body.append(v.root)
    const doc: GuideDocument = {
      version: 1,
      game: 'poe2',
      targetLocale: 'zh-CN',
      source: {
        url: 'https://example.com/guide',
        title: 'Copy Reset',
        siteId: 'generic',
        extractedAt: '2026-12-01T00:00:00Z',
        scope: 'full',
      },
      stages: [],
      blocks: [{ id: 'b0', kind: 'paragraph', text: 'Cast Contagion.' }],
    }
    v.showDocument(
      doc,
      doc.blocks.map((b) => prepareBlock(b, matcher)),
      null,
    )
    v.setTranslation('b0', '施放瘟疫 A。', 'engine', [])

    let pendingTermCopy: (() => void) | undefined
    const writeText = vi
      .fn<() => Promise<void>>()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('denied'))
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(
        () =>
          new Promise<void>((res) => {
            pendingTermCopy = res
          }),
      )
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })

    const copyBtn = must(document.querySelector<HTMLButtonElement>('.copy-block'), 'copy-block')
    const copyFeedback = must(
      document.querySelector<HTMLElement>('.copy-feedback'),
      'copy-feedback',
    )
    copyBtn.click()
    await vi.waitFor(() => expect(copyFeedback.textContent).toBe('已复制译文。'))
    expect(copyBtn.getAttribute('aria-label')).toBe('已复制译文')

    // 重译后：旧的已复制状态与按钮名称必须立即复位
    v.setTranslation('b0', '施放瘟疫 B。', 'engine', [])
    expect(copyFeedback.textContent).toBe('')
    expect(copyBtn.getAttribute('aria-label')).toBe('复制译文')

    // 复制新译文失败后：按钮名称仍是“复制译文”，不能报“已复制译文”
    copyBtn.click()
    await vi.waitFor(() => expect(copyFeedback.textContent).toContain('复制失败'))
    expect(copyBtn.getAttribute('aria-label')).toBe('复制译文')

    // 术语卡：首次复制成功后再次点击，等待期间不得继续显示上一次的“已复制”
    must(document.querySelector<HTMLElement>('.dst .poe2-term'), 'term').click()
    const card = must(document.querySelector<HTMLElement>('.term-card'), 'card')
    const cardCopy = must(card.querySelector<HTMLButtonElement>('.term-card__copy'), 'card-copy')
    cardCopy.click()
    await vi.waitFor(() =>
      expect(card.querySelector('.term-card__status')?.textContent).toBe('已复制「瘟疫」'),
    )
    cardCopy.click()
    expect(card.querySelector('.term-card__status')?.textContent).toBe('')
    expect(card.dataset.copied).toBeUndefined()
    await vi.waitFor(() => expect(pendingTermCopy).toBeTypeOf('function'))
    pendingTermCopy?.()
    await vi.waitFor(() =>
      expect(card.querySelector('.term-card__status')?.textContent).toBe('已复制「瘟疫」'),
    )
  })

  it('B4：clearDocument 与 showDocument 清空段落后同步隐藏顶部疑点跳转按钮', () => {
    const v = createReadingView(document, readingHandlers(), '0.13.0')
    document.body.append(v.root)
    const doc: GuideDocument = {
      version: 1,
      game: 'poe2',
      targetLocale: 'zh-CN',
      source: {
        url: 'https://example.com/guide',
        title: 'Clear Test',
        siteId: 'generic',
        extractedAt: '2026-12-01T00:00:00Z',
        scope: 'full',
      },
      stages: [],
      blocks: [{ id: 'b0', kind: 'paragraph', text: 'Caps at 37%.' }],
    }
    v.showDocument(
      doc,
      doc.blocks.map((b) => prepareBlock(b, matcher)),
      null,
    )
    v.setTranslation('b0', '上限 37% 次。', 'engine', [
      { kind: 'number-unit', detail: '请核对 37% 是否被译成了次数。' },
    ])
    const jump = must(document.querySelector<HTMLButtonElement>('.guide-doubt-jump'), 'jump')
    expect(jump.hidden).toBe(false)
    v.clearDocument()
    expect(jump.hidden).toBe(true)
  })

  it('B5：停止单段重译后恢复已有译文、待核对按钮与重试入口，不残留禁用的“翻译完成”', async () => {
    const doc: GuideDocument = {
      version: 1,
      game: 'poe2',
      targetLocale: 'zh-CN',
      source: {
        url: 'https://example.com/guide',
        title: 'Retry Stop',
        siteId: 'generic',
        extractedAt: '2026-12-01T00:00:00Z',
        scope: 'full',
      },
      stages: [],
      blocks: [{ id: 'b0', kind: 'paragraph', text: 'The dial bonus caps at 37% for 4 seconds.' }],
    }
    let callCount = 0
    let releaseSecond: (() => void) | undefined
    const run = vi.fn(
      async (
        messages: readonly { content: string }[],
        onDelta: (d: string) => void,
        signal: AbortSignal,
      ) => {
        callCount++
        if (callCount === 1) {
          const user = messages[1]?.content ?? ''
          const tokens = user.match(/⟦\d+⟧/g) ?? []
          const text = `<t id="b0">转盘加成上限为 ${tokens[0] ?? '37%'} 次，持续 ${tokens[1] ?? '4'} 秒。</t>`
          onDelta(text)
          return { finishReason: 'stop' as const, usage: { prompt: 10, completion: 10 } }
        }
        await new Promise<void>((resolve, reject) => {
          releaseSecond = resolve
          signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
        })
        return { finishReason: 'stop' as const, usage: null }
      },
    )
    let ctrl!: ReturnType<typeof createController>
    const view = createReadingView(
      document,
      {
        onStage: (id) => void ctrl.selectStage(id),
        onRetryBlock: (id) => void ctrl.retryBlock(id),
        onStop: () => ctrl.stop(),
        onReload: () => void ctrl.start(),
        onSettings: () => {},
        onScope: (s) => void ctrl.start(s),
        onSelection: (ids) => void ctrl.preview(ids),
        onBegin: () => void ctrl.begin(),
        onMode: (m) => void ctrl.setMode(m),
        onLocate: (id) => void ctrl.locate(id),
        onRestore: () => void ctrl.restore(),
        onIntroSeen: () => {},
      },
      '0.13.0',
    )
    document.body.append(view.root)
    ctrl = createController({
      view,
      extract: async () => ({ ok: true, doc }),
      dictionary: async () => dict,
      stats: {
        hash: 's',
        ruleVersion: '1',
        resolve: () => ({ status: 'unmatched', text: null, candidates: [] }),
      },
      engine: async () => ({
        provider: 'deepseek',
        host: 'api.deepseek.com',
        model: 'deepseek-chat',
        params: 'p',
        costText: () => '¥0.01',
        runner: { run },
      }),
      store: createMemoryStore({ capacityBytes: 1e7, now: () => 1 }),
      prefs: async () => DEFAULT_PREFS,
      random: () => 'tok',
    })
    await ctrl.start()
    await ctrl.begin()
    const jump = must(document.querySelector<HTMLButtonElement>('.guide-doubt-jump'), 'jump')
    const retry = must(document.querySelector<HTMLButtonElement>('.retry-block'), 'retry')
    expect(jump.hidden).toBe(false)
    expect(jump.textContent).toBe('待核对 1 段 ↓')
    expect(retry.hidden).toBe(false)

    // 发起单段重译后立即停止
    const retryPromise = ctrl.retryBlock('b0')
    await vi.waitFor(() => expect(releaseSecond).toBeTypeOf('function'))
    ctrl.stop()
    await retryPromise
    // 原译文、待核对直达按钮与单段重试入口全部恢复一致
    expect(jump.hidden).toBe(false)
    expect(jump.textContent).toBe('待核对 1 段 ↓')
    expect(retry.hidden).toBe(false)
    expect(document.querySelector('[data-id="b0"] .dst')?.textContent).toContain('37% 次')
  })

  it('B6 & B7：HTML <br> 换行触发多行旁注布局，且高亮只标疑点涉及的 37%，不误标已一致的 4 秒', async () => {
    const blocks: GuideDocument['blocks'] = [
      {
        id: 'br',
        kind: 'paragraph',
        text: 'Maintain 30% more damage. Use 4 stacks.',
        breaks: [26],
      },
      {
        id: 'exact',
        kind: 'paragraph',
        text: 'The dial bonus caps at 37% for 4 seconds.',
      },
    ]
    const prepared = await prepareGuideBlocks(blocks, matcher, {
      hash: 's',
      ruleVersion: '1',
      resolve: () => ({ status: 'unmatched', text: null, candidates: [] }),
    })
    const v = createReadingView(document, readingHandlers(), '0.13.0')
    document.body.append(v.root)
    v.showDocument(
      {
        version: 1,
        game: 'poe2',
        targetLocale: 'zh-CN',
        source: {
          url: 'https://example.com/guide',
          title: 'Breaks & Precision',
          siteId: 'generic',
          extractedAt: '2026-12-01T00:00:00Z',
          scope: 'full',
        },
        stages: [],
        blocks,
      },
      prepared,
      null,
    )
    document.querySelector<HTMLButtonElement>('.reading-mode [data-mode="sidebar"]')?.click()
    v.setTranslation('br', '保持 30% 提高伤害。保持 4 层。', 'engine', [
      { kind: 'modifier', detail: '应出现：额外' },
    ])
    v.setTranslation('exact', '转盘加成上限为 37% 次，持续 4 秒。', 'engine', [
      { kind: 'number-unit', detail: '请核对 37% 是否被译成了次数。' },
    ])

    // B6: 含 breaks 的短串进入 margin 模式并显示展开原文按钮
    const brNode = must(document.querySelector<HTMLElement>('[data-id="br"]'), 'br')
    expect(brNode.dataset.doubtLayout).toBe('margin')
    expect(brNode.querySelector('.doubt-src-toggle')).not.toBeNull()

    // B7: 只标 37% 与 37% 次，绝不误标已一致的 4 seconds / 4 秒
    const exactNode = must(document.querySelector<HTMLElement>('[data-id="exact"]'), 'exact')
    expect(
      [...exactNode.querySelectorAll('.src mark.doubt-diff')].map((m) => m.textContent),
    ).toEqual(['37%'])
    expect(
      [...exactNode.querySelectorAll('.dst mark.doubt-diff')].map((m) => m.textContent),
    ).toEqual(['37% 次'])
  })

  it('B8 & B9：原文旁对照疑点跳转也滚回段首；减动效下网页定位使用 behavior: instant', () => {
    const v = createReadingView(document, readingHandlers(), '0.13.0')
    document.body.append(v.root)
    const doc: GuideDocument = {
      version: 1,
      game: 'poe2',
      targetLocale: 'zh-CN',
      source: {
        url: 'https://example.com/guide',
        title: 'Inline Jump',
        siteId: 'generic',
        extractedAt: '2026-12-01T00:00:00Z',
        scope: 'full',
      },
      stages: [],
      blocks: [
        { id: 'b0', kind: 'paragraph', text: 'First 10%.' },
        { id: 'b1', kind: 'paragraph', text: 'Second 37%.' },
      ],
    }
    v.showDocument(
      doc,
      doc.blocks.map((b) => prepareBlock(b, matcher)),
      null,
    )
    // 默认即 inline 模式
    v.setTranslation('b0', '第一段 10% 次。', 'engine', [
      { kind: 'number-unit', detail: '请核对 10% 是否被译成了次数。' },
    ])
    v.setTranslation('b1', '第二段 37% 次。', 'engine', [
      { kind: 'number-unit', detail: '请核对 37% 是否被译成了次数。' },
    ])
    const scrollSpy = vi.fn()
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    const jump = must(document.querySelector<HTMLButtonElement>('.guide-doubt-jump'), 'jump')
    HTMLElement.prototype.scrollIntoView = scrollSpy
    jump.click()
    jump.click()
    expect(scrollSpy).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' })

    // B9: 宿主页定位在 reduced motion 下必须显式传 instant（压过网页 html { scroll-behavior: smooth }）
    document.body.innerHTML = '<main><p id="target">Cast Contagion for endgame damage.</p></main>'
    const p = must(document.querySelector<HTMLElement>('#target'), 'target')
    const pageScroll = vi.fn()
    p.scrollIntoView = pageScroll
    const session = createPageSession(document, {
      href: 'https://example.com/guide',
      hostname: 'example.com',
      pathname: '/guide',
    })
    const readRes = session.read({ scope: 'full' })
    expect(readRes.ok).toBe(true)
    if (readRes.ok && readRes.doc.source.snapshotId && readRes.doc.blocks[0]) {
      session.locate(readRes.doc.source.snapshotId, readRes.doc.blocks[0].id)
      expect(pageScroll).toHaveBeenCalledWith({ block: 'center', behavior: 'instant' })
    }
  })

  it('B10：浅色与深色划词轻盈浮窗交互边界与正文对底色均满足 ≥3:1 / ≥4.5:1 硬门槛', () => {
    const bubbleSource = readFileSync('apps/poe2-extension/src/selection/bubble.ts', 'utf8')
    expect(bubbleSource).toContain('--border-strong: #8a6a34')
    expect(bubbleSource).toContain('--pressed-border: #8a6424')
    expect(bubbleSource).toContain('--border-strong: #9e7738')
    expect(contrastRatio('#8a6a34', '#f4efe3')).toBeGreaterThanOrEqual(3)
    expect(contrastRatio('#8a6424', '#ffffff')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio('#1b1917', '#ffffff')).toBeGreaterThanOrEqual(12)
    expect(contrastRatio('#655f56', '#ffffff')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio('#9e7738', '#1d1c1b')).toBeGreaterThanOrEqual(3)
    expect(contrastRatio('#ebe5d8', '#1d1c1b')).toBeGreaterThanOrEqual(12)
    expect(contrastRatio('#a59e92', '#1d1c1b')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio('#cc9e4f', '#272c38')).toBeGreaterThanOrEqual(3)
  })

  it('R2-1 & R2-2：行内术语不设重叠纵内边距；点禁用按钮与 BODY 上按 Esc 均关闭卡片并还焦', () => {
    const guideCss = readFileSync('apps/poe2-extension/src/guide/guide.css', 'utf8')
    expect(guideCss).not.toMatch(/\.src\s+\.term\s*\{[^}]*padding-block/)
    expect(guideCss).not.toMatch(/\.dst\s+\.poe2-term\s*\{[^}]*padding-block/)

    const v = createReadingView(document, readingHandlers(), '0.13.0')
    document.body.append(v.root)
    const doc: GuideDocument = {
      version: 1,
      game: 'poe2',
      targetLocale: 'zh-CN',
      source: {
        url: 'https://example.com/guide',
        title: 'Disabled Focus Test',
        siteId: 'generic',
        extractedAt: '2026-12-01T00:00:00Z',
        scope: 'full',
      },
      stages: [],
      blocks: [{ id: 'b0', kind: 'paragraph', text: 'Cast Contagion now.' }],
    }
    v.showDocument(
      doc,
      doc.blocks.map((b) => prepareBlock(b, matcher)),
      null,
    )
    const term = must(document.querySelector<HTMLElement>('.src .term'), 'src term')
    term.click()
    expect(document.querySelector('.term-card')).not.toBeNull()

    // 点击卡片外禁用按钮（翻译完成按钮）关闭卡片并归还焦点到触发术语
    const disabledBegin = must(document.querySelector<HTMLButtonElement>('.guide-begin'), 'begin')
    disabledBegin.disabled = true
    disabledBegin.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, cancelable: true }),
    )
    expect(document.querySelector('.term-card')).toBeNull()
    expect(document.activeElement).toBe(term)

    // 即使焦点落在 BODY 上，document 级 Escape 依然能关闭卡片并归还焦点
    term.click()
    expect(document.querySelector('.term-card')).not.toBeNull()
    document.body.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelector('.term-card')).toBeNull()
    expect(document.activeElement).toBe(term)
  })

  it('R2-3：单段重译进入 pending 等待期立即清除旧“已复制译文”反馈', async () => {
    const v = createReadingView(document, readingHandlers(), '0.13.0')
    document.body.append(v.root)
    const doc: GuideDocument = {
      version: 1,
      game: 'poe2',
      targetLocale: 'zh-CN',
      source: {
        url: 'https://example.com/guide',
        title: 'Pending Copy Reset',
        siteId: 'generic',
        extractedAt: '2026-12-01T00:00:00Z',
        scope: 'full',
      },
      stages: [],
      blocks: [{ id: 'b0', kind: 'paragraph', text: 'Cast Contagion.' }],
    }
    v.showDocument(
      doc,
      doc.blocks.map((b) => prepareBlock(b, matcher)),
      null,
    )
    v.setTranslation('b0', '施放瘟疫。', 'engine', [])
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    })
    const copyBtn = must(document.querySelector<HTMLButtonElement>('.copy-block'), 'copy-block')
    copyBtn.click()
    await vi.waitFor(() => expect(copyBtn.getAttribute('aria-label')).toBe('已复制译文'))
    expect(document.querySelector('.copy-feedback')?.textContent).toBe('已复制译文。')

    v.setBlockState('b0', 'pending', '翻译中…')
    expect(copyBtn.getAttribute('aria-label')).toBe('复制译文')
    expect(document.querySelector('.copy-feedback')?.textContent).toBe('')
  })

  it('R2-4：已完成段 A 排在另一段 B 重译之后，B 完成后 A 立即发出重译请求，不卡死在排队中', async () => {
    const doc: GuideDocument = {
      version: 1,
      game: 'poe2',
      targetLocale: 'zh-CN',
      source: {
        url: 'https://example.com/guide',
        title: 'Queued Completed Retry',
        siteId: 'generic',
        extractedAt: '2026-12-01T00:00:00Z',
        scope: 'full',
      },
      stages: [],
      blocks: [
        { id: 'a', kind: 'paragraph', text: 'First bonus is 37%.' },
        { id: 'b', kind: 'paragraph', text: 'Second bonus is 25%.' },
      ],
    }
    let releaseB: (() => void) | undefined
    const requestedIds: string[] = []
    const run = vi.fn(
      async (messages: readonly { content: string }[], onDelta: (d: string) => void) => {
        const user = messages[1]?.content ?? ''
        const segs = [...user.matchAll(/<s id="([^"]+)">([\s\S]*?)<\/s>/g)].map((m) => ({
          id: m[1] as string,
          tok: m[2]?.match(/⟦\d+⟧/)?.[0] ?? '',
        }))
        requestedIds.push(segs.map((s) => s.id).join(','))
        if (requestedIds.length === 1) {
          for (const { id, tok } of segs) onDelta(`<t id="${id}">初译 ${tok} 次。</t>`)
          return { finishReason: 'stop' as const, usage: { prompt: 10, completion: 10 } }
        }
        if (segs.some((s) => s.id === 'b')) {
          await new Promise<void>((resolve) => {
            releaseB = resolve
          })
          const tok = segs.find((s) => s.id === 'b')?.tok ?? ''
          onDelta(`<t id="b">重译 ${tok}。</t>`)
          return { finishReason: 'stop' as const, usage: { prompt: 5, completion: 5 } }
        }
        const tok = segs.find((s) => s.id === 'a')?.tok ?? ''
        onDelta(`<t id="a">重译 ${tok}。</t>`)
        return { finishReason: 'stop' as const, usage: { prompt: 5, completion: 5 } }
      },
    )
    let ctrl!: ReturnType<typeof createController>
    const view = createReadingView(
      document,
      {
        onStage: (id) => void ctrl.selectStage(id),
        onRetryBlock: (id) => void ctrl.retryBlock(id),
        onStop: () => ctrl.stop(),
        onReload: () => void ctrl.start(),
        onSettings: () => {},
        onScope: (s) => void ctrl.start(s),
        onSelection: (ids) => void ctrl.preview(ids),
        onBegin: () => void ctrl.begin(),
        onMode: (m) => void ctrl.setMode(m),
        onLocate: (id) => void ctrl.locate(id),
        onRestore: () => void ctrl.restore(),
        onIntroSeen: () => {},
      },
      '0.13.0',
    )
    document.body.append(view.root)
    ctrl = createController({
      view,
      extract: async () => ({ ok: true, doc }),
      dictionary: async () => dict,
      stats: {
        hash: 's',
        ruleVersion: '1',
        resolve: () => ({ status: 'unmatched', text: null, candidates: [] }),
      },
      engine: async () => ({
        provider: 'deepseek',
        host: 'api.deepseek.com',
        model: 'deepseek-chat',
        params: 'p',
        costText: () => '¥0.01',
        runner: { run },
      }),
      store: createMemoryStore({ capacityBytes: 1e7, now: () => 1 }),
      prefs: async () => DEFAULT_PREFS,
      random: () => 'tok',
    })
    await ctrl.start()
    await ctrl.begin()
    const retryB = ctrl.retryBlock('b')
    await vi.waitFor(() => expect(releaseB).toBeTypeOf('function'))
    const retryA = ctrl.retryBlock('a')
    expect(document.querySelector('[data-id="a"]')?.getAttribute('data-state')).toBe('pending')
    releaseB?.()
    await Promise.all([retryB, retryA])
    expect(requestedIds).toEqual(['a,b', 'b', 'a'])
    expect(document.querySelector('[data-id="a"]')?.getAttribute('data-state')).toBe('complete')
    expect(document.querySelector('[data-id="a"] .dst')?.textContent).toContain('重译 37%')
  })

  it('R2-5：旧重试预检停落后迅速发起新重试再停止，旧 finally 不污染 done，原译文与重试入口完整恢复', async () => {
    const doc: GuideDocument = {
      version: 1,
      game: 'poe2',
      targetLocale: 'zh-CN',
      source: {
        url: 'https://example.com/guide',
        title: 'Stale Preflight Retry Race',
        siteId: 'generic',
        extractedAt: '2026-12-01T00:00:00Z',
        scope: 'full',
      },
      stages: [],
      blocks: [{ id: 'b0', kind: 'paragraph', text: 'The dial bonus caps at 37%.' }],
    }
    let prefsCall = 0
    let releaseStalePrefs: (() => void) | undefined
    let secondRunStarted = false
    const prefs = vi.fn(async () => {
      prefsCall++
      if (prefsCall === 2) {
        await new Promise<void>((resolve) => {
          releaseStalePrefs = resolve
        })
      }
      return DEFAULT_PREFS
    })
    let runCall = 0
    const run = vi.fn(
      async (
        messages: readonly { content: string }[],
        onDelta: (d: string) => void,
        signal: AbortSignal,
      ) => {
        runCall++
        if (runCall === 1) {
          const tok = messages[1]?.content.match(/⟦\d+⟧/)?.[0] ?? '37%'
          onDelta(`<t id="b0">转盘上限 ${tok} 次。</t>`)
          return { finishReason: 'stop' as const, usage: { prompt: 10, completion: 10 } }
        }
        secondRunStarted = true
        await new Promise<void>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
        })
        return { finishReason: 'stop' as const, usage: null }
      },
    )
    let ctrl!: ReturnType<typeof createController>
    const view = createReadingView(
      document,
      {
        onStage: (id) => void ctrl.selectStage(id),
        onRetryBlock: (id) => void ctrl.retryBlock(id),
        onStop: () => ctrl.stop(),
        onReload: () => void ctrl.start(),
        onSettings: () => {},
        onScope: (s) => void ctrl.start(s),
        onSelection: (ids) => void ctrl.preview(ids),
        onBegin: () => void ctrl.begin(),
        onMode: (m) => void ctrl.setMode(m),
        onLocate: (id) => void ctrl.locate(id),
        onRestore: () => void ctrl.restore(),
        onIntroSeen: () => {},
      },
      '0.13.0',
    )
    document.body.append(view.root)
    ctrl = createController({
      view,
      extract: async () => ({ ok: true, doc }),
      dictionary: async () => dict,
      stats: {
        hash: 's',
        ruleVersion: '1',
        resolve: () => ({ status: 'unmatched', text: null, candidates: [] }),
      },
      engine: async () => ({
        provider: 'deepseek',
        host: 'api.deepseek.com',
        model: 'deepseek-chat',
        params: 'p',
        costText: () => '¥0.01',
        runner: { run },
      }),
      store: createMemoryStore({ capacityBytes: 1e7, now: () => 1 }),
      prefs,
      random: () => 'tok',
    })
    await ctrl.start()
    await ctrl.begin()
    // 第一次重试在 prefs 预检期间被停止
    const retry1 = ctrl.retryBlock('b0')
    await vi.waitFor(() => expect(releaseStalePrefs).toBeTypeOf('function'))
    ctrl.stop()
    // 立即发起第二次重试并进入网络请求中
    const retry2 = ctrl.retryBlock('b0')
    await vi.waitFor(() => expect(secondRunStarted).toBe(true))
    // 此时旧预检返回并执行 retry1 的 finally，随后停止 retry2
    releaseStalePrefs?.()
    await retry1
    ctrl.stop()
    await retry2

    const block = must(document.querySelector<HTMLElement>('[data-id="b0"]'), 'b0')
    const jump = must(document.querySelector<HTMLButtonElement>('.guide-doubt-jump'), 'jump')
    const retryBtn = must(document.querySelector<HTMLButtonElement>('.retry-block'), 'retry')
    expect(block.dataset.state).toBe('complete')
    expect(jump.hidden).toBe(false)
    expect(jump.textContent).toBe('待核对 1 段 ↓')
    expect(retryBtn.hidden).toBe(false)
  })

  it('R2-6 & R2-A1：百分数变体（空格/全角/无前导零/千分位）精准高亮且译文到达不打断已打开的原文术语卡', () => {
    const v = createReadingView(document, readingHandlers(), '0.13.0')
    document.body.append(v.root)
    const blocks: GuideDocument['blocks'] = [
      { id: 'sp', kind: 'paragraph', text: 'Cap at 37 % for 4 seconds.' },
      { id: 'fw', kind: 'paragraph', text: 'Cap at 37％ for 4 seconds.' },
      { id: 'dot', kind: 'paragraph', text: 'Cap at .5% for 4 seconds.' },
      { id: 'sep', kind: 'paragraph', text: 'Cap at 1,250% for 4 seconds.' },
      { id: 'src', kind: 'paragraph', text: 'Cast Contagion for endgame damage.' },
    ]
    const doc: GuideDocument = {
      version: 1,
      game: 'poe2',
      targetLocale: 'zh-CN',
      source: {
        url: 'https://example.com/guide',
        title: 'Percent Variants & Source Card',
        siteId: 'generic',
        extractedAt: '2026-12-01T00:00:00Z',
        scope: 'full',
      },
      stages: [],
      blocks,
    }
    v.showDocument(
      doc,
      blocks.map((b) => prepareBlock(b, matcher)),
      null,
    )
    document.querySelector<HTMLButtonElement>('.reading-mode [data-mode="sidebar"]')?.click()

    // 打开原文 Contagion 术语卡后，异步 pending 与普通译文到达不打断该卡片
    const srcTerm = must(document.querySelector<HTMLElement>('[data-id="src"] .src .term'), 'term')
    srcTerm.click()
    expect(document.querySelector('.term-card .term-card__zh')?.textContent).toBe('瘟疫')
    v.setBlockState('src', 'pending', '翻译中…')
    expect(document.querySelector('.term-card .term-card__zh')?.textContent).toBe('瘟疫')
    v.setTranslation('src', '施放瘟疫造成终局伤害。', 'engine', [])
    expect(document.querySelector('.term-card .term-card__zh')?.textContent).toBe('瘟疫')

    // 四种合法百分数变体在原译双栏精准高亮，且不误标 4 seconds / 4 秒、不拆碎 1,250%
    const cases: [string, string, string, string, string][] = [
      ['sp', '上限为 37 % 次，持续 4 秒。', '请核对 37% 是否被译成了次数。', '37 %', '37 % 次'],
      ['fw', '上限为 37％ 次，持续 4 秒。', '请核对 37% 是否被译成了次数。', '37％', '37％ 次'],
      ['dot', '上限为 .5% 次，持续 4 秒。', '请核对 .5% 是否被译成了次数。', '.5%', '.5% 次'],
      [
        'sep',
        '上限为 1,250% 次，持续 4 秒。',
        '请核对 1,250% 是否被译成了次数。',
        '1,250%',
        '1,250% 次',
      ],
    ]
    for (const [id, dst, detail, srcMark, dstMark] of cases) {
      v.setTranslation(id, dst, 'engine', [{ kind: 'number-unit', detail }])
      const node = must(document.querySelector<HTMLElement>(`[data-id="${id}"]`), id)
      expect([...node.querySelectorAll('.src mark.doubt-diff')].map((m) => m.textContent)).toEqual([
        srcMark,
      ])
      expect([...node.querySelectorAll('.dst mark.doubt-diff')].map((m) => m.textContent)).toEqual([
        dstMark,
      ])
    }
  })

  it('R3-1 & R3-2：剪贴板拒绝后卡内按下/失焦不关闭卡片；紧邻英文逗号与句号的涉疑数值正常高亮，不误匹配千分位片段', async () => {
    const v = createReadingView(document, readingHandlers(), '0.13.0')
    document.body.append(v.root)
    const blocks: GuideDocument['blocks'] = [
      { id: 'c0', kind: 'paragraph', text: 'Cast Contagion now.' },
      { id: 'comma', kind: 'paragraph', text: 'At level 37, wait for 4 seconds.' },
      {
        id: 'list',
        kind: 'paragraph',
        text: 'The dial offers two caps (5%,37%) for 4 seconds.',
      },
      { id: 'dotend', kind: 'paragraph', text: 'At level 37.' },
      { id: 'big', kind: 'paragraph', text: 'Avoid 21,250% but check 250%.' },
    ]
    const doc: GuideDocument = {
      version: 1,
      game: 'poe2',
      targetLocale: 'zh-CN',
      source: {
        url: 'https://example.com/guide',
        title: 'R3 Manual Select & Comma Boundary',
        siteId: 'generic',
        extractedAt: '2026-12-01T00:00:00Z',
        scope: 'full',
      },
      stages: [],
      blocks,
    }
    v.showDocument(
      doc,
      blocks.map((b) => prepareBlock(b, matcher)),
      null,
    )
    document.querySelector<HTMLButtonElement>('.reading-mode [data-mode="sidebar"]')?.click()

    // R3-1: 复制被拒后，在卡片内按下鼠标并经历微任务后的 mousedown/focusout，卡片仍保持打开
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')),
      },
    })
    const term = must(document.querySelector<HTMLElement>('[data-id="c0"] .src .term'), 'term')
    term.click()
    const copyBtn = must(document.querySelector<HTMLButtonElement>('.term-card__copy'), 'copy')
    copyBtn.click()
    await vi.waitFor(() =>
      expect(document.querySelector<HTMLElement>('.term-card__manual')?.hidden).toBe(false),
    )
    const selectable = must(
      document.querySelector<HTMLElement>('.term-card__selectable'),
      'selectable',
    )
    const card = must(document.querySelector<HTMLElement>('.term-card'), 'card')
    selectable.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    await Promise.resolve()
    selectable.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    copyBtn.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
    await Promise.resolve()
    expect(document.querySelector('.term-card')).toBe(card)
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))

    // R3-2: 紧邻逗号/句号的数值正常高亮，不误标 4 秒，不把 21,250% 拆成 250%
    v.setTranslation('comma', '在 37 级等待 4 秒，等级仍为 37。', 'engine', [
      { kind: 'number-mismatch', detail: '译文重复了原文数字：37' },
    ])
    expect(
      [...document.querySelectorAll('[data-id="comma"] .src mark.doubt-diff')].map(
        (m) => m.textContent,
      ),
    ).toEqual(['37'])
    expect(
      [...document.querySelectorAll('[data-id="comma"] .dst mark.doubt-diff')].map(
        (m) => m.textContent,
      ),
    ).toEqual(['37', '37'])

    v.setTranslation('list', '两档是 5%,37% 次，持续 4 秒。', 'engine', [
      { kind: 'number-unit', detail: '请核对 37% 是否被译成了次数。' },
    ])
    expect(
      [...document.querySelectorAll('[data-id="list"] .src mark.doubt-diff')].map(
        (m) => m.textContent,
      ),
    ).toEqual(['37%'])
    expect(
      [...document.querySelectorAll('[data-id="list"] .dst mark.doubt-diff')].map(
        (m) => m.textContent,
      ),
    ).toEqual(['37% 次'])

    v.setTranslation('dotend', '37 级与 37 级。', 'engine', [
      { kind: 'number-mismatch', detail: '译文重复了原文数字：37' },
    ])
    expect(
      [...document.querySelectorAll('[data-id="dotend"] .src mark.doubt-diff')].map(
        (m) => m.textContent,
      ),
    ).toEqual(['37'])

    v.setTranslation('big', '避开 21,250%，核对 250% 次。', 'engine', [
      { kind: 'number-unit', detail: '请核对 250% 是否被译成了次数。' },
    ])
    expect(
      [...document.querySelectorAll('[data-id="big"] .src mark.doubt-diff')].map(
        (m) => m.textContent,
      ),
    ).toEqual(['250%'])
    expect(
      [...document.querySelectorAll('[data-id="big"] .dst mark.doubt-diff')].map(
        (m) => m.textContent,
      ),
    ).toEqual(['250% 次'])
  })
})
