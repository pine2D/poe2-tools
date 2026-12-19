// @vitest-environment node
// 弹窗结构与文案（spec §6.8、§5.14、B.12 修订 2–4）
import { readFile } from 'node:fs/promises'
import { FULL_DISCLAIMER } from '@poe2-tools/ui-theme/compliance'
import { expect, it } from 'vitest'
import { parseRules } from '../../../packages/ui-theme/src/testing/css.ts'
import * as provenance from '../src/provenance.ts'

const html = await readFile(new URL('../popup.html', import.meta.url), 'utf8')
const settings = await readFile(new URL('../sites.html', import.meta.url), 'utf8')
const css = await readFile(new URL('../src/popup/popup.css', import.meta.url), 'utf8')
const coverage = JSON.parse(
  await readFile(
    new URL('../../../packages/ui-theme/fonts/coverage.json', import.meta.url),
    'utf8',
  ),
)

it('署名常量与网站完整声明一字不差', () => {
  expect(provenance.FULL_DISCLAIMER).toBe(FULL_DISCLAIMER)
  expect(provenance.SHORT_PROVENANCE).toBe('PoE2 中文助手 · 非官方')
})

it('实际使用衬线的标题与分组由独立 popup 字体覆盖', async () => {
  const shard = coverage.shards.find((s) => s.file === 'serif-sc-popup.woff2')
  expect(shard?.group).toBe('sc-popup')
  const chars = new Set(shard?.chars ?? '')
  const serif = [
    ...html.matchAll(
      /<(?:h1|h2)\b[^>]*class="(?:titlebar__title|popup-heading)"[^>]*>([^<]*)<\/(?:h1|h2)>/g,
    ),
  ]
    .map((m) => m[1])
    .filter(Boolean)
  expect(serif).toEqual(['PoE2 中文助手', '选择游戏服务器', '当前页面'])
  serif.push('浏览器内部页', '升级攻略')
  for (const value of serif)
    for (const ch of value.replace(/\s/g, '')) expect(chars.has(ch), ch).toBe(true)
  const popupText = await readFile(
    new URL('../../../packages/ui-theme/scripts/popup-text.txt', import.meta.url),
    'utf8',
  )
  const entries = popupText
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '' && !line.startsWith('#'))
  // 旧操作字符可以继续留在字体子集中；改 CSS 不等于减少字体文件体积。
  for (const value of serif) expect(entries).toContain(value)
})

it('衬线限标题与分组；设置标签、按钮和长说明使用无衬线', () => {
  const serifSelectors = parseRules(css)
    .filter((r) =>
      /var\(--pt-serif/.test(r.declarations.get('font') ?? r.declarations.get('font-family') ?? ''),
    )
    .flatMap((r) => r.selectors)
  expect(serifSelectors).toEqual(['.titlebar__title', '.popup-heading'])
})

it('去掉副标题、“使用前”框、左侧色条与 ✓ 字形（第三期 A）', () => {
  expect(html).not.toContain('适用于 Craft of Exile 新版')
  expect(html).not.toContain('使用前')
  expect(html).not.toMatch(/class="(?:subtitle|before)"/)
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '')
  expect(code).not.toMatch(/\.before\b|\.subtitle\b/)
  expect(code).not.toMatch(/content:\s*"[✓!]"/)
  expect(code).not.toMatch(/left\s*\/\s*2px\s+100%/)
})

it('工具栏含简短署名，版本、更新和完整声明移到设置，保留版权句', () => {
  expect(html).toContain('class="unofficial">非官方')
  expect(html).not.toContain('<footer')
  expect(settings).toContain(FULL_DISCLAIMER + '游戏文本版权归各权利方所有。')
  expect(settings).toMatch(/id="version".*id="check-update"/)
})

it('两个开关是 role=switch 的 checkbox，右侧状态文字 aria-hidden', () => {
  for (const id of ['enabled', 'bilingual']) {
    expect(html).toMatch(new RegExp(`<input[^>]*id="${id}"[^>]*>`))
    const input = html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))[0]
    expect(input).toContain('role="switch"')
    expect(input).toContain('class="pt-switch"')
    expect(html).toMatch(new RegExp(`<span[^>]*id="${id}-state"[^>]*aria-hidden="true"`))
  }
})

it('弹窗不套 pt-frame、没有 pt-forge-btn（spec §4.2 白名单）', () => {
  expect(html).not.toMatch(/pt-frame|pt-forge-btn/)
})

it('360px 弹窗随内容伸缩，600px 以上能滚动，不受 Chrome 初始矮视口限制', () => {
  const rules = parseRules(css)
  const root = rules.find((r) => r.selectors.includes(':root')).declarations
  const body = rules.find((r) => r.selectors.includes('body')).declarations
  expect(root.get('width')).toBe('360px')
  expect(root.has('height')).toBe(false)
  expect(body.has('height')).toBe(false)
  expect(body.get('max-height')).toBe('600px')
  expect(body.get('overflow-y')).toBe('auto')
  expect(css).not.toMatch(/\d(?:d|s|l)?v(?:w|h|i|b|min|max)\b/)
})

