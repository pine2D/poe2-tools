// 锻铁展台（Obsidian Forge）令牌与对比度门禁：令牌全集、取值与对比度都由本测试固定
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { blend, contrastRatio } from './testing/contrast'
import { parseRules, rootTokens } from './testing/css'
import { FORGE_COLORS, NAMEPLATE_VARIANTS, TAB_COLORS } from './testing/gate'

const css = readFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), 'utf8')
const { count, tokens } = rootTokens(css)

// 锻铁展台令牌契约（含向后兼容别名、暖黑曜底盘与锻铁语义表面/四级边框/按钮斜切令牌，共 119 项）
const EXPECTED: Record<string, string> = {
  '--abyss': '#050505',
  '--label': '#fff6e0',
  '--plaque-bg': '#080807',
  '--plaque-ink': '#fbf0cf',
  '--steel': '#aa2e25',
  '--steel-hi': '#c2372c',
  '--steel-edge': '#684d23',
  '--crimson-top': '#aa2e25',
  '--crimson-bot': '#580f0c',
  '--crimson-hover-top': '#c2372c',
  '--crimson-hover-bot': '#6c1410',
  '--tab-start': '#4b3616',
  '--tab-end': '#24190a',
  '--page': '#0b0a0a',
  '--bg': '#121110',
  '--bg-2': '#161514',
  '--surface': '#181716',
  '--raised': '#22201e',
  '--raised-2': '#2b2825',
  '--frame-bg': '#121110',
  '--well': '#080807',
  '--card': '#181716',
  '--item-bg': '#050404',
  '--bar': '#0b0a0a',
  '--miss-bg': 'rgba(242,143,185,0.08)',
  '--line': '#2a2826',
  '--line-2': '#3e3b37',
  '--control-edge': '#666159',
  '--bevel-top': '#8a8276',
  '--bevel-bot': '#262421',
  '--action-edge': '#e4bf6c',
  '--metal-line': '#635d54',
  '--metal-edge': '#403c36',
  '--metal-bright': '#cc9e4f',
  '--btn-iron-1': '#322f2b',
  '--btn-iron-2': '#23211e',
  '--btn-iron-3': '#181715',
  '--btn-iron-4': '#1f1d1b',
  '--btn-iron-hover-1': '#413a31',
  '--btn-iron-hover-2': '#2c2722',
  '--btn-iron-hover-3': '#201c19',
  '--hover-edge': '#c89a48',
  '--hover-bevel-top': '#f3d58c',
  '--hover-bevel-bot': '#5e4219',
  '--card-edge': '#302d29',
  '--card-top-edge': '#48433c',
  '--well-edge': '#2b2926',
  '--well-top-edge': '#171615',
  '--well-bot-edge': '#3d362c',
  '--tab-idle-start': '#252320',
  '--tab-idle-end': '#161513',
  '--ink': '#e7decb',
  '--ink-2': '#b8b2a6',
  '--ink-3': '#979287',
  '--gold-dim': '#684d23',
  '--bronze-lo': '#9e7738',
  '--bronze': '#cc9e4f',
  '--bronze-hi': '#efd085',
  '--gold': '#efd085',
  '--gold-bright': '#efd085',
  '--gold-pale': '#fbf0cf',
  '--title-gold': '#f8eed8',
  '--mod': '#9698ff',
  '--mod-hi': '#a5a7ff',
  '--mod-num-zh': '#dcdcff',
  '--mod-fractured': '#ecc472',
  '--mod-crafted': '#7cc4ff',
  '--mod-desecrated': '#6ce09e',
  '--prop': '#b8b2a6',
  '--val': '#e2e2e2',
  '--unique': '#e48b48',
  '--normal-item': '#e8e3d8',
  '--passive': '#e6c667',
  '--rarity-magic': '#8888ff',
  '--rarity-rare': '#f6e776',
  '--unique-name': '#e48b48',
  '--unique-name-2': '#e7a070',
  '--unique-edge': '#af6025',
  '--gem': '#49c9bd',
  '--gem-en': '#8cc5c1',
  '--ok': '#7cd48e',
  '--caution': '#f0b95b',
  '--miss': '#f28fb9',
  '--danger': '#f47e6e',
  '--danger-bg': '#5a1d17',
  '--danger-edge': '#c06052',
  '--danger-ink': '#ffd9d2',
  '--focus': '#efd085',
  '--focus-ring': '2px solid var(--focus)',
  '--selection-bg': '#efd085',
  '--selection-fg': '#0b0a0a',
  '--mk-red': '#e8695c',
  '--mk-orange': '#e0904a',
  '--mk-yellow': '#e6d45a',
  '--mk-green': '#6fcf5e',
  '--mk-blue': '#8888ff',
  '--mk-indigo': '#a79bff',
  '--mk-violet': '#d79be8',
  '--mk-black': '#a1aab7',
  '--mk-white': '#ede6d6',
  '--mk-grey': '#9a9280',
  '--mk-bronze': '#c9a46a',
  '--mk-silver': '#c8c8c8',
  '--mk-gold': '#e6e066',
  '--mk-unique': '#c87b3a',
  '--gem-1': '#fff0c8',
  '--gem-2': '#e3a24a',
  '--gem-3': '#7a3d0c',
  '--gem-4': '#b36a22',
  '--pt-serif': '"PoE2 Serif SC", "Noto Serif SC", "Source Han Serif SC", serif',
  '--pt-serif-tc':
    '"PoE2 Serif TC", "PoE2 Serif SC", "Noto Serif TC", "Source Han Serif TC", serif',
  '--pt-cinzel': '"PoE2 Cinzel", "Cinzel", "PoE2 Serif SC", serif',
  '--font-zh-cn':
    'system-ui, "Segoe UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif',
  '--font-zh-tw':
    'system-ui, "Segoe UI", "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif',
  '--font-code': 'ui-monospace, "Cascadia Mono", Consolas, monospace',
  '--ease-out': 'cubic-bezier(0.23, 1, 0.32, 1)',
  '--dur-enter': '180ms',
  '--dur-exit': '140ms',
  '--dur-fast': '140ms',
}

