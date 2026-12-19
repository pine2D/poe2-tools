import { ORB_1A_FACETS, SYMBOLS } from '@poe2-tools/ui-theme/motif'

const SVG_NS = 'http://www.w3.org/2000/svg'

/** 1A · 悬星白金芯迷你矢量徽标（纯内联 SVG，零位图，装饰不读屏） */
export function brandMark(doc: Document, size: number): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', SYMBOLS.gem.viewBox)
  svg.setAttribute('width', String(size))
  svg.setAttribute('height', String(size))
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  svg.setAttribute('class', 'brand-mark')
  for (const [fill, d] of ORB_1A_FACETS) {
    const path = doc.createElementNS(SVG_NS, 'path')
    path.setAttribute('fill', fill)
    path.setAttribute('d', d)
    svg.append(path)
  }
  return svg
}
