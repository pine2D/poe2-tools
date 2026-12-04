// @vitest-environment node
// 构筑页页面样式与 ui-theme 组件样式的结构门禁（spec §4.5、§6.4.2、§6.7；契约 §7.3）。
// 页面样式按 main.tsx 的引入顺序拼接后解析，“最终取值”取后写的一条（与层叠顺序一致）。
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type CssRule, parseRules, rootTokens } from '../../../../packages/ui-theme/src/testing/css'

const repo = new URL('../../../../', import.meta.url)
const read = (rel: string): string => readFileSync(new URL(rel, repo), 'utf8')
/** 构筑页页面样式，顺序同 features/build-l10n/main.tsx */
const BUILD_STYLES = [
  'controls',
  'layout',
  'sidebar',
  'empty',
  'overview',
  'cards',
  'table',
  'stageboard',
  'paperdoll',
  'responsive',
  'a11y',
] as const
const buildCss = (): readonly CssRule[] =>
  parseRules(BUILD_STYLES.map((name) => read(`apps/site/src/shared/styles/${name}.css`)).join('\n'))
const norm = (value: string): string => value.replace(/\s+/g, ' ').trim().toLowerCase()
const flat = (value: string): string => value.replace(/\s+/g, '').toLowerCase()

function rulesFor(rules: readonly CssRule[], selector: string, media?: string): CssRule[] {
  const want = flat(selector)
  return rules.filter((rule) => {
    const hit =
      rule.selectors.some((item) => flat(item) === want) || flat(rule.selectors.join(',')) === want
    if (!hit) return false
    if (media === undefined) return rule.atRules.length === 0
    return rule.atRules.some((at) => flat(at).includes(flat(media)))
  })
}
function finalValue(
  rules: readonly CssRule[],
  selector: string,
  prop: string,
  media?: string,
): string {
  const values = rulesFor(rules, selector, media).flatMap((rule) => {
    const value = rule.declarations.get(prop)
    return value === undefined ? [] : [value]
  })
  const last = values.at(-1)
  if (last === undefined) {
    throw new Error(`${selector} 缺少 ${prop}${media === undefined ? '' : `（${media}）`}`)
  }
  return norm(last)
}
/** padding 简写展开为 [上, 右, 下, 左] */
function box(value: string): [string, string, string, string] {
  const parts = value.split(' ')
  const [top = '0', right = top, bottom = top, left = right] = parts
  return [top, right, bottom, left]
}
/** 尺寸阶梯（tokens.css）：页面层间距写成 var(--sp-N)，比较前换算成 px */
const SCALE = rootTokens(read('packages/ui-theme/src/tokens.css')).tokens
const px = (value: string): number => {
  const token = /^var\((--sp-\d)\)$/.exec(value)
  const raw = token === null ? value : (SCALE.get(token[1] ?? '') ?? '')
  const match = /^(-?\d+(?:\.\d+)?)px$/.exec(raw)
  if (match === null) throw new Error(`不是 px 值或间距令牌：${value}`)
  return Number(match[1])
}

describe('构筑页主区与侧栏留白（spec §4.5、§6.4.2）', () => {
  const rules = buildCss()
  it('--main-pad-top 三档取间距令牌，阅读面板保持留白', () => {
    expect(finalValue(rules, '.app__main', '--main-pad-top')).toBe('var(--sp-5)')
    expect(finalValue(rules, '.app__main', '--main-pad-top', 'max-width: 1199px')).toBe(
      'var(--sp-4)',
    )
    expect(finalValue(rules, '.app__main', '--main-pad-top', 'max-width: 600px')).toBe(
      'var(--sp-4)',
    )
    for (const media of [undefined, 'max-width: 1199px', 'max-width: 600px']) {
      expect(px(finalValue(rules, '.app__main', '--main-pad-top', media))).toBeGreaterThanOrEqual(
        12,
      )
    }
  })
  it('主区上内边距就是 --main-pad-top，左右保留阅读与焦点留白', () => {
    for (const [media, least] of [
      [undefined, 12],
      ['max-width: 1199px', 12],
      ['max-width: 600px', 9],
    ] as const) {
      const [top, right, , left] = box(finalValue(rules, '.app__main', 'padding', media))
      expect(top).toBe('var(--main-pad-top)')
      expect(px(right)).toBeGreaterThanOrEqual(least)
      expect(px(left)).toBeGreaterThanOrEqual(least)
    }
  })
  // 2026-10-03 起侧栏是 L0 面板、没有角饰，外距改用间距令牌（方案 §3.3）
  it('侧栏内边距使用间距令牌', () => {
    const sides = box(finalValue(rules, '.app__side', 'padding'))
    expect(sides).toEqual(['var(--sp-4)', 'var(--sp-4)', 'var(--sp-4)', 'var(--sp-4)'])
  })
  it('词典失败且没有文件：ErrorCard 与下方“导入 .build”框同宽 820px 居中，左缘对齐', () => {
    expect(finalValue(rules, '.app__import', 'max-width')).toBe('820px')
    expect(
      finalValue(
        rules,
        '.app__workspace[data-empty="true"] .app__content > .app__error',
        'max-width',
      ),
    ).toBe('820px')
    expect(
      finalValue(
        rules,
        '.app__workspace[data-empty="true"] .app__content > .app__error',
        'margin-inline',
      ),
    ).toBe('auto')
    expect(finalValue(rules, '.app__error', 'max-width')).toBe('640px')
  })
  it('词典失败且已有文件：ErrorCard 占满阅读区，与导出栏之间不留大块空白（B4-14）', () => {
    expect(
      finalValue(
        rules,
        '.app__workspace[data-empty="false"] .app__content > .app__error',
        'max-width',
      ),
    ).toBe('none')
  })
  it('ErrorCard 的两条宽度规则按特异性升序：(0,3,0) 的限定写法排在 (0,1,0) 的 .app__error 之后', () => {
    // biome lint/style/noDescendingSpecificity 只报警告、不让 verify 失败，这里钉住顺序
    const layout = parseRules(read('apps/site/src/shared/styles/layout.css')).filter(
      (rule) => rule.atRules.length === 0,
    )
    const at = (selector: string): number =>
      layout.findIndex((rule) => rule.selectors.some((item) => flat(item) === flat(selector)))
    expect(at('.app__error')).toBeGreaterThanOrEqual(0)
    expect(at('.app__workspace[data-empty="true"] .app__content > .app__error')).toBeGreaterThan(
      at('.app__error'),
    )
  })
})