function norm(value: string): string {
  return value
    .replace(/\s+/g, '')
    .toLowerCase()
    .replace(/(^|[^0-9])\.(\d)/g, '$10.$2')
}

function token(name: string): string {
  const value = tokens.get(name)
  if (value === undefined) throw new Error(`tokens.css 缺少 ${name}`)
  return value
}

const SURFACES = [
  '--abyss',
  '--page',
  '--bg',
  '--bg-2',
  '--surface',
  '--raised',
  '--raised-2',
  '--frame-bg',
  '--well',
  '--card',
  '--item-bg',
  '--bar',
]
const TEXT = [
  '--ink',
  '--ink-2',
  '--ink-3',
  '--gold',
  '--gold-bright',
  '--gold-pale',
  '--title-gold',
  '--label',
  '--ok',
  '--caution',
  '--miss',
  '--danger',
  '--mod',
  '--mod-hi',
  '--mod-fractured',
  '--mod-crafted',
  '--mod-desecrated',
  '--prop',
  '--unique',
  '--unique-name',
  '--gem',
]

describe('令牌结构（锻铁展台 DESIGN.md）', () => {
  it('只有一个 :root 块，没有主题变体', () => {
    expect(count).toBe(1)
    expect(css).not.toContain('[data-theme')
    expect(css).not.toContain('prefers-color-scheme')
    const root = parseRules(css).find((rule) => rule.selectors.includes(':root'))
    expect(root?.declarations.get('color-scheme')).toBe('dark')
  })

  it('令牌集合与取值等于锻铁展台 119 项（尺寸阶梯 --fs-* / --sp-* 由 scale.test.ts 核对）', () => {
    const contract = [...tokens.keys()].filter((name) => !/^--(fs|sp)-/.test(name))
    expect([...contract].sort()).toEqual(Object.keys(EXPECTED).sort())
    expect(contract).toHaveLength(119)
    for (const [name, value] of Object.entries(EXPECTED)) {
      expect(norm(token(name)), name).toBe(norm(value))
    }
  })

  it('黑曜暗面与锻铁线条材质保持中性偏暖零冷蓝偏（R ≥ B；不影响游戏语义色），并与根 DESIGN.md 色板同步', () => {
    const materialTokens = [
      ...SURFACES,
      '--plaque-bg',
      '--selection-fg',
      '--line',
      '--line-2',
      '--control-edge',
      '--bevel-top',
      '--bevel-bot',
      '--metal-line',
      '--metal-edge',
      '--card-edge',
      '--card-top-edge',
      '--well-edge',
      '--well-top-edge',
      '--well-bot-edge',
      '--btn-iron-1',
      '--btn-iron-2',
      '--btn-iron-3',
      '--btn-iron-4',
      '--btn-iron-hover-1',
      '--btn-iron-hover-2',
      '--btn-iron-hover-3',
      '--tab-idle-start',
      '--tab-idle-end',
    ]
    for (const name of materialTokens) {
      const hex = token(name)
      expect(hex, name).toMatch(/^#[0-9a-f]{6}$/i)
      const n = Number.parseInt(hex.slice(1), 16)
      const r = (n >> 16) & 255
      const b = n & 255
      expect(r, `${name} (${hex}) 不得偏冷蓝`).toBeGreaterThanOrEqual(b)
    }
    // 解析根 DESIGN.md YAML frontmatter colors，校验与唯一生产令牌源 tokens.css 完全一致
    const designMd = readFileSync(
      fileURLToPath(new URL('../../../DESIGN.md', import.meta.url)),
      'utf8',
    )
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(designMd)?.[1] ?? ''
    const colorsBlock = /\ncolors:\r?\n((?: {2}[a-z0-9-]+:.*\r?\n)+)/i.exec(`\n${fm}`)?.[1] ?? ''
    const designColors = new Map<string, string>()
    for (const line of colorsBlock.split(/\r?\n/)) {
      const m = /^ {2}([a-z0-9-]+):\s*"(#[0-9a-f]{6})"/i.exec(line)
      if (m?.[1] && m[2]) designColors.set(m[1], m[2].toLowerCase())
    }
    expect(designColors.size).toBeGreaterThanOrEqual(35)
    const syncPairs: ReadonlyArray<[string, string]> = [
      ['abyss', '--abyss'],
      ['void', '--well'],
      ['page', '--page'],
      ['surface', '--bg'],
      ['panel', '--surface'],
      ['raised', '--raised'],
      ['hover', '--raised-2'],
      ['item', '--item-bg'],
      ['iron-line', '--line'],
      ['iron-edge', '--line-2'],
      ['iron-bevel', '--metal-line'],
      ['control-edge', '--control-edge'],
      ['bevel-top', '--bevel-top'],
      ['bevel-bot', '--bevel-bot'],
      ['card-edge', '--card-edge'],
      ['card-top-edge', '--card-top-edge'],
      ['well-edge', '--well-edge'],
      ['well-top-edge', '--well-top-edge'],
      ['well-bot-edge', '--well-bot-edge'],
      ['action-edge', '--action-edge'],
    ]
    for (const [key, cssVar] of syncPairs) {
      expect(designColors.get(key), `DESIGN.md colors.${key} 须等于 ${cssVar}`).toBe(
        token(cssVar).toLowerCase(),
      )
    }
  })

  it('标记色恰好 14 个；刻面变量只有 --gem-1..4 且为站点琥珀', () => {
    expect([...tokens.keys()].filter((name) => name.startsWith('--mk-'))).toHaveLength(14)
    expect([...tokens.keys()].filter((name) => /^--gem-\d+$/.test(name)).sort()).toEqual([
      '--gem-1',
      '--gem-2',
      '--gem-3',
      '--gem-4',
    ])
    expect(['--gem-1', '--gem-2', '--gem-3', '--gem-4'].map(token)).toEqual([
      '#fff0c8',
      '#e3a24a',
      '#7a3d0c',
      '#b36a22',
    ])
  })

  it('品牌白金芯与传奇橙两组预设只改刻面', () => {
    const rules = parseRules(css)
    const preset = (selector: string) =>
      Object.fromEntries(
        rules.find((rule) => rule.selectors.includes(selector))?.declarations ?? [],
      )
    expect(preset('.pt-attr-ext')).toEqual({
      '--gem-1': '#fffce8',
      '--gem-2': '#efd085',
      '--gem-3': '#9c6c22',
      '--gem-4': '#cf9d44',
    })
    expect(preset('.pt-attr-unique')).toEqual({
      '--gem-1': '#ffd8b5',
      '--gem-2': '#f07a2c',
      '--gem-3': '#6e2405',
      '--gem-4': '#b44f19',
    })
  })
})

describe('对比度门禁（DESIGN.md 锻铁展台）', () => {
  it('绯红主按钮文字对正常与悬停渐变全色标 ≥4.5:1；外边 --action-edge 对红顶与暗面均 ≥3:1', () => {
    for (const surface of [
      '--steel',
      '--steel-hi',
      '--crimson-top',
      '--crimson-bot',
      '--crimson-hover-top',
      '--crimson-hover-bot',
    ]) {
      expect(contrastRatio(token('--label'), token(surface)), surface).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(token('--action-edge'), token(surface)), surface).toBeGreaterThanOrEqual(
        3,
      )
    }
    expect(contrastRatio(token('--bronze-lo'), token('--bg'))).toBeGreaterThanOrEqual(3)
  })

  it('稀有度与游戏名称色（魔法、稀有、普通物品、天赋）对面板与提示框顶栏底 ≥4.5:1', () => {
    for (const name of ['--rarity-magic', '--rarity-rare', '--normal-item', '--passive'])
      for (const surface of ['--bg', '--raised-2'])
        expect(
          contrastRatio(token(name), token(surface)),
          `${name}@${surface}`,
        ).toBeGreaterThanOrEqual(4.5)
  })

  it('危险确认按钮文字对底 ≥4.5:1；边框对按钮内外底均 ≥3:1', () => {
    expect(contrastRatio(token('--danger-ink'), token('--danger-bg'))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(token('--danger-edge'), token('--bg'))).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(token('--danger-edge'), token('--danger-bg'))).toBeGreaterThanOrEqual(3)
  })

  it('全部文字令牌对 12 级黑曜暗面 ≥4.5:1', () => {
    for (const text of TEXT) {
      for (const surface of SURFACES) {
        expect(
          contrastRatio(token(text), token(surface)),
          `${text}@${surface}`,
        ).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('锻铁顶棱受光、焦点与古金边对 12 级黑曜暗面 ≥3:1；暗铁侧棱对主暗面 ≥3:1（方案 B）', () => {
    for (const edge of [
      '--bevel-top',
      '--action-edge',
      '--focus',
      '--metal-bright',
      '--bronze',
      '--bronze-lo',
      '--bronze-hi',
    ]) {
      for (const surface of SURFACES) {
        expect(
          contrastRatio(token(edge), token(surface)),
          `${edge}@${surface}`,
        ).toBeGreaterThanOrEqual(3)
      }
    }
    for (const surface of [
      '--abyss',
      '--page',
      '--bg',
      '--frame-bg',
      '--well',
      '--item-bg',
      '--bar',
    ]) {
      expect(
        contrastRatio(token('--control-edge'), token(surface)),
        `--control-edge@${surface}`,
      ).toBeGreaterThanOrEqual(3)
    }
  })

  it('锻铁与鎏金立体按钮文字对实测语义色标全段 ≥4.5:1', () => {
    for (const stopName of [
      '--btn-iron-1',
      '--btn-iron-2',
      '--btn-iron-3',
      '--btn-iron-4',
      '--btn-iron-hover-1',
      '--btn-iron-hover-2',
      '--btn-iron-hover-3',
    ]) {
      const stop = token(stopName)
      expect(contrastRatio(token('--title-gold'), stop), `iron@${stopName}`).toBeGreaterThanOrEqual(
        4.5,
      )
      expect(contrastRatio(token('--ink'), stop), `ink@${stopName}`).toBeGreaterThanOrEqual(4.5)
    }
    for (const stop of ['#59401a', '#3a2910', '#261b0a', '#36250f', '#6b4d20']) {
      expect(contrastRatio(token('--gold-pale'), stop), `gold@${stop}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('名称牌各变体的名称与次要文字对三段底及顶光合成峰值 ≥4.5:1；gem 名称对峰值 ≥5:1', () => {
    for (const [variant, colors] of Object.entries(NAMEPLATE_VARIANTS)) {
      const peak = blend(colors.glow[0], colors.glow[1], colors.p[0])
      for (const stop of [...colors.p, peak]) {
        expect(contrastRatio(colors.name, stop), `${variant} 名称@${stop}`).toBeGreaterThanOrEqual(
          4.5,
        )
        expect(contrastRatio(colors.name2, stop), `${variant} 次要@${stop}`).toBeGreaterThanOrEqual(
          4.5,
        )
      }
    }
    const gemPeak = blend(
      NAMEPLATE_VARIANTS.gem.glow[0],
      NAMEPLATE_VARIANTS.gem.glow[1],
      NAMEPLATE_VARIANTS.gem.p[0],
    )
    expect(contrastRatio(NAMEPLATE_VARIANTS.gem.name, gemPeak)).toBeGreaterThanOrEqual(5)
  })

  it('collapsed 展开控件的 --gold 与悬停 --ink 对三段底 ≥4.5:1；gem 未命中 --miss 对 p1 ≥4.5:1', () => {
    for (const stop of NAMEPLATE_VARIANTS.collapsed.p) {
      expect(contrastRatio(token('--gold'), stop)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(token('--ink'), stop)).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrastRatio(token('--miss'), NAMEPLATE_VARIANTS.gem.p[0])).toBeGreaterThanOrEqual(4.5)
  })

  it('标记色对 --raised（markup.ts 的 TIP_BG_DARK）≥4.5:1', () => {
    for (const name of [...tokens.keys()].filter((key) => key.startsWith('--mk-'))) {
      expect(contrastRatio(token(name), token('--raised')), name).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('绯红主按钮文字对渐变全部四色标 ≥4.5:1', () => {
    for (const stop of FORGE_COLORS.midStops) {
      expect(contrastRatio(FORGE_COLORS.text, stop), stop).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('页签计数色：未选中 --ink-2 与选中 --label 对各自底色都 ≥4.5:1', () => {
    for (const stop of TAB_COLORS.idleStops) {
      expect(contrastRatio(token('--ink-2'), stop), stop).toBeGreaterThanOrEqual(4.5)
    }
    for (const stop of TAB_COLORS.selectedStops) {
      expect(contrastRatio(TAB_COLORS.selectedText, stop), stop).toBeGreaterThanOrEqual(4.5)
    }
  })
})
