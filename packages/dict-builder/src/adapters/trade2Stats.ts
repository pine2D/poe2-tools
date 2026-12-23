// 官方交易站 /api/trade2/data/stats：按分组和 ID 对齐，只有两侧的原句都唯一时才收录。
import { type Locale, type StatEntry, type StatsDict, templateKey } from '@poe2-tools/build-core'
import { isStatPlaceholder } from '../stat-signature.mjs'
import { countPlaceholders } from '../util/json'
import { stripTradeSuffix } from './tradeSuffix'

export interface Trade2StatEntry {
  id: string
  text: string
  type: string
}

export interface Trade2StatsResponse {
  result: Array<{ id: string; label: string; entries: Trade2StatEntry[] }>
}

export interface StatsBuildInput {
  en: Trade2StatsResponse
  target: Trade2StatsResponse
  locale: Locale
  orderOverrides: Record<string, number[]>
  meta: { source: string; gameVersion: string; fetchedAt: string }
  /** 原始快照供审计时保留上游占位，展示与导出均不使用占位内容。 */
  preservePlaceholders?: boolean
}

export interface MultiPlaceholderEntry {
  key: string
  en: string
  text: string
}

// 保留既有占位符顺序表的 <id>#0 键。
export interface StatsAudit {
  enIds: number
  targetIds: number
  joined: number
  missingInTarget: number
  groupMismatch: number
  placeholderMismatch: string[]
  duplicateIds: number
  ambiguousIds: string[]
  ambiguousTemplates: string[]
  multiPlaceholder: number
  multiPlaceholderIds: MultiPlaceholderEntry[]
  orderApplied: number
  residualSuffix: string[]
  mergedSameText: number
  // 跳过不印在装备上的 pseudo 组，以及网站词典不能用作译文的占位内容。
  excludedEntries: number
  // 固定数字只作核对，不能将其改作可替换的占位符。
  literalNumber: number
  literalNumberIds: MultiPlaceholderEntry[]
  // 国服未翻译、译文与原文字面相同的词缀条数
  untranslatedSameAsEn: number
  // 同键既有译文又有未翻译条目时，被移到末尾的未翻译条目数
  untranslatedDemoted: number
  // stat-order.json 里没有被任何输出条目消费的键
  unusedOrderKeys: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireString(value: unknown, where: string): string {
  if (typeof value !== 'string') throw new Error(`trade2 stats 形态不对：${where} 不是字符串`)
  return value
}

export function parseTrade2Stats(raw: unknown): Trade2StatsResponse {
  if (!isRecord(raw) || !Array.isArray(raw.result))
    throw new Error('trade2 stats 形态不对：缺少 result 数组')
  const result = raw.result.map((group, g) => {
    const where = `result[${g}]`
    if (!isRecord(group) || !Array.isArray(group.entries))
      throw new Error(`trade2 stats 形态不对：${where}.entries 不是数组`)
    const entries = group.entries.map((entry, e) => {
      const at = `${where}.entries[${e}]`
      if (!isRecord(entry)) throw new Error(`trade2 stats 形态不对：${at} 不是对象`)
      return {
        id: requireString(entry.id, `${at}.id`),
        text: requireString(entry.text, `${at}.text`),
        type: requireString(entry.type, `${at}.type`),
      }
    })
    return {
      id: requireString(group.id, `${where}.id`),
      label: requireString(group.label, `${where}.label`),
      entries,
    }
  })
  return { result }
}

interface Occurrence {
  group: string
  type: string
  text: string
}

// pseudo 组是交易站筛选器的聚合项（如 "# Desecrated Prefix Modifiers"），从不印在装备上；
// 其中的词条会抢在 explicit 之前被索引并产出错译，整组跳过
function textsById(response: Trade2StatsResponse): Map<string, Occurrence[]> {
  const map = new Map<string, Occurrence[]>()
  for (const group of response.result) {
    if (group.id === 'pseudo') continue
    for (const entry of group.entries) {
      const occurrence: Occurrence = { group: group.id, type: entry.type, text: entry.text }
      const list = map.get(entry.id)
      if (list === undefined) map.set(entry.id, [occurrence])
      else list.push(occurrence)
    }
  }
  return map
}

function countPseudoEntries(response: Trade2StatsResponse): number {
  let count = 0
  for (const group of response.result) {
    if (group.id === 'pseudo') count += group.entries.length
  }
  return count
}

// 交易站个别词条把说明写成多行（如 "Recover #% of Life\nevery 4 seconds"）；折成单行再剥后缀，
// 避免换行混进编号行。换行两侧都是 CJK 字符时直接相连（中文不用空格分词），否则留一个空格
const CJK = /[　-〿㐀-䶿一-鿿豈-﫿＀-￯]/
function foldMultiline(text: string): string {
  const parts = text.split(/\s*\r?\n\s*/)
  let folded = parts[0] ?? ''
  for (const part of parts.slice(1)) {
    const direct = CJK.test(folded.slice(-1)) && CJK.test(part.charAt(0))
    folded = direct ? `${folded}${part}` : `${folded} ${part}`
  }
  return folded.trim()
}

// 剥离后仍以短括号词结尾：可能是名单没收录的新后缀，只作审计信号
const RESIDUAL_SUFFIX = /[（(][^（()）]{1,10}[)）]\s*$/u

// 同一模板键下既有译文也有未翻译（text === en）的条目时，把未翻译的排到最后，避免它们抢先进入索引
// （如 "Eldritch Battery" 既是 keystone 词缀又是 stat_3831171903 的选项值，后者国服未翻译）
function demoteUntranslated(entries: StatEntry[]): number {
  const translatedKeys = new Set<string>()
  for (const entry of entries) {
    if (entry.text !== entry.en) translatedKeys.add(templateKey(entry.en))
  }
  const kept: StatEntry[] = []
  const demoted: StatEntry[] = []
  for (const entry of entries) {
    if (entry.text === entry.en && translatedKeys.has(templateKey(entry.en))) demoted.push(entry)
    else kept.push(entry)
  }
  entries.splice(0, entries.length, ...kept, ...demoted)
  return demoted.length
}

export function buildStatsDict(input: StatsBuildInput): { dict: StatsDict; audit: StatsAudit } {
  const en = textsById(input.en)
  const target = textsById(input.target)
  const entries: StatEntry[] = []
  const seen = new Set<string>()
  const usedOrderKeys = new Set<string>()
  const audit: StatsAudit = {
    enIds: en.size,
    targetIds: target.size,
    joined: 0,
    missingInTarget: 0,
    groupMismatch: 0,
    placeholderMismatch: [],
    duplicateIds: 0,
    ambiguousIds: [],
    ambiguousTemplates: [],
    multiPlaceholder: 0,
    multiPlaceholderIds: [],
    orderApplied: 0,
    residualSuffix: [],
    mergedSameText: 0,
    excludedEntries: countPseudoEntries(input.en),
    literalNumber: 0,
    literalNumberIds: [],
    untranslatedSameAsEn: 0,
    untranslatedDemoted: 0,
    unusedOrderKeys: [],
  }
  const pairs: Array<{ id: string; enStripped: string; textStripped: string }> = []
  const ambiguous = new Set<string>()
  const english = (row: Occurrence) => stripTradeSuffix(foldMultiline(row.text), 'en')
  for (const [id, enList] of en) {
    const targetList = target.get(id)
    if (targetList === undefined) {
      audit.missingInTarget += 1
      continue
    }
    const occurrence = enList[0]
    const local = targetList[0]
    if (!occurrence || !local) throw Error('词缀分组为空')
    if (enList.length > 1 || targetList.length > 1) audit.duplicateIds++
    const sameGroup = (row: Occurrence) =>
      row.group === occurrence.group && row.type === occurrence.type
    if (!enList.every(sameGroup) || !targetList.every(sameGroup)) {
      audit.groupMismatch++
      for (const row of enList) ambiguous.add(templateKey(english(row)))
      continue
    }
    // 两服出现次序和条数都不能证明变体对应。只合并逐字相同的重复项。
    if (
      enList.some((row) => row.text !== occurrence.text) ||
      targetList.some((row) => row.text !== local.text)
    ) {
      audit.ambiguousIds.push(id)
      for (const row of enList) ambiguous.add(templateKey(english(row)))
      continue
    }
    pairs.push({
      id,
      enStripped: english(occurrence),
      textStripped: stripTradeSuffix(foldMultiline(local.text), input.locale),
    })
  }
  // 缺少对象 ID 的调用方按模板查找。不能让冲突项被别的 ID 悄悄补回。
  audit.ambiguousTemplates = [...ambiguous].sort()
  for (const { id, enStripped, textStripped } of pairs) {
    if (ambiguous.has(templateKey(enStripped))) continue
    const key = `${id}#0`
    // 原始投影保留上游占位供扩展审计。网站缺项由翻译器保留英文并计为未命中。
    if (!input.preservePlaceholders && isStatPlaceholder(enStripped, textStripped)) {
      audit.excludedEntries += 1
      continue
    }
    const enCount = countPlaceholders(enStripped)
    // 占位符个数不一致：不输出（运行期本就 fail-closed），order 也救不了
    if (enCount !== countPlaceholders(textStripped)) {
      audit.placeholderMismatch.push(key)
      continue
    }
    // 仅用已核对的占位顺序，不再按变体出现位置分配译文。
    const orderKey =
      input.orderOverrides[key] !== undefined
        ? key
        : input.orderOverrides[id] !== undefined
          ? id
          : null
    const order = orderKey === null ? undefined : input.orderOverrides[orderKey]
    const entry: StatEntry =
      order === undefined
        ? { id, en: enStripped, text: textStripped }
        : { id, en: enStripped, text: textStripped, order }
    // 同一模板键且译文相同（explicit / fractured / crafted… 分组间的同文本词缀）只留先出现的一条
    const mergeKey = JSON.stringify([templateKey(entry.en), entry.text, entry.order])
    if (seen.has(mergeKey)) {
      audit.mergedSameText += 1
      continue
    }
    seen.add(mergeKey)
    // 以下审计只统计真正输出的条目
    if (orderKey !== null) {
      usedOrderKeys.add(orderKey)
      audit.orderApplied += 1
    }
    if (RESIDUAL_SUFFIX.test(enStripped) || RESIDUAL_SUFFIX.test(textStripped))
      audit.residualSuffix.push(key)
    if (enCount >= 2) {
      audit.multiPlaceholder += 1
      audit.multiPlaceholderIds.push({ key, en: enStripped, text: textStripped })
    }
    if (/\d/.test(entry.en)) {
      audit.literalNumber += 1
      audit.literalNumberIds.push({ key, en: enStripped, text: textStripped })
    }
    if (textStripped === enStripped) audit.untranslatedSameAsEn += 1
    entries.push(entry)
    audit.joined += 1
  }
  for (const orderKey of Object.keys(input.orderOverrides)) {
    if (!usedOrderKeys.has(orderKey)) audit.unusedOrderKeys.push(orderKey)
  }
  audit.untranslatedDemoted = demoteUntranslated(entries)
  return {
    dict: {
      _meta: {
        ...input.meta,
        tier: 'primary',
        count: entries.length,
      },
      entries,
    },
    audit,
  }
}