describe('强制色彩下的按下态（spec §5.6；M2 终审）', () => {
  it('“仅看待核对”等按下态的 Highlight 外框只由 ui-theme btn.css 定义，页面样式不再重复一份', () => {
    const btn = parseRules(read('packages/ui-theme/src/components/btn.css'))
    const forced = 'forced-colors: active'
    expect(finalValue(btn, '.pt-btn[aria-pressed="true"]', 'outline', forced)).toBe(
      '2px solid highlight',
    )
    expect(finalValue(btn, '.pt-btn[aria-pressed="true"]', 'outline-offset', forced)).toBe('-2px')
    const duplicated = buildCss()
      .filter((rule) => rule.atRules.some((at) => flat(at).includes(flat(forced))))
      .flatMap((rule) => rule.selectors)
      .filter((selector) => selector.includes('aria-pressed'))
    expect(duplicated).toEqual([])
  })
})

describe('强制色彩下图标随系统色（spec §5.15；M2 移交 F2）', () => {
  // svg 的 UA 默认 forced-color-adjust 是 preserve-parent-color：写在 svg 上的 color 原样保留，不随系统色。
  // 按各页面入口的引入顺序拼接页面样式；给图标（svg、svg.icon、*-icon）写了 color 的规则，须有同选择器的
  // 强制色彩规则把 color 改为 inherit，跟随宿主的系统色
  const PAGES = {
    build: ['base', ...BUILD_STYLES, 'site'],
    home: ['base', 'site', 'l1-demo', 'home'],
    extension: ['base', 'site', 'l1-demo', 'extension'],
    craft: ['base', 'site', 'craft-archive'],
  } as const
  const ICON = /(^|[\s>+~])svg$|\.icon$|-icon$/
  for (const [page, names] of Object.entries(PAGES)) {
    it(`${page}：图标的 color 在强制色彩下改为 inherit`, () => {
      const rules = parseRules(
        names.map((name) => read(`apps/site/src/shared/styles/${name}.css`)).join('\n'),
      )
      const forced = (rule: CssRule): boolean =>
        rule.atRules.some((at) => flat(at).includes('forced-colors:active'))
      const reset = new Set(
        rules
          .filter(
            (rule) => forced(rule) && norm(rule.declarations.get('color') ?? '') === 'inherit',
          )
          .flatMap((rule) => rule.selectors.map(flat)),
      )
      for (const rule of rules) {
        if (forced(rule) || !rule.declarations.has('color')) continue
        for (const selector of rule.selectors.filter((item) => ICON.test(item))) {
          expect(reset.has(flat(selector)), `${page} ${selector}`).toBe(true)
        }
      }
    })
  }
})

describe('吸顶页签行（spec §6.4.2）', () => {
  const tabs = parseRules(read('packages/ui-theme/src/components/tabs.css'))
  it('.pt-tabs-row--sticky：top -1px、z-index 2、底色与遮挡阴影为 --frame-bg', () => {
    expect(finalValue(tabs, '.pt-tabs-row--sticky', 'position')).toBe('sticky')
    expect(finalValue(tabs, '.pt-tabs-row--sticky', 'top')).toBe('-1px')
    expect(finalValue(tabs, '.pt-tabs-row--sticky', 'z-index')).toBe('2')
    expect(finalValue(tabs, '.pt-tabs-row--sticky', 'background')).toBe('var(--frame-bg)')
    expect(finalValue(tabs, '.pt-tabs-row--sticky', 'box-shadow')).toBe('0 12px 0 var(--frame-bg)')
  })
})

