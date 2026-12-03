import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'

const guideCss = readFileSync(path.resolve(import.meta.dirname, '../src/guide/guide.css'), 'utf8')
const css = [
  '../../../packages/ui-theme/src/tokens.css',
  '../../../packages/ui-theme/src/components/btn.css',
]
  .map((file) => readFileSync(path.resolve(import.meta.dirname, file), 'utf8'))
  .concat(guideCss)
  .join('\n')

afterEach(() => {
  document.head.replaceChildren()
  document.body.replaceChildren()
})

it('侧栏禁用主操作使用暖黑曜中性暗铁底和斜面，去绯红渐变，横幅按钮保持相同规则', () => {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  document.body.innerHTML = `<main class="guide">
    <button class="pt-btn guide-begin" disabled>先重新读取</button>
    <div class="guide-banner"><button class="pt-btn" disabled>配置翻译服务</button></div>
  </main>`
  for (const button of document.querySelectorAll('button')) {
    const computed = getComputedStyle(button)
    expect(computed.backgroundColor).toBe('#22201e')
    expect(computed.backgroundImage).toContain('linear-gradient')
    expect(computed.backgroundImage).not.toContain('#aa2e25')
    expect(computed.backgroundImage).not.toContain('var(--crimson')
    expect(computed.borderTopColor).toBe('#666159')
    expect(computed.boxShadow).toContain('inset')
  }
})

it('侧栏启用主操作使用绯红锻金四色标渐变，悬停与禁用状态分离', () => {
  expect(guideCss).toContain(
    'background-image: linear-gradient(180deg, var(--crimson-top), var(--crimson-bot));',
  )
  expect(guideCss).toContain(
    'background-image: linear-gradient(180deg, var(--crimson-hover-top), var(--crimson-hover-bot));',
  )
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  document.body.innerHTML = `<main class="guide">
    <button class="pt-btn guide-begin">开始翻译</button>
  </main>`
  const computed = getComputedStyle(document.querySelector('button') as HTMLElement)
  expect(computed.backgroundImage).toContain('linear-gradient')
})

it('首末段禁用导航与可用图标操作颜色不同，不被图标强选择器覆盖', () => {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  document.body.innerHTML = `<main class="guide">
    <button class="pt-btn pt-btn--quiet icon-button" disabled>上一段</button>
    <button class="pt-btn pt-btn--quiet icon-button">下一段</button>
  </main>`
  const [disabled, enabled] = [...document.querySelectorAll('button')]
  expect(disabled && getComputedStyle(disabled).color).not.toBe(
    enabled && getComputedStyle(enabled).color,
  )
})
