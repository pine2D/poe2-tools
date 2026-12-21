import type { GuideBlock } from '@poe2-tools/guide-core'
import { collectBlocks, createSink } from '../extract/blocks'
import { filterSelection } from '../extract/source'
import { combineSelection, MAX_SELECTION_CHARS } from './protocol'

// 专名组件带匹配可见名称的 tooltip 标题和 poe2db 英文词条链接。
// 参考资料链接、普通强调和同名纯文本都不因此升级为实体；不跟随链接联网。
function entityMarker(el: Element, text: string): boolean {
  if (el.tagName !== 'A') return false
  const title = el.getAttribute('title')?.replace(/\s+/g, ' ').trim()
  if (title !== `${text} — hover for tooltip, click for poe2db`) return false
  try {
    const url = new URL(el.getAttribute('href') ?? '')
    return (
      url.protocol === 'https:' &&
      url.hostname === 'poe2db.tw' &&
      /^\/us\/[^/]+$/.test(url.pathname)
    )
  } catch {
    return false
  }
}

const PRIVATE =
  'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]'
export function captureSelection(
  doc: Document,
  loc: Pick<Location, 'hostname' | 'pathname' | 'href'>,
  range: Range,
): GuideBlock | null {
  const at = (host: string) => loc.hostname === host || loc.hostname.endsWith(`.${host}`)
  if (at('craftofexile.com') || (at('mobalytics.gg') && !loc.pathname.startsWith('/poe-2/')))
    return null
  if (
    range.collapsed ||
    !range.startContainer.isConnected ||
    !range.endContainer.isConnected ||
    range.toString().length > MAX_SELECTION_CHARS
  )
    return null
  const parent = (n: Node) => (n.nodeType === 1 ? (n as Element) : n.parentElement)
  if (
    parent(range.startContainer)?.closest(PRIVATE) ||
    parent(range.endContainer)?.closest(PRIVATE)
  )
    return null
  const common = parent(range.commonAncestorContainer)
  if (!common || common.closest('[data-poe2-guide-owned]')) return null
  // 跨节点选区不能借道读取编辑器；不只检查起止节点。
  for (const input of common.querySelectorAll(PRIVATE)) if (range.intersectsNode(input)) return null
  // 只克隆选中范围，浅包装保留代码或专名语义，不读祖先的其他文字。
  const fragment = range.cloneContents()
  if (!filterSelection(range, fragment)) return null
  const wrapper = common.cloneNode(false) as Element
  wrapper.appendChild(fragment)
  const root = doc.createElement('div')
  root.appendChild(wrapper)
  const sink = createSink()
  collectBlocks(root, sink, at('poe2.com') ? entityMarker : undefined)
  return combineSelection(sink.blocks)
}