describe('页面级浮层层级（spec §4.5）', () => {
  const rules = buildCss()
  it('设置弹层 z-index 30；构筑页页头不建层叠上下文，弹层才能压过页签行（2）与角饰（3）', () => {
    expect(finalValue(rules, '.app__settings-panel', 'z-index')).toBe('30')
    expect(finalValue(rules, '.app .pt-header', 'z-index')).toBe('auto')
  })
})

describe('减少动态效果（spec §4.6、§8.4）', () => {
  const rules = buildCss()
  const REDUCE = /prefers-reduced-motion:\s*reduce/
  const reduced = (rule: CssRule): boolean => rule.atRules.some((at) => REDUCE.test(at))
  // 声明了会动的过渡：transition 不是 none，或 transition-duration 里有非零时长（var() 一律算非零）
  const moving = (rule: CssRule): boolean => {
    const transition = norm(rule.declarations.get('transition') ?? 'none')
    const duration = rule.declarations.get('transition-duration') ?? '0s'
    return transition !== 'none' || duration.split(',').some((item) => !/^\s*0m?s\s*$/.test(item))
  }
  it('全站四路由、锻铁表层与共享底座声明的过渡与动画，在减少动态效果下均有同选择器复位（含 @keyframes）', () => {
    const allSiteStyles = [
      ...BUILD_STYLES,
      'base',
      'site',
      'home',
      'extension',
      'craft-archive',
      'forge-surfaces',
      'l1-demo',
    ]
    const animated = (rule: CssRule): boolean => {
      if (rule.selectors.some((s) => s.startsWith('@keyframes'))) return false
      const anim = norm(rule.declarations.get('animation') ?? 'none')
      const animName = norm(rule.declarations.get('animation-name') ?? 'none')
      return anim !== 'none' || animName !== 'none'
    }
    const siteRules = parseRules(
      [
        ...allSiteStyles.map((name) => read(`apps/site/src/shared/styles/${name}.css`)),
        read('apps/site/src/shared/vfx/vfx.css'),
      ].join('\n'),
    )
    const lastResetTrans = new Map<string, number>()
    const lastResetAnim = new Map<string, number>()
    siteRules.forEach((rule, idx) => {
      if (!reduced(rule)) return
      if (norm(rule.declarations.get('transition') ?? '') === 'none') {
        for (const selector of rule.selectors) lastResetTrans.set(flat(selector), idx)
      }
      if (
        norm(rule.declarations.get('animation') ?? '') === 'none' ||
        norm(rule.declarations.get('animation-name') ?? '') === 'none'
      ) {
        for (const selector of rule.selectors) lastResetAnim.set(flat(selector), idx)
      }
    })
    siteRules.forEach((rule, idx) => {
      if (reduced(rule)) return
      if (moving(rule)) {
        for (const selector of rule.selectors) {
          const resetIdx = lastResetTrans.get(flat(selector))
          expect(resetIdx, `transition: ${selector}`).toBeDefined()
          expect(resetIdx ?? -1, `transition cascade order: ${selector}`).toBeGreaterThan(idx)
        }
      }
      if (animated(rule)) {
        for (const selector of rule.selectors) {
          const resetIdx = lastResetAnim.get(flat(selector))
          expect(resetIdx, `animation: ${selector}`).toBeDefined()
          expect(resetIdx ?? -1, `animation cascade order: ${selector}`).toBeGreaterThan(idx)
        }
      }
    })
    // 跨包守护 packages/ui-theme/src/components/*.css 的 animation 减动效复位（B12：零改共享包代码）
    const uiCompDir = new URL('../../../../packages/ui-theme/src/components/', import.meta.url)
    for (const file of readdirSync(uiCompDir).filter((name) => name.endsWith('.css'))) {
      const uiRules = parseRules(read(`packages/ui-theme/src/components/${file}`))
      const uiAnimReset = new Set(
        uiRules
          .filter(
            (rule) =>
              reduced(rule) &&
              (norm(rule.declarations.get('animation') ?? '') === 'none' ||
                norm(rule.declarations.get('animation-name') ?? '') === 'none'),
          )
          .flatMap((rule) => rule.selectors.map(flat)),
      )
      for (const rule of uiRules) {
        if (reduced(rule) || !animated(rule)) continue
        for (const selector of rule.selectors) {
          expect(uiAnimReset.has(flat(selector)), `ui-theme/${file}: ${selector}`).toBe(true)
        }
      }
    }
  })
  it('全站样式引用的 --dur-* / --ease-* 令牌均在 tokens.css 有真实定义（防 IACVT 0ms 硬切）', () => {
    const cssFiles = [
      ...readdirSync(new URL('../shared/styles/', import.meta.url))
        .filter((name) => name.endsWith('.css'))
        .map((name) => `apps/site/src/shared/styles/${name}`),
      'apps/site/src/shared/vfx/vfx.css',
    ]
    const missing: string[] = []
    for (const rel of cssFiles) {
      const content = read(rel)
      for (const match of content.matchAll(/var\(\s*(--(?:dur|ease)-[a-z0-9-]+)\s*\)/g)) {
        const token = match[1] ?? ''
        if (!SCALE.has(token)) missing.push(`${rel}: ${token}`)
      }
    }
    expect(missing).toEqual([])
  })
  it('减少动态效果规则里不再保留任何非零时长的过渡（覆盖全站全部样式与 vfx.css）', () => {
    const allSiteStyles = [
      ...BUILD_STYLES,
      'base',
      'site',
      'home',
      'extension',
      'craft-archive',
      'forge-surfaces',
      'l1-demo',
    ]
    const allRules = parseRules(
      [
        ...allSiteStyles.map((name) => read(`apps/site/src/shared/styles/${name}.css`)),
        read('apps/site/src/shared/vfx/vfx.css'),
      ].join('\n'),
    )
    for (const rule of allRules.filter(reduced)) {
      expect(moving(rule), rule.selectors.join(', ')).toBe(false)
    }
  })
  it('Toast 与设置弹层在减少动态效果时打开、关闭两态都不位移', () => {
    const reduce = 'prefers-reduced-motion: reduce'
    for (const base of ['.app__toast', '.app__settings-panel']) {
      for (const selector of [base, `${base}[data-open="true"]`]) {
        expect(finalValue(rules, selector, 'transform', reduce)).toBe('none')
      }
    }
  })
})

