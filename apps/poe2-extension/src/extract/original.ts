import { equippedNames, nameOnly } from '../guide/names'
import { installSelection } from '../selection/bubble'
import { requestSelection } from '../selection/client'
import { Paragraph, type Part } from './native'

// 译文与原文通常无法按字符对齐。选中局部中文时展示所属文字节点的完整英文。
export function originalSelection(
  parts: Map<Text, Part>,
  translated: (range: Range) => string = () => '',
  ensureConnected: () => Promise<boolean> = async () => true,
) {
  const state = globalThis as { __poe2Selection?: unknown; __guideEnglish?: (r: Range) => string }
  const lookup = (r: Range, whole = false) => {
    const matches = Array.from(parts.values()).filter(
      (p) => p.written && p.intersects(r) && p.valid(),
    )
    const selected = r.toString().trim()
    // 译文中保留的英文名仍可单独查词，不把整段原文当作选中的名称。
    if (!whole && nameOnly.test(selected)) return ''
    const names = new Set(
      matches.flatMap((p) => p.terms?.filter(([zh]) => zh === selected).map(([, en]) => en) ?? []),
    )
    if (!whole && names.size === 1) return [...names][0] ?? ''
    const exact = matches.find(
      (p) => !(p instanceof Paragraph) && p.local && p.written?.includes(r.toString().trim()),
    )
    if (!whole && exact) return exact.english
    return matches
      .filter(
        (p, _, all) =>
          !all.some(
            (other) => other !== p && other instanceof Paragraph && other.host.contains(p.node),
          ),
      )
      .map((p) => p.english)
      .join(' ')
      .trim()
  }
  state.__guideEnglish = lookup
  const selection = installSelection(
    document,
    window,
    async (block, signal, action, target, remember) => {
      // 后台休眠后要先恢复当前文档的攻略连接，再由原来的划词通道核对授权。
      if (!(await ensureConnected())) return { ok: false, message: '无法连接扩展，请刷新攻略页。' }
      return requestSelection(block, signal, action, target, remember)
    },
    {
      guide: true,
      translated,
      paragraph: (range) => lookup(range, true),
      hover(element) {
        // 只检查指针下的已写入正文，不扫描或选择整页。
        for (const part of parts.values()) {
          if (!part.written) continue
          const host = part instanceof Paragraph ? part.host : part.node.parentElement
          if (!host?.contains(element) || !part.valid()) continue
          const r = document.createRange()
          const term = element.closest('b,strong,a,em,span')
          r.selectNodeContents(
            term && host.contains(term) ? term : part instanceof Paragraph ? host : part.node,
          )
          if (lookup(r)) return r
        }
      },
      gameName(range) {
        const name = range.toString().trim()
        if (!nameOnly.test(name)) return false
        for (const p of parts.values()) {
          if (!p.intersects(range) || !p.valid()) continue
          if (p.written && p.english.includes(name)) return true
          if (
            p.local &&
            p.text === name &&
            (p.scope || p.gem || p.node.parentElement?.closest('a'))
          )
            return true
          for (const match of p.english.matchAll(equippedNames)) if (match[1] === name) return true
        }
        return false
      },
    },
  )
  return () => {
    selection.destroy()
    delete state.__guideEnglish
  }
}
