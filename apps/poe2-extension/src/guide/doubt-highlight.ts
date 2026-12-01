import type { Issue } from '@poe2-tools/guide-core'

const NUMERIC_DOUBT_KINDS: ReadonlySet<Issue['kind']> = new Set([
  'number-mismatch',
  'number-unit',
  'modifier',
])

const TERM_KIND_LABELS: Readonly<Record<string, string>> = {
  gem: '宝石',
  unique: '传奇',
  base: '物品基底',
  passive: '天赋',
  ascendancy: '升华',
  class: '职业',
  stat: '词缀',
  keyword: '游戏机制',
  jargon: '社区术语',
}

const GENERAL_NUMBER_TOKEN =
  '[+-]?(?:\\d+(?:,\\d{3})*(?:\\.\\d+)?|\\.\\d+)(?:[^\\S\\r\\n]*[%％])?(?:[^\\S\\r\\n]*(?:(?:的[^\\S\\r\\n]*)?(?:(?:触发|使用|施放|命中|尝试|重复|叠加)?次数|次)|层|秒|倍|个|点|级|阶|times?|stacks?|seconds?|sec))?'

// 与 packages/guide-core/src/percent-count.ts 保持一致：支持千分位逗号、无整数部分小数、水平空白及全角百分号。
const DETAIL_NUMBER_TOKEN = /[+-]?(?:\d+(?:,\d{3})*(?:\.\d+)?|\.\d+)[^\S\r\n]*[%％]?/g
const COUNT_AFTER_PERCENT =
  '(?:[^\\S\\r\\n]*(?:的[^\\S\\r\\n]*)?(?:(?:触发|使用|施放|命中|尝试|重复|叠加)?次数|次))?'

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 返回面向玩家的术语类别中文名（绝不暴露内部文件名或数据表名）。 */
export function termKindLabel(kind: string | undefined): string {
  return (kind && TERM_KIND_LABELS[kind]) || '游戏术语'
}

/** 是否包含数字、单位或增减修饰词类待核对提示。 */
export function hasNumericDoubt(issues: readonly Issue[]): boolean {
  return issues.some((issue) => NUMERIC_DOUBT_KINDS.has(issue.kind))
}

/** 按原文句长与显式换行（含 HTML `<br>` 提取的 breaks）决定数字/次数疑点展示方式：短单行默认上下对读，长段或多行旁挂批注并按需展开原文。 */
export function classifyDoubtLayout(
  source: string,
  issues: readonly Issue[],
  breaks?: readonly number[],
): 'short' | 'margin' | null {
  if (!hasNumericDoubt(issues)) return null
  const multiline = source.includes('\n') || Boolean(breaks && breaks.length > 0)
  return !multiline && source.length <= 120 ? 'short' : 'margin'
}