describe('导入后的自动滚动（spec §6.4.2）', () => {
  it('主区 pt-frame 的 scroll-margin-top 取 --main-pad-top', () => {
    expect(finalValue(buildCss(), '.app__build-frame', 'scroll-margin-top')).toBe(
      'var(--main-pad-top)',
    )
  })
})

describe('页头右侧控件组间距（spec §5.2，M2 Ruling 11）', () => {
  const rules = buildCss()
  it('简繁分段与“设置”之间与 ui-theme 的 .pt-header__end 一致：桌面 20px（--sp-2 + --sp-3）、≤850px 16px（--sp-4）', () => {
    expect(finalValue(rules, '.app__options', 'gap')).toBe('calc(var(--sp-2) + var(--sp-3))')
    expect(finalValue(rules, '.app__options', 'gap', 'max-width: 850px')).toBe('var(--sp-4)')
    const header = parseRules(read('packages/ui-theme/src/components/header.css'))
    expect(finalValue(header, '.pt-header__end', 'gap')).toBe('20px')
    expect(finalValue(header, '.pt-header__end', 'gap', 'max-width: 850px')).toBe('16px')
    expect(SCALE.get('--sp-2')).toBe('8px')
    expect(SCALE.get('--sp-3')).toBe('12px')
    expect(SCALE.get('--sp-4')).toBe('16px')
  })
})

describe('信息行计数与 tabpanel 焦点环（M2 Ruling 13）', () => {
  const rules = buildCss()
  it('统计行计数“8/8”与 M0 相同：字重 600、字色 --ink', () => {
    expect(finalValue(rules, '.stats b', 'font-weight')).toBe('600')
    expect(finalValue(rules, '.stats b', 'color')).toBe('var(--ink)')
  })
  it('tabpanel（tabIndex=0）键盘聚焦时用统一焦点环：--focus-ring，外偏移 3px（spec §5.15）', () => {
    expect(finalValue(rules, '[role="tabpanel"]:focus-visible', 'outline')).toBe(
      'var(--focus-ring)',
    )
    expect(finalValue(rules, '[role="tabpanel"]:focus-visible', 'outline-offset')).toBe('3px')
  })
})

