import {
  type GuideDictionary,
  type GuideEntry,
  normalizeName,
  type PreparedBlock,
  protect,
} from '@poe2-tools/guide-core'
import { confirmLeague } from './references'
import type { Locale } from './sites'

// 只借用任务表和物品表的完整多词专名，不把单词和悬停说明扩散到正文。
export function readerDictionary(dict: GuideDictionary): GuideDictionary {
  const entries = [...dict.entries]
  for (const [key, zh] of dict.readerNames ?? []) {
    const item = key.startsWith('item:')
    if ((!item && !key.startsWith('quest:')) || !zh) continue
    const en = key.slice(key.indexOf(':') + 1)
    if (!/^[A-Z].* [A-Z]/.test(en) || !nameOnly.test(en)) continue
    entries.push({ id: key, en, zh, kind: item ? 'base' : 'quest', tier: 'gray' })
  }
  return { ...dict, entries }
}

// 先按原等级查官方完整奖励，不能用无等级名称推导译文，也不能只截取范围的第一个数字。
const reward =
  /\b(Uncut [a-z]+ Gem)[ \t]+(?:\(Level[ \t]+(\d+)\)|(?:Lvl?\.?|Level)[ \t]*(\d+))(?![\w+%]|[.,]\d|[ \t]*[-–—/]\s*(?:Lv|Level|\d))/gi
export function readerRewards(dict: GuideDictionary) {
  const names = new Map<string, string>()
  for (const [en, zh] of dict.details ?? [])
    if (/^Uncut \w+ Gem \(Level \d+\)$/.test(en)) names.set(normalizeName(en), zh)
  return (text: string) =>
    Array.from(text.matchAll(reward)).flatMap((m) => {
      const zh = names.get(normalizeName(`${m[1]} (Level ${m[2] ?? m[3]})`))
      return zh ? [{ start: m.index, end: m.index + m[0].length, zh }] : []
    })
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
export function protectGameNames(b: PreparedBlock, locale?: Locale) {
  confirmLeague(b)
  const ranges = [...b.protectedRanges]
  const values = new Map(ranges.map(([start], i) => [start, (b.restoreTokens ?? b.tokens)[i]]))
  const add = (start: number, end: number, zh?: string) => {
    if (ranges.some(([a, z]) => start < z && a < end)) return
    ranges.push([start, end])
    values.set(start, zh ?? b.source.slice(start, end))
    return true
  }
  const previous = ranges.length
  // 装备说明常省略 Damage。只认完整短语的边界，不截断后面的异常状态、击中或完整天赋名。
  if (locale) {
    for (const m of b.source.matchAll(
      /\barmou?r applies to elemental(?=$|[.,;:!?)}\]]|\s+(?:on|is|will|would|can)\b)/gi,
    )) {
      const end = m.index + m[0].length
      if (
        b.terms.some((t) => t.start < end && m.index < t.end && (t.start < m.index || t.end > end))
      )
        continue
      const zh = locale === 'zh-TW' ? '護甲套用至元素傷害' : '护甲适用于元素伤害'
      if (add(m.index, end, zh)) {
        // 复用词缀说明，排序后与实际占位编号对齐。手工简写没有对应的单条词缀 ID。
        b.statEvidence ??= []
        b.statEvidence.push({ start: m.index, end, en: m[0], zh, token: -1, evidence: [] })
      }
    }
  }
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
    const plural =
      t.entryId.startsWith('item:') && normalizeName(surface) === normalizeName(`${t.en}s`)
    if (!plural && normalizeName(surface) !== normalizeName(t.en)) return true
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
