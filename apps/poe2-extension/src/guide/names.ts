import {
  type GuideDictionary,
  type GuideEntry,
  normalizeName,
  type PreparedBlock,
  protect,
} from '@poe2-tools/guide-core'

// 任务表也收录地名、人名。只借用完整的多词专名，不把单词和悬停说明扩散到正文。
export function readerDictionary(dict: GuideDictionary): GuideDictionary {
  const entries = [...dict.entries]
  for (const [key, zh] of dict.readerNames ?? []) {
    if (!key.startsWith('quest:') || !zh) continue
    const en = key.slice(6)
    if (!/^[A-Z].* [A-Z]/.test(en) || !nameOnly.test(en)) continue
    entries.push({ id: key, en, zh, kind: 'quest', tier: 'gray' })
  }
  return { ...dict, entries }
}

const gameKinds = new Set<GuideEntry['kind']>([
  'gem',
  'passive',
  'ascendancy',
  'class',
  'unique',
  'base',
  'quest',
])
// 选中完整名称才提供解释。整句、网址、代码等仍走原有划词流程。
export const nameOnly =
  /^(?=.*[a-z])[A-Z][A-Za-z'’-]*(?: (?:of |the |and |at |in |to |for )?[A-Z][A-Za-z'’-]*)*$/

export const equippedNames =
  /\b(?:[Uu]se|[Ee]quip|[Ss]ocket|[Ll]ink) ((?:[A-Z][a-z][\w'’-]* (?:of (?:the )?)?)+(?:[A-Z][a-z][\w'’-]*|[IV]+))\b/g

// 用原有占位符和本服还原表固定名称，写回、缓存与划词共用同一份保护内容。
export function protectGameNames(b: PreparedBlock) {
  const ranges = [...b.protectedRanges]
  const values = new Map(ranges.map(([start], i) => [start, (b.restoreTokens ?? b.tokens)[i]]))
  const add = (start: number, end: number, zh?: string) => {
    if (ranges.some(([a, z]) => start < z && a < end)) return
    ranges.push([start, end])
    values.set(start, zh ?? b.source.slice(start, end))
  }
  const previous = ranges.length
  // 装配动作后的多词名称必须整项命中。只命中其中一个词不能拆译。
  for (const m of b.source.matchAll(equippedNames)) {
    const name = m[1] as string
    const end = m.index + m[0].length
    const start = end - name.length
    if (!b.terms.some((t) => t.start <= start && end <= t.end)) add(start, end)
  }
  b.terms = b.terms.filter((t) => {
    if (ranges.some(([a, z]) => a <= t.start && t.end <= z)) return false
    const surface = b.source.slice(t.start, t.end)
    if (normalizeName(surface) !== normalizeName(t.en)) return true
    if (t.status === 'candidates' && nameOnly.test(surface)) add(t.start, t.end)
    if (!t.kind || !gameKinds.has(t.kind)) return true
    // 缺少该阶完整词条时不能借用无阶名称，更不能让模型重写阶数。
    const rank = t.kind === 'gem' && /^[ \t]+(?:I{1,3}|IV|V)\b/.exec(b.source.slice(t.end))
    if (rank) {
      add(t.start, t.end + rank[0].length)
      return false
    }
    if (t.status === 'confirmed' && (/^[A-Z]/.test(surface) || surface.includes(' ')))
      add(t.start, t.end, t.zh)
    return true
  })
  if (ranges.length === previous) return
  ranges.sort(([a], [b]) => a - b)
  const { text, tokens } = protect(b.source, ranges)
  b.protectedText = text
  b.tokens = tokens
  b.protectedRanges = ranges
  b.restoreTokens = ranges.map(([start], i) => values.get(start) ?? (tokens[i] as string))
  for (const q of b.statEvidence ?? []) q.token = ranges.findIndex(([start]) => start === q.start)
}