describe('改版前构筑页样式已清理（契约 §2.4、§4.2）', () => {
  const rules = buildCss()
  it('M2 标记行与标记之前的改版前规则都已删除', () => {
    for (const name of BUILD_STYLES) {
      expect(read(`apps/site/src/shared/styles/${name}.css`)).not.toContain('===== M2 改版后')
    }
  })
  it('不再有改版前的类选择器与全局 button 状态规则', () => {
    const old =
      /\.(card|tip|chip|seg|badge|preview|preview-toolbar|preview-controls|preview-columns|build-header|review-summary|section-nav|review-next|sec|errorcard|toast|toast-live|filelist|dropzone|paste|rail-h|batch-download|download-help|empty|example-action|options|export-settings|opt|cta|button|hint|muted|app__header|app__brand|app__mark|app__tool-link|app__live)(__[\w-]+|--[\w-]+)?(?![\w-])/
    for (const rule of rules) {
      for (const selector of rule.selectors) {
        expect(selector, selector).not.toMatch(old)
        expect(selector, selector).not.toMatch(/^button:/)
      }
    }
  })
  // 契约 §2.4、§7.3（v2）：构筑页整页滚动，与 M0 mockup 一致；宽屏导入后页头随页面滚出视口，用户已在 M2 开工时确认
  // 匹配不锚定开头、允许修饰类：≤1099px 抽屉 .app__side--open 与带祖先或属性限定的写法都算；
  // .app__side-note 等子元素不算。偶尔误报（如 .app__workspace[data-empty="true"] .app__content > .app__error）只会让用例失败，不会放过问题
  it('整页滚动：.app__main 与 .app__side（含修饰类与限定写法）在任何断点都不是滚动容器', () => {
    for (const rule of rules) {
      const target = rule.selectors.some((item) =>
        /\.app__(main|side)(--[\w-]+)?(?![\w-])/.test(flat(item)),
      )
      if (!target) continue
      for (const prop of ['overflow', 'overflow-x', 'overflow-y']) {
        expect(rule.declarations.get(prop) ?? 'visible').not.toMatch(/auto|scroll/)
      }
    }
  })
  it('站点 CSS 中 z-index ≥ 3 只剩阶段表吸顶层 3–5、跳转链接 20、设置弹层 30、Toast 40', () => {
    const names = [
      ...BUILD_STYLES,
      'base',
      'site',
      'home',
      'extension',
      'craft-archive',
      'forge-surfaces',
      'l1-demo',
    ]
    const found = new Map<string, string>()
    const zSources = [
      ...names.map((name) => `apps/site/src/shared/styles/${name}.css`),
      'apps/site/src/shared/vfx/vfx.css',
    ]
    for (const rel of zSources) {
      for (const rule of parseRules(read(rel))) {
        const value = rule.declarations.get('z-index')
        if (value === undefined || !/^\d+$/.test(value.trim()) || Number(value) < 3) continue
        for (const selector of rule.selectors) found.set(norm(selector), value.trim())
      }
    }
    expect(Object.fromEntries(found)).toEqual({
      '.stageboard__table thead .stageboard__corner': '3',
      '.stageboard__viewport::after': '4',
      '.stageboard__ghost': '5',
      '.app__settings-panel': '30',
      '.skip-link': '20',
      '.app__toast': '40',
    })
    // 契约 C14：页头不建层叠上下文的规则，清理后在九个文件里只剩 controls.css 的一条，最终值仍为 auto
    // （M1 的 SiteHeader.test 按同一拼接顺序取最终值，清理前后都成立）
    const headerRules = BUILD_STYLES.flatMap((name) =>
      parseRules(read(`apps/site/src/shared/styles/${name}.css`))
        .filter((rule) => rule.selectors.some((item) => flat(item) === '.app.pt-header'))
        .map(() => name),
    )
    expect(headerRules).toEqual(['controls'])
    expect(finalValue(rules, '.app .pt-header', 'z-index')).toBe('auto')
  })
  it('“选择 .build 文件”的焦点环只以 label[for="file-input"] 形态出现（a11y.css 不再有旧的 .button 形态）', () => {
    const a11y = parseRules(read('apps/site/src/shared/styles/a11y.css'))
    for (const rule of a11y) {
      const text = flat(rule.selectors.join(','))
      if (text.includes('#file-input')) expect(text).toMatch(/label\[for="file-input"\]$/)
    }
    expect(read('apps/site/src/shared/styles/a11y.css')).not.toContain('.button')
    const controls = parseRules(read('packages/ui-theme/src/components/controls.css'))
    const selector =
      ':is(.pt-dropzone, .pt-droprail):has(#file-input:focus-visible) label[for="file-input"]'
    expect(finalValue(controls, selector, 'outline')).toBe('2px solid var(--focus)')
  })
})

