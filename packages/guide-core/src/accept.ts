import { checkTranslation } from './check'
import type { PreparedBlock } from './prepare'
import type { Issue } from './types'
import { restore } from './verbatim'

export type TranslationAcceptance =
  | { accepted: true; text: string; issues: Issue[] }
  | { accepted: false; reason: string }

// 只解码用于检查的副本；译文始终作为纯文本显示，不解析 HTML。
function inspectText(text: string): string {
  let current = text
  for (let i = 0; i < 5; i++) {
    const next = current.replace(
      /&(?:amp|lt|gt|quot|apos|#(?:x[0-9a-f]{1,6}|[0-9]{1,7}));/gi,
      (whole) => {
        const name = whole.slice(1, -1).toLowerCase()
        const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
        if (named[name]) return named[name]
        const n = name.startsWith('#x') ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1))
        return n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole
      },
    )
    if (next === current) break
    current = next
  }
  return current
}
const protocol = (text: string) =>
  /<\/?(?:s|t|m|context|quoted-stat)(?=[\s/>]|$)/i.test(inspectText(text))
const rejected = (detail: string): TranslationAcceptance => ({
  accepted: false,
  reason: `译文格式异常：${detail}`,
})

// 只拦截成段复读或相邻长句复读，保留短口令及原文中有意重复的句子。
function repeated(text: string) {
  const compact = text.replace(/\s+/g, '')
  const half = compact.length / 2
  if (half >= 8 && Number.isInteger(half) && compact.slice(0, half) === compact.slice(half))
    return true
  const sentences = text
    .split(/[。！？!?\n]+|\.(?:\s+|$)/)
    .map((s) => s.trim())
    .filter(Boolean)
  return sentences.some((s, i) => s.length >= 8 && s === sentences[i - 1])
}

// 交付和读旧缓存走同一检查。先恢复链接与代码，再对照源文，保留比较符和导航箭头。
function formatError(block: PreparedBlock, text: string) {
  const source = inspectText(block.source)
  const output = inspectText(text)
  const markup = /<\/?[a-z][^<>\n]*>|[<>〚〛]/gi
  const allowed = [...(source.match(markup) ?? [])]
  for (const mark of output.match(markup) ?? []) {
    const index = allowed.indexOf(mark)
    if (index < 0) return rejected('出现多余标记')
    allowed.splice(index, 1)
  }
  if (/[\u3400-\u9fff]/.test(output) && repeated(output) && !repeated(source))
    return rejected('译文重复')
}

/** 原始单段的协议边界：源文同形文字必须经本次占位恢复，不能被模型伪造。 */
export function acceptTranslation(
  block: PreparedBlock,
  raw: string,
  finishReason: string | null,
): TranslationAcceptance {
  if (!raw.trim()) return rejected('没有可用正文')
  if (finishReason === 'length') return rejected('服务输出被截断')
  if (protocol(raw)) return rejected('残留内部标记')
  const tokens = block.restoreTokens ?? block.tokens
  const rest = raw.replace(/⟦(0|[1-9]\d*)⟧/g, (whole, n: string) =>
    tokens[Number(n)] === undefined ? whole : '',
  )
  if (/[⟦⟧]/.test(inspectText(rest))) return rejected('存在未知或不完整的占位符')
  const restored = restore(raw, tokens)
  if (restored.missing.length || restored.duplicated.length) return rejected('保护内容缺失或重复')
  const error = formatError(block, restored.text)
  if (error) return error
  return {
    accepted: true,
    text: restored.text,
    issues: checkTranslation(block, restored.text, restored, finishReason),
  }
}

/** 缓存是已恢复文本；先扣除来自源文的合法保护片段，再检查残留协议。 */
export function acceptCachedTranslation(
  block: PreparedBlock,
  text: string,
  previous: readonly Issue[],
): TranslationAcceptance {
  if (!text.trim()) return rejected('缓存没有正文')
  if (
    previous.some(
      (i) => i.kind === 'placeholder' || i.kind === 'truncated' || i.kind === 'block-missing',
    )
  )
    return rejected('缓存包含未通过的格式检查')
  let remaining = text
  for (const token of [...(block.restoreTokens ?? block.tokens)].sort(
    (a, b) => b.length - a.length,
  )) {
    if (!remaining.includes(token)) return rejected('缓存缺少受保护的原文内容')
    remaining = remaining.replace(token, '')
  }
  if (protocol(remaining) || /[⟦⟧]/.test(inspectText(remaining)))
    return rejected('缓存残留内部标记或占位符')
  const error = formatError(block, text)
  if (error) return error
  const issues = checkTranslation(block, text, { missing: [], duplicated: [] }, 'stop')
  return { accepted: true, text, issues }
}
