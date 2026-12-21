import { createMatcher, prepareBlock } from '@poe2-tools/guide-core'
import { describe, expect, it } from 'vitest'
import { scanPage } from '../src/extract/native'
import { captureSelection } from '../src/selection/capture'

const doc = (html: string) =>
  new DOMParser().parseFromString(
    `<html><head><title>T</title></head><body>${html}</body></html>`,
    'text/html',
  )
const at = (hostname: string, pathname = '/') => ({
  hostname,
  pathname,
  href: `https://${hostname}${pathname}`,
})

describe('现行原页与划词取文边界', () => {
  it.each([
    ['craftofexile.com', '/'],
    ['www.craftofexile.com', '/'],
    ['mobalytics.gg', '/poe/builds/x'],
  ] as const)('在 %s 拒绝读取选区', (host, path) => {
    document.body.innerHTML = '<p>Selected text.</p>'
    const range = document.createRange()
    range.selectNodeContents(document.body)
    expect(captureSelection(document, at(host, path), range)).toBeNull()
  })
  it('poe2.com 只将名称一致的专名提示链接标为实体，保留已知词条并保护未知名称', () => {
    const html = `<article><p>Use
      <a href="https://poe2db.tw/us/Unknown_Crown" title="Unknown Crown — hover for tooltip, click for poe2db"><b>Unknown</b> Crown</a>
      and <a href="https://poe2db.tw/us/Contagion" title="Contagion — hover for tooltip, click for poe2db">Contagion</a>.
      <a href="https://poe2db.tw/us/Other">Read the full guide</a>;
      <a href="https://poe2db.tw.evil.test/us/X" title="Fake — hover for tooltip, click for poe2db">Fake</a>;
      <a href="https://poe2db.tw/us/X" title="Other — hover for tooltip, click for poe2db">Mismatch</a>.</p>
      <p>${'Guide paragraph with enough text. '.repeat(4)}</p></article>`
    const page = document
    page.body.innerHTML = html
    const before = page.body.innerHTML

    const range = page.createRange()
    const paragraph = page.querySelector('p')
    if (!paragraph) throw Error('缺少正文段落')
    range.selectNodeContents(paragraph)
    const b = captureSelection(page, at('www.poe2.com'), range)
    expect(page.body.innerHTML).toBe(before)
    if (!b) throw new Error('缺少正文段落')
    expect(b.entities?.map(([a, z]) => b.text.slice(a, z))).toEqual(['Unknown Crown', 'Contagion'])
    const matcher = createMatcher({
      schemaVersion: 1,
      locale: 'zh-CN',
      hash: 'h',
      entries: [{ id: 'c', en: 'Contagion', zh: '瘟疫', kind: 'gem', tier: 'gray' }],
      abbreviations: [],
    })
    const prepared = prepareBlock(b, matcher)
    expect(prepared.tokens).toEqual(['Unknown Crown'])
    expect(prepared.terms.map((t) => t.zh)).toEqual(['瘟疫'])
    expect(captureSelection(page, at('example.com'), range)?.entities).toBeUndefined()
  })
  it('poe2.com 没有 article/main 时取 #main-content，跳过目录侧栏与图例', () => {
    // 结构按 2026-10-08 渲染快照：正文与目录侧栏同在 #main-content 的网格里，图例是 StrategyDiagram_legend__*
    const page = doc(
      `<div id="main-content"><div class="grid">
        <div class="hidden lg:sticky"><div class="juice-box-enter"><section><h3 class="jb-category">Juice</h3><a href="#">Ritual city</a></section></div></div>
        <div class="min-w-0"><h1>100% Monster Rarity craft</h1>
          <ul class="StrategyDiagram_legend__kVWgN" aria-label="Diagram key"><li>Bring</li><li>Do</li></ul>
          <p>${'Leave bases at five mods before Chaos. '.repeat(3)}</p>
        </div>
      </div></div>`,
    )
    const body = scanPage(page, 'poe2', new Map()).filter((part) => !part.local)
    expect(body.map((part) => part.text)).toEqual([
      'Leave bases at five mods before Chaos. '.repeat(3).trim(),
    ])
  })
})

it('DOM 选区只取所选内容并保留实体、BR 与代码；截断的实体不被当作完整名称', () => {
  const d = document
  d.body.innerHTML =
    '<article><p>Outside selection.</p><p id="chosen">Use <a href="https://poe2db.tw/us/Crown" title="Unknown Crown — hover for tooltip, click for poe2db">Unknown Crown</a><br><code>+80 Life</code></p><p>More outside.</p></article>'
  const before = d.body.innerHTML
  const range = d.createRange()
  const chosen = d.getElementById('chosen')
  if (!chosen) throw Error('missing fixture')
  range.selectNodeContents(chosen)
  const block = captureSelection(d, at('poe2.com'), range)
  if (!block) throw Error('missing block')
  expect(block.text).toBe('Use Unknown Crown +80 Life')
  expect(block.entities?.map(([a, b]) => block.text.slice(a, b))).toEqual(['Unknown Crown'])
  expect(block.verbatim?.map(([a, b]) => block.text.slice(a, b))).toEqual(['+80 Life'])
  expect(block.breaks).toHaveLength(1)
  expect(d.body.innerHTML).toBe(before)
  const anchorText = chosen.querySelector('a')?.firstChild
  if (!anchorText) throw Error('missing anchor')
  range.setStart(anchorText, 8)
  range.setEnd(anchorText, 13)
  expect(range.toString()).toBe('Crown')
  const partial = captureSelection(d, at('poe2.com'), range)
  expect(partial?.text).toBe('Crown')
  expect(partial?.entities).toBeUndefined()
})

it('相同文字只取精确选中的字符，空选区不扩大为全文', () => {
  document.body.innerHTML = '<p>Same text</p><p>Same text</p>'
  const range = document.createRange()
  const node = document.querySelector('p:last-child')?.firstChild
  if (!node) throw Error('缺少段落文字')
  range.setStart(node, 1)
  range.setEnd(node, 2)
  expect(captureSelection(document, at('example.com'), range)?.text).toBe('a')
  range.collapse(true)
  expect(captureSelection(document, at('example.com'), range)).toBeNull()
})

it('只选中代码内容时保留浅克隆的保护语义与边界空白', () => {
  const d = document
  d.body.innerHTML = '<article><p>Outside <code> copy  --force </code> outside</p></article>'
  const before = d.body.innerHTML
  const code = d.querySelector('code')
  if (!code?.firstChild) throw Error('missing fixture')
  const range = d.createRange()
  range.setStart(code.firstChild, 0)
  range.setEnd(code.firstChild, code.textContent?.length ?? 0)
  const b = captureSelection(d, at('example.com'), range)
  expect(b?.text).toBe(' copy  --force ')
  expect(b?.verbatim?.map(([a, z]) => b.text.slice(a, z))).toEqual([' copy  --force '])
  expect(d.body.innerHTML).toBe(before)
})
