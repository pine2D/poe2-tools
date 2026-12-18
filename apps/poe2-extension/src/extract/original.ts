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
  const lookup = (r: Range) => {
    const matches = Array.from(parts.values()).filter(
      (p) => p.written && p.intersects(r) && p.valid(),
    )
    const selected = r.toString().trim()
    const names = new Set(
      matches.flatMap((p) => p.terms?.filter(([zh]) => zh === selected).map(([, en]) => en) ?? []),
    )
    if (names.size === 1) return [...names][0] ?? ''
    const exact = matches.find(
      (p) => !(p instanceof Paragraph) && p.local && p.written?.includes(r.toString().trim()),
    )
    if (exact) return exact.english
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
    async (block, signal, localOnly) => {
      // 后台休眠后要先恢复当前文档的攻略连接，再由原来的划词通道核对授权。
      if (!(await ensureConnected())) return { ok: false, message: '无法连接扩展，请刷新攻略页。' }
      return requestSelection(block, signal, localOnly)
    },
    {
      guide: true,
      translated,
    },
  )
  return () => {
    selection.destroy()
    delete state.__guideEnglish
  }
}