describe('阶段看板与紧凑文件行的几何（阶段看板验收修正第 1 轮）', () => {
  const side = parseRules(read('apps/site/src/shared/styles/sidebar.css'))
  const board = parseRules(read('apps/site/src/shared/styles/stageboard.css'))
  it('文件列表是可收窄的单列：长名称按省略号截断，不把行撑出卡片', () => {
    expect(finalValue(side, '.app__files', 'grid-template-columns')).toBe('minmax(0, 1fr)')
  })
  // B4-01：≤1199 系列条里文件项是 flex 项，min-width:auto 会按单行长名撑宽，省略号失效、移除按钮被推远
  it('≤1199px 系列条的文件项可收窄到 220px，长名按省略号截断', () => {
    const rules = buildCss()
    expect(finalValue(rules, '.app__files > li', 'flex', 'max-width: 1199px')).toBe('0 0 220px')
    expect(finalValue(rules, '.app__files > li', 'min-width', 'max-width: 1199px')).toBe('0')
  })
  // B4-04：选择按钮只包住名称（约 178×21）；用铺满整项的伪元素扩大点击区，移除按钮在其上方
  it('文件项整条可点：选择按钮的 ::after 铺满文件项，移除按钮叠在上方', () => {
    const rules = buildCss()
    expect(finalValue(rules, '.pt-file__pick::after', 'position')).toBe('absolute')
    expect(finalValue(rules, '.pt-file__pick::after', 'inset')).toBe('0')
    expect(finalValue(rules, '.pt-file__pick::after', 'content')).toBe('""')
    expect(finalValue(rules, '.pt-file__remove', 'z-index')).toBe('1')
  })
  // B4-15 起分组列表取代看板模式的紧凑行：组内文件行同样让出移除按钮
  it('组内文件行右内边距让出移除按钮（right 6px + 28px）再留 --sp-1', () => {
    expect(finalValue(side, '.app__files--group .pt-file', 'padding')).toBe(
      'var(--sp-2) calc(6px + 28px + var(--sp-1)) var(--sp-2) var(--sp-3)',
    )
  })
  it('组标题单行省略，不把侧栏或系列条撑宽', () => {
    const rules = buildCss()
    expect(finalValue(rules, '.app__group-h', 'min-width')).toBe('0')
    expect(finalValue(rules, '.app__group-h', 'flex-wrap')).toBe('wrap')
    expect(finalValue(rules, '.app__group-title', 'min-width')).toBe('min(100%, max-content)')
    expect(finalValue(rules, '.app__group-title', 'text-overflow')).toBe('ellipsis')
    expect(finalValue(rules, '.app__group-title', 'white-space')).toBe('nowrap')
    expect(finalValue(rules, '.app__group-title', 'overflow')).toBe('hidden')
  })
  // ≤1199 系列条：整条只有外层一个横向滚动容器，组标题跨在本组文件上方，组宽由文件决定
  it('≤1199px 系列条按组横排、只在外层横向滚动，组标题不按长名撑宽', () => {
    const rules = buildCss()
    const m = 'max-width: 1199px'
    expect(finalValue(rules, '.app__groups', 'display', m)).toBe('flex')
    expect(finalValue(rules, '.app__groups', 'overflow-x', m)).toBe('auto')
    expect(finalValue(rules, '.app__group', 'flex', m)).toBe('0 0 auto')
    expect(finalValue(rules, '.app__files--group', 'overflow', m)).toBe('visible')
    expect(finalValue(rules, '.app__group-h', 'width', m)).toBe('0')
    expect(finalValue(rules, '.app__group-h', 'min-width', m)).toBe('100%')
  })
  it('≤600px 组内文件的选择与移除点击区不小于 44px', () => {
    const rules = buildCss()
    const m = 'max-width: 600px'
    expect(finalValue(rules, '.app__files--group .pt-file__pick', 'min-height', m)).toBe('44px')
    expect(finalValue(rules, '.app__files--group .pt-file__remove', 'width', m)).toBe('44px')
    expect(finalValue(rules, '.app__files--group .pt-file__remove', 'height', m)).toBe('44px')
    expect(finalValue(rules, '.app__files--group .pt-file', 'padding-inline-end', m)).toBe(
      'var(--sp-7)',
    )
  })
  it('吸附栏位列与角格有最小宽度 --slot-w，不被长名称的阶段列挤窄', () => {
    expect(
      finalValue(
        board,
        '.stageboard__corner, .stageboard__table tbody th[scope="row"]',
        'min-width',
      ),
    ).toBe('var(--slot-w)')
  })
  it('幽灵阶段名条的角格取组件实测宽度，缺省回落 --slot-w', () => {
    expect(finalValue(board, '.stageboard__ghost-corner', 'inline-size')).toBe(
      'var(--ghost-corner, var(--slot-w))',
    )
  })
})