/** 构造本次疑点需要高亮的精准正则：优先只命中提示实际涉及的数值与修饰词族，避免把已一致的无关数值一并标红。 */
function buildDoubtPattern(issues: readonly Issue[]): RegExp | null {
  const parts: string[] = []
  const numericIssues = issues.filter(
    (i) => i.kind === 'number-mismatch' || i.kind === 'number-unit',
  )
  if (numericIssues.length) {
    const specific = new Set<string>()
    let hasGenericNumeric = false
    let hasConversion = false
    for (const issue of numericIssues) {
      if (issue.detail.includes('换算')) hasConversion = true
      const found = issue.detail.match(DETAIL_NUMBER_TOKEN)
      if (found && found.length > 0) {
        for (const token of found) specific.add(token.trim())
      } else {
        hasGenericNumeric = true
      }
    }
    if (specific.size > 0 && !hasGenericNumeric) {
      const ordered = [...specific].sort((a, b) => b.length - a.length)
      for (const raw of ordered) {
        const hasPercent = /[%％]$/.test(raw)
        const bare = escapeRegExp(raw.replace(/^[+-]/, '').replace(/[^\S\r\n]*[%％]$/, ''))
        // 只排除嵌套在更大数值或千分位段内（如 21,250% 里的 250%、37.5 里的 37），不排除普通英文逗号/句号紧邻的涉疑数值（如 At level 37, / (5%,37%)）
        const notMidNumberBefore = '(?<![\\d.])(?<!\\d,(?=\\d{3}(?!\\d)))'
        const notMidNumberAfter = '(?!(?:\\d|\\.\\d|,\\d{3}(?!\\d)))'
        if (hasPercent) {
          parts.push(`${notMidNumberBefore}[+-]?${bare}[^\\S\\r\\n]*[%％]${COUNT_AFTER_PERCENT}`)
        } else {
          parts.push(
            `${notMidNumberBefore}[+-]?${bare}(?:[^\\S\\r\\n]*[%％])?${COUNT_AFTER_PERCENT}${notMidNumberAfter}`,
          )
        }
      }
      if (hasConversion) parts.push('[+-]?\\d+(?:\\.\\d+)?\\s*[万千亿]')
    } else {
      parts.push(GENERAL_NUMBER_TOKEN)
      if (numericIssues.some((i) => i.kind === 'number-unit')) {
        parts.push('次数|百分比')
      }
    }
  }

  const modifierIssues = issues.filter((i) => i.kind === 'modifier')
  if (modifierIssues.length) {
    const modTokens = new Set<string>()
    for (const issue of modifierIssues) {
      const d = issue.detail
      const low = d.toLowerCase()
      let matched = false
      if (d.includes('额外') || d.includes('总增') || /\bmore\b/.test(low)) {
        for (const w of ['\\bmore\\b', '额外', '总增', '提高', '增加']) modTokens.add(w)
        matched = true
      }
      if (d.includes('总降') || /\bless\b/.test(low)) {
        for (const w of ['\\bless\\b', '总降', '降低', '减少']) modTokens.add(w)
        matched = true
      }
      if (d.includes('提高') || d.includes('增加') || /\bincreased\b/.test(low)) {
        for (const w of ['\\bincreased\\b', '提高', '增加', '额外', '总增']) modTokens.add(w)
        matched = true
      }
      if (d.includes('降低') || d.includes('减少') || /\breduced\b/.test(low)) {
        for (const w of ['\\breduced\\b', '降低', '减少', '总降']) modTokens.add(w)
        matched = true
      }
      if (!matched) {
        for (const w of [
          '\\b(?:increased|reduced|more|less)\\b',
          '额外',
          '总增',
          '总降',
          '提高',
          '降低',
          '增加',
          '减少',
        ])
          modTokens.add(w)
      }
    }
    if (modTokens.size > 0) parts.push(...modTokens)
  }

  if (!parts.length) return null
  return new RegExp(`(${parts.join('|')})`, 'gi')
}

/** 非破坏性高亮容器内文本节点中的疑点数值与修饰关键词，不改变容器的纯文本内容与既有术语节点。 */
export function highlightDoubtTokens(
  doc: Document,
  container: HTMLElement,
  issues: readonly Issue[],
): boolean {
  const pattern = buildDoubtPattern(issues)
  if (!pattern) return false
  const textNodes: Text[] = []
  const collect = (node: Node) => {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3) {
        if (child.nodeValue) textNodes.push(child as Text)
      } else if (child.nodeType === 1 && (child as Element).tagName !== 'MARK') {
        collect(child)
      }
    }
  }
  collect(container)
  let marked = false
  for (const textNode of textNodes) {
    const raw = textNode.nodeValue ?? ''
    pattern.lastIndex = 0
    if (!pattern.test(raw)) continue
    pattern.lastIndex = 0
    const frag = doc.createDocumentFragment()
    let cursor = 0
    for (const match of raw.matchAll(pattern)) {
      const start = match.index ?? 0
      if (start > cursor) frag.append(doc.createTextNode(raw.slice(cursor, start)))
      const mark = doc.createElement('mark')
      mark.className = 'doubt-diff'
      mark.textContent = match[0]
      frag.append(mark)
      cursor = start + match[0].length
      marked = true
    }
    if (cursor < raw.length) frag.append(doc.createTextNode(raw.slice(cursor)))
    textNode.replaceWith(frag)
  }
  return marked
}