it('“重试读取”在 hidden 时不被 pt-btn 的 display 覆盖', () => {
  expect(css.replace(/\s+/g, '')).toContain('.retry[hidden]{display:none')
})

it('弹窗样式只引入 ui-theme 的令牌、母题、所需组件与 popup 字体', () => {
  const imports = [...css.matchAll(/@import\s+"([^"]+)"/g)].map((m) => m[1])
  expect(imports).toEqual([
    '@poe2-tools/ui-theme/tokens.css',
    '@poe2-tools/ui-theme/components/switch.css',
    '@poe2-tools/ui-theme/popup-fonts.css',
  ])
  expect(css).not.toMatch(/#192330|#223142|#42566d|#a7d7fa/)
})

it('开关禁用时右侧状态文字也降到 --ink-3（B.12 修订 3）', () => {
  const rule = parseRules(css).findLast((r) =>
    r.selectors.includes('.setting:has(.pt-switch:disabled) .pt-switch__state'),
  )
  expect(rule?.declarations.get('color')).toBe('var(--ink-3)')
})

it('按页面启用独立面板，默认不露出错误页面的操作', () => {
  for (const id of ['coe', 'web', 'guide', 'restricted'])
    expect(html).toContain('<section id="' + id + '" aria-label=')
  expect(html.match(/<section [^>]+hidden>/g)).toHaveLength(5)
  expect(html).not.toContain('<select')
  expect(html).toMatch(/id="coe"[^>]+>[\s\S]+id="page"[\s\S]+id="enabled"[\s\S]+id="bilingual"/)
  expect(html).toContain('aria-label="打开设置"')
})

it('状态块是 polite 的 status 区域；唯一动作是默认隐藏的安静按钮“刷新页面”；图标由脚本插入', () => {
  const page = html.match(/<div id="page"[^>]*>/)?.[0] ?? ''
  expect(page).toContain('role="status"')
  expect(page).toContain('aria-live="polite"')
  const reload = html.match(/<button[^>]*id="reload"[^>]*>([^<]*)<\/button>/)
  expect(reload?.[0]).toContain('class="pt-btn pt-btn--quiet page__action"')
  expect(reload?.[0]).toContain('type="button"')
  expect(reload?.[0]).toMatch(/\shidden[\s>]/)
  expect(reload?.[1]).toBe('刷新页面')
  expect(html).toContain('<svg class="titlebar__logo" aria-hidden="true"')
  expect(html.match(/<h2\b/g)).toHaveLength(2)
  expect(css.replace(/\s+/g, '')).toContain('.page__action[hidden]{display:none')
})

it('状态图标颜色：生效中 --ok、部分生效 --miss、未生效 --danger、已关闭 --ink-2、读取中 --ink-3（形状另行区分）', () => {
  const rules = parseRules(css)
  const color = (selector) =>
    rules.findLast((r) => r.selectors.includes(selector))?.declarations.get('color')
  expect(color('.page[data-kind="ok"] .page__icon')).toBe('var(--ok)')
  expect(color('.page[data-kind="part"] .page__icon')).toBe('var(--miss)')
  expect(color('.page[data-kind="off"] .page__icon')).toBe('var(--danger)')
  expect(color('.page[data-kind="mute"] .page__icon')).toBe('var(--ink-2)')
  expect(color('.page__icon')).toBe('var(--ink-3)')
  expect(color('.page[data-kind="reading"] .page__hint')).toBe('var(--ink-3)')
})

it('设置提示行平时不占高度：不设 min-height，只在有字时留上距；不再有 ok／off 语气', () => {
  const rules = parseRules(css)
  expect(
    rules.findLast((r) => r.selectors.includes('#status'))?.declarations.has('min-height'),
  ).toBe(false)
  expect(rules.some((r) => r.selectors.includes('#status:not(:empty)'))).toBe(true)
  expect(css).not.toMatch(/data-tone="(?:ok|off)"/)
  expect(html).toMatch(/<p id="status"[^>]*data-tone="idle"[^>]*><\/p>/)
})

it('桌面与触控保持紧凑阶梯、按键焦点和减弱动态效果', () => {
  const rules = parseRules(css)
  const height = (selector, coarse) =>
    rules
      .filter(
        (r) =>
          r.selectors.includes(selector) &&
          r.atRules.some((a) => a.includes('pointer: coarse')) === coarse,
      )
      .map((r) => r.declarations.get('min-height'))
      .filter(Boolean)
  expect(height('button', false)).toContain('34px')
  expect(height('button', true)).toContain('44px')
  expect(height('.setting', true)).toContain('48px')
  expect(css).toContain('prefers-reduced-motion: reduce')
  expect(css).toContain('forced-colors: active')
  expect(css).toContain(':focus-visible')
})