describe('看板“切换构筑”长名（复盘 B4-15）', () => {
  it('单项限宽并单行省略，不再整段铺开', () => {
    const css = readFileSync(new URL('../shared/styles/stageboard.css', import.meta.url), 'utf8')
    expect(css).toMatch(
      /\.stageboard__switch \.pt-seg__item > span \{[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;/,
    )
    expect(css).toMatch(/\.stageboard__switch \.pt-seg__item \{[^}]*max-width: min\(100%, 20em\);/)
  })
})

describe('锻铁展台实感层叠（Batch 1 回归门禁）', () => {
  it('角色配装盘与 .pt-relic 叠用时保留哥特祭坛底图，且强制色彩下以同等特异性清空背景图', () => {
    const forge = parseRules(read('apps/site/src/shared/styles/forge-surfaces.css'))
    const relicIdx = forge.findIndex(
      (r) => r.atRules.length === 0 && r.selectors.includes('.pt-relic'),
    )
    const stageIdx = forge.findIndex(
      (r) => r.atRules.length === 0 && r.selectors.includes('.pt-relic.pt-paperdoll-stage'),
    )
    expect(relicIdx).toBeGreaterThanOrEqual(0)
    expect(stageIdx).toBeGreaterThan(relicIdx)
    expect(forge[stageIdx]?.declarations.get('background-image')).toContain(
      'url("/textures/paperdoll-altar.jpg")',
    )
    const forced = forge.find(
      (r) =>
        r.atRules.some((a) => a.includes('forced-colors: active')) &&
        r.selectors.includes('.pt-relic.pt-paperdoll-stage'),
    )
    expect(forced).toBeDefined()
    expect(forced?.declarations.get('background')).toBe('Canvas')
    expect(forced?.declarations.get('background-image')).toBe('none')
  })

  it('四级边框分层与全站结构化零冷蓝门禁：独立卡采用闭合 .pt-forge-card / --featured，凹槽左右对称且全站零冷蓝灰残余', () => {
    const forge = parseRules(read('apps/site/src/shared/styles/forge-surfaces.css'))
    const card = forge.find((r) => r.atRules.length === 0 && r.selectors.includes('.pt-forge-card'))
    const featured = forge.find(
      (r) => r.atRules.length === 0 && r.selectors.includes('.pt-forge-card--featured'),
    )
    const wellBorder = forge.find(
      (r) =>
        r.atRules.length === 0 &&
        r.selectors.includes('.pt-forge-well') &&
        r.declarations.has('border'),
    )
    const wellTexture = forge.find(
      (r) =>
        r.atRules.length === 0 &&
        r.selectors.includes('.pt-forge-well') &&
        r.selectors.includes('.pt-panel--inset'),
    )
    expect(card?.declarations.get('border')).toBe('1px solid var(--card-edge)')
    expect(card?.declarations.get('border-top-color')).toBe('var(--card-top-edge)')
    expect(featured?.declarations.get('border-top')).toContain('2px solid')
    // 凹槽边框走共享暖黑曜令牌且左右对称；官网层只叠玄武岩纹理而不重复声明 .pt-panel--inset 边框
    expect(wellBorder?.declarations.get('border')).toBe('1px solid var(--well-edge)')
    expect(wellBorder?.declarations.get('border-top-color')).toBe('var(--well-top-edge)')
    expect(wellBorder?.declarations.get('border-bottom-color')).toBe('var(--well-bot-edge)')
    for (const side of [
      'border-left',
      'border-right',
      'border-left-color',
      'border-right-color',
      'border-inline',
      'border-inline-start',
      'border-inline-end',
    ]) {
      expect(wellBorder?.declarations.has(side), side).toBe(false)
    }
    expect(wellTexture?.declarations.get('background-image')).toContain(
      '/textures/basalt-stone.jpg',
    )
    expect(wellTexture?.declarations.has('border')).toBe(false)
    expect(wellTexture?.declarations.has('border-top-color')).toBe(false)
    // 强制色彩下卡片退回 Canvas/CanvasText；.pt-panel--inset 仅清底纹不覆写共享 1px 边框
    const forced = forge.find(
      (r) =>
        r.atRules.some((a) => a.includes('forced-colors: active')) &&
        r.selectors.includes('.pt-forge-card') &&
        r.selectors.includes('.pt-forge-card--featured') &&
        r.selectors.includes('.pt-forge-well'),
    )
    expect(forced).toBeDefined()
    const forcedInset = forge.find(
      (r) =>
        r.atRules.some((a) => a.includes('forced-colors: active')) &&
        r.selectors.includes('.pt-panel--inset'),
    )
    expect(forcedInset?.declarations.get('background-image')).toBe('none')
    expect(forcedInset?.declarations.has('border')).toBe(false)
    // 严禁任何页面 CSS 覆写 .pt-forge-well / .pt-panel--inset 的 border-top-color；全站结构化零冷蓝中性检测
    const siteStyleFiles = [
      'apps/site/src/shared/styles/forge-surfaces.css',
      'apps/site/src/shared/styles/home.css',
      'apps/site/src/shared/styles/layout.css',
      'apps/site/src/shared/styles/responsive.css',
      'apps/site/src/shared/styles/stageboard.css',
      'apps/site/src/shared/styles/paperdoll.css',
      'apps/site/src/shared/styles/empty.css',
      'apps/site/src/shared/styles/extension.css',
      'apps/site/src/shared/styles/craft-archive.css',
      'apps/site/src/shared/vfx/vfx.css',
    ]
    const isCoolNeutral = (r: number, g: number, b: number): boolean =>
      b > r && b >= g && Math.max(r, g, b) - Math.min(r, g, b) <= 42
    for (const file of siteStyleFiles) {
      const rules = parseRules(read(file).replace(/\/\*[\s\S]*?\*\//g, ''))
      for (const rule of rules) {
        if (
          file !== 'apps/site/src/shared/styles/forge-surfaces.css' &&
          rule.selectors.some((s) => s.includes('.pt-forge-well') || s.includes('.pt-panel--inset'))
        ) {
          expect(rule.declarations.has('border-top-color'), `${file} ${rule.selectors}`).toBe(false)
        }
        if (
          rule.selectors.some(
            (s) =>
              s.includes('data-rarity="gem"') ||
              s.includes('data-rarity="magic"') ||
              s.includes('--gem') ||
              s.includes('--magic'),
          )
        ) {
          continue
        }
        for (const [prop, raw] of rule.declarations) {
          for (const m of raw.matchAll(/#([0-9a-f]{6})\b/gi)) {
            const hex = m[1] ?? ''
            const n = Number.parseInt(hex, 16)
            expect(
              isCoolNeutral((n >> 16) & 255, (n >> 8) & 255, n & 255),
              `${file} (${rule.selectors.join(', ')}) ${prop}: #${hex} 偏冷蓝灰`,
            ).toBe(false)
          }
          for (const m of raw.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/gi)) {
            const r = Number(m[1])
            const g = Number(m[2])
            const b = Number(m[3])
            expect(
              isCoolNeutral(r, g, b),
              `${file} (${rule.selectors.join(', ')}) ${prop}: rgb(${r},${g},${b}) 偏冷蓝灰`,
            ).toBe(false)
          }
        }
      }
    }
  })

  it('底层焦点环归属契约：全局零权重兜底 + 复合控件代理防双框 + 滚动选项内缩防裁切 + 沿用选中槽保焦点', () => {
    const base = parseRules(read('apps/site/src/shared/styles/base.css'))
    const home = parseRules(read('apps/site/src/shared/styles/home.css'))
    const paperdoll = parseRules(read('apps/site/src/shared/styles/paperdoll.css'))
    const layout = parseRules(read('apps/site/src/shared/styles/layout.css'))
    const controls = parseRules(read('packages/ui-theme/src/components/controls.css'))
    const guide = parseRules(read('apps/poe2-extension/src/guide/guide.css'))

    // 1) 全局聚焦兜底采用 :where(...) 降权至 (0,1,0)，不得再用裸 input:focus-visible 压死组件规则
    expect(
      finalValue(
        base,
        ':where(a, button, input, textarea, summary, .button, [tabindex="-1"]):focus-visible',
        'outline',
      ),
    ).toBe('var(--focus-ring)')
    expect(() => finalValue(base, 'input:focus-visible', 'outline')).toThrow()

    // 2) 复合控件焦点代理契约：外层 host 唯一外环、内层 delegate 退让 outline，且高对比度走 Highlight
    expect(
      finalValue(
        base,
        '[data-focus-ring="host"]:has([data-focus-ring="delegate"]:focus-visible)',
        'outline',
      ),
    ).toBe('var(--focus-ring)')
    expect(finalValue(base, '[data-focus-ring="delegate"]:focus-visible', 'outline')).toBe('none')
    expect(
      finalValue(
        base,
        '[data-focus-ring="host"]:has([data-focus-ring="delegate"]:focus-visible)',
        'outline',
        '@media (forced-colors: active)',
      ),
    ).toBe('2px solid highlight')

    // 3) 首页搜索框走代理契约，不再在 .coe-live__input-wrap:focus-within 上叠双亮金框；滚动列表选项采用内缩防裁切
    expect(() => finalValue(home, '.coe-live__input-wrap:focus-within', 'outline')).toThrow()
    expect(finalValue(home, '.coe-live__input-wrap:focus-within', 'border-color')).toBe(
      'var(--bronze)',
    )
    expect(finalValue(home, '.coe-live__opt:focus-visible', 'outline')).toBe('var(--focus-ring)')
    expect(finalValue(home, '.coe-live__opt:focus-visible', 'outline-offset')).toBe('-2px')

    // 4) 文本框聚焦避免亮金 border 与同色 outline 双线重影
    expect(finalValue(controls, '.pt-textarea:focus-visible', 'border-color')).toBe('var(--bronze)')

    // 5) 沿用且已选中配装槽不得以 outline: none 盖掉键盘聚焦环
    expect(() => finalValue(paperdoll, '.pd-slot.is-inherited.is-selected', 'outline')).toThrow()
    expect(
      finalValue(paperdoll, '.pd-slot.is-inherited.is-selected:focus-visible', 'outline'),
    ).toBe('var(--focus-ring)')

    // 6) 构筑页主区仅隐藏鼠标程序化聚焦，保留键盘 skip-link 聚焦环；扩展表单补齐 2px 外偏
    expect(() => finalValue(layout, '.app__main:focus', 'outline')).toThrow()
    expect(finalValue(layout, '.app__main:focus:not(:focus-visible)', 'outline')).toBe('none')
    expect(finalValue(guide, '.guide-settings input:focus-visible', 'outline-offset')).toBe('2px')
    expect(finalValue(guide, '.guide-settings textarea:focus-visible', 'outline-offset')).toBe(
      '2px',
    )
  })
})
