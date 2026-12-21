import type { Matcher, PreparedBlock, TermSpan } from '@poe2-tools/guide-core'

// 原页在本小节找指代，后台按相同规则核对可送译的原词和本服译名。
export const references = [
  {
    short: /\bstones?\b/i,
    full: /\bwaystones?\b/i,
    conflict:
      /\b(?:(?!waystones?\b)[a-z]+stones?|(?:soul|skill|spirit|precious|support) stones?|stone (?:tablets?|golems?))\b/i,
    name: 'Waystone',
  },
  {
    short: /\boverseers?\b(?!\s+tablets?\b)/i,
    full: /\boverseer tablets?\b/i,
    conflict: /\b(?:kill|defeat|fight|boss|monsters?)\b/i,
    name: 'Overseer Tablet',
  },
]

export function confirmReferences(
  block: PreparedBlock,
  refs: readonly [string, string][],
  matcher: Matcher,
) {
  const hints: string[] = []
  for (const [word, name] of refs) {
    const rule = references.find((r) => r.name === name)
    if (!rule || rule.conflict.test(block.source) || rule.short.exec(block.source)?.[0] !== word)
      continue
    const term = matcher
      .find(name, { entities: [[0, name.length]] })
      .find((t) => t.start === 0 && t.end === name.length && t.status === 'confirmed')
    if (!term) continue
    let added = false
    for (const m of block.source.matchAll(new RegExp(rule.short, 'gi'))) {
      if (addReference(block, term, m.index, m[0])) added = true
    }
    if (added) hints.push(`${word} 指 ${name}（${term.zh}）`)
  }
  return hints
}

// 不跨越链接、检索式或其他完整名称。候选和明确的术语不被简称覆盖。
function addReference(b: PreparedBlock, term: TermSpan, start: number, en: string) {
  const end = start + en.length
  if (b.protectedRanges.some(([a, z]) => start < z && a < end)) return false
  if (b.terms.some((t) => start < t.end && t.start < end && t.status !== 'hint')) return false
  b.terms = b.terms.filter((t) => t.end <= start || t.start >= end)
  b.terms.push({ ...term, start, end, en, entryId: `ref:${term.entryId}` })
  b.terms.sort((a, b) => a.start - b.start)
  return true
}

// Standard 也是普通形容词，仅承接本段已经确认的联盟名，不借用标题或旁文。
export function confirmLeague(b: PreparedBlock) {
  const league = b.terms.find(
    (t) => t.entryId === 'kw:mode-standard-league' && t.status === 'confirmed',
  )
  if (!league || b.terms.some((t) => t.entryId === 'kw:mode-standard-mode')) return
  // 每段只有一份术语表。其余同形词也必须都指联盟，否则只保留完整名称。
  const starts: number[] = []
  for (const { index, 0: word } of b.source.matchAll(/\bstandard\b/gi)) {
    if (b.terms.some((t) => t.entryId === league.entryId && t.start === index)) continue
    if (b.protectedRanges.some(([a, z]) => a <= index && index < z)) continue
    if (
      word !== 'Standard' ||
      !/\b(?:in|to|on|play|playing)[ \t]+$/i.test(b.source.slice(0, index)) ||
      !/^(?:\s*(?:[.,;:!?)]|$)|\s+(?:if|when|after|and|or|instead|again)\b)/.test(
        b.source.slice(index + word.length),
      )
    )
      return
    starts.push(index)
  }
  for (const start of starts) addReference(b, league, start, 'Standard')
}
