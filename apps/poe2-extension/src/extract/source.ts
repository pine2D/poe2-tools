import { excluded } from './visibility'

/** 原页面的可见性不随克隆继承。对齐首尾偏移，无法核对时放弃整个选区。 */
export function filterSelection(range: Range, clone: Node): boolean {
  const parts: { node: Text; from: number; to: number }[] = []
  const common = range.commonAncestorContainer
  const collect = (node: Node) => {
    if (node.nodeType === 3 && range.intersectsNode(node)) {
      const from = node === range.startContainer ? range.startOffset : 0
      const to = node === range.endContainer ? range.endOffset : (node.nodeValue?.length ?? 0)
      if (to > from) parts.push({ node: node as Text, from, to })
    } else for (const child of Array.from(node.childNodes)) collect(child)
  }
  collect(common)
  const copies: Text[] = []
  const copied = (node: Node) => {
    if (node.nodeType === 3 && node.nodeValue?.length) copies.push(node as Text)
    else for (const child of Array.from(node.childNodes)) copied(child)
  }
  copied(clone)
  if (parts.length !== copies.length) return false
  for (const [i, copy] of copies.entries()) {
    const part = parts[i]
    if (!part || part.node.data.slice(part.from, part.to) !== copy.data) return false
    for (let el = part.node.parentElement; el; el = el.parentElement) {
      if (excluded(el)) {
        copy.remove()
        break
      }
    }
  }
  return true
}
