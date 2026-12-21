import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { scanPage } from '../src/extract/native'

// 真实页面快照只在本地（data/fixtures/local/ 不入库），CI 上自动跳过。
// 路径按本文件解析，与运行目录无关（happy-dom 环境的全局 URL 不是 Node 的 URL，只把字符串交给 fileURLToPath）。
const dir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../data/fixtures/local/guide',
)
// 去掉外链样式与外部脚本，避免 happy-dom 解析快照时向外发请求；内联 <script>（__PRELOADED_STATE__）保留
const offline = (html: string) =>
  html.replace(/<link\b[^>]*>/gi, '').replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/gi, '')
const load = (file: string) =>
  new DOMParser().parseFromString(offline(readFileSync(`${dir}/${file}`, 'utf8')), 'text/html')

describe.skipIf(!existsSync(`${dir}/mobalytics-naviras.html`))('Mobalytics 本地快照', () => {
  it('不读取内嵌状态里的未展开阶段，移除脚本后正文范围不变', () => {
    const page = load('mobalytics-naviras.html')
    const read = () =>
      scanPage(page, 'mobalytics', new Map())
        .filter((part) => !part.local)
        .map((p) => p.text)
    const before = read()
    expect(page.querySelector('script')).not.toBeNull()
    for (const script of page.querySelectorAll('script')) script.remove()
    expect(read()).toEqual(before)
  })
})

describe.skipIf(!existsSync(`${dir}/poe2com-monster-rarity.html`))('poe2.com 本地快照', () => {
  it('取到正文与步骤，不含评分区', () => {
    const parts = scanPage(load('poe2com-monster-rarity.html'), 'poe2', new Map()).filter(
      (p) => !p.local,
    )
    expect(parts.length).toBeGreaterThan(10)
    expect(parts.some((b) => /rate this|rating/i.test(b.text))).toBe(false)
  })
})
