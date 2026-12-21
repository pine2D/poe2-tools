import { readFileSync } from 'node:fs'
import { createLexicon } from '@poe2-tools/l10n-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { contrastRatio } from '../../../packages/ui-theme/src/testing/contrast'
import { attachSearch, highlightEnDiff } from '../src/content/search-controller'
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

describe('划词卡视觉与复制顺序', () => {
  it('划词卡不含位图，浮标可触控，过期的复制失败不覆盖新结果', async () => {
    const bubbleSource = readFileSync('apps/poe2-extension/src/selection/bubble.ts', 'utf8')
    expect(bubbleSource).not.toMatch(/url\(/i)
    expect(bubbleSource).toContain('linear-gradient(113deg,#27221b,#161412)')
    expect(bubbleSource).toContain('width:32px;height:32px')
    expect(bubbleSource).toMatch(
      /@media\s*\(pointer:\s*coarse\)[^}]*min-height:44px;min-width:44px/,
    )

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

it('A1：仅差标点符号（Weight vs Weight %）仍能标出差异符号', () => {
  const res = highlightEnDiff(['Weight', 'Weight %'])
  expect(res.map((parts) => parts.map((p) => p.text).join(''))).toEqual(['Weight', 'Weight %'])
  expect(res[1]?.filter((p) => p.diff).map((p) => p.text)).toEqual(['%'])
})

it('B10：取划词卡渐变较亮端，核对交互边界、正文和按下态的对比度', () => {
  const css = readFileSync('apps/poe2-extension/src/selection/bubble.ts', 'utf8')
  const surface = '#27221b'
  expect(css).toContain(`linear-gradient(113deg,${surface}`)
  for (const [rule, ratio] of [
    ['--ink:#f3eadc', 12],
    ['--dim:#c6baa8', 4.5],
    ['--gold:#ebc785', 4.5],
    ['border-color:#ae8b51', 3],
    ['border:1px solid #8d704a', 3],
    ['outline:2px solid #ffda92', 3],
  ] as const) {
    expect(css).toContain(rule)
    expect(contrastRatio(rule.slice(-7), surface)).toBeGreaterThanOrEqual(ratio)
  }
  expect(css).toContain('background:#594325;color:#ffe499')
  expect(contrastRatio('#ffe499', '#594325')).toBeGreaterThanOrEqual(4.5)
})
