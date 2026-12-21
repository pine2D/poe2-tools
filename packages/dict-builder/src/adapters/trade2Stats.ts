// 官方交易站 /api/trade2/data/stats：三服 stat id 同构，按 id 对齐即可得到 en → 目标语言的词缀模板。
import { type Locale, type StatEntry, type StatsDict, templateKey } from '@poe2-tools/build-core'
import recovery from '../../../../data/dict/_overrides/recovery-stat.json' with { type: 'json' }
import { isStatPlaceholder } from '../stat-signature.mjs'
import { countPlaceholders } from '../util/json'
import { toLiteralVariant } from './literalNumbers'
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
  winners: Record<string, string>
  meta: { source: string; gameVersion: string; fetchedAt: string }
  /** 展示／导入保留固定数字；省略时沿用旧 .build 的数字归一化投影。 */
  preserveLiteralNumbers?: boolean
}

export interface MultiPlaceholderEntry {
  key: string
  en: string
  text: string
}

export interface LiteralSkip extends MultiPlaceholderEntry {
  reason: 'ambiguous' | 'mismatch'
}

// 键形式 <id>#<k>：k 是该 id 在组内第几次出现（Area / Map 语境变体）
export interface StatsAudit {
  retained?: string[]
  enIds: number
  targetIds: number
  joined: number
  missingInTarget: number
  groupMismatch: number
  placeholderMismatch: string[]
  duplicateIds: number
  multiPlaceholder: number
  multiPlaceholderIds: MultiPlaceholderEntry[]
  orderApplied: number
  residualSuffix: string[]
  mergedSameText: number
  // 跳过不印在装备上的 pseudo 组，以及网站词典不能用作译文的占位内容。
  excludedEntries: number
  // 含字面数字（如 "per 20 Dexterity"）的词缀数；能对应的已改写成全归一化变体（literalVariant），
  // 对应不上的保持原样并列在 literalSkipped（消费端永远匹配不上）
  literalNumber: number
  literalNumberIds: MultiPlaceholderEntry[]
  literalVariant: number
  literalSkipped: LiteralSkip[]
  // 国服未翻译、译文与原文字面相同的词缀条数
  untranslatedSameAsEn: number
  // 同键既有译文又有未翻译条目时，被移到末尾的未翻译条目数
  untranslatedDemoted: number
  // stat-order.json 里没有被任何输出条目消费的键
  unusedOrderKeys: string[]
  // stat-winners.json 里没有对上任何条目的键
  unusedWinnerKeys: string[]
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

// 同一 id 可在组内出现两次（Area / Map 语境变体）：按出现顺序收集，三服按"第 k 次出现"对齐；
// 顺带记录所属分组，供跨服核对（同一 id 目前只在一个分组出现，突变即审计告警）
interface Occurrence {
  group: string
  text: string
}

// pseudo 组是交易站筛选器的聚合项（如 "# Desecrated Prefix Modifiers"），从不印在装备上；
// 其中的词条会抢在 explicit 之前被索引并产出错译，整组跳过
function textsById(response: Trade2StatsResponse): Map<string, Occurrence[]> {
  const map = new Map<string, Occurrence[]>()
  for (const group of response.result) {
    if (group.id === 'pseudo') continue
    for (const entry of group.entries) {
      const occurrence: Occurrence = { group: group.id, text: entry.text }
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

function variantKey(id: string, k: number): string {
  return `${id}#${k}`
}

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
    multiPlaceholder: 0,
    multiPlaceholderIds: [],
    orderApplied: 0,
    residualSuffix: [],
    mergedSameText: 0,
    excludedEntries: countPseudoEntries(input.en),
    literalNumber: 0,
    literalNumberIds: [],
    literalVariant: 0,
    literalSkipped: [],
    untranslatedSameAsEn: 0,
    untranslatedDemoted: 0,
    unusedOrderKeys: [],
    unusedWinnerKeys: [],
  }
  for (const [id, enList] of en) {
    const targetList = target.get(id)
    if (targetList === undefined) {
      audit.missingInTarget += 1
      continue
    }
    if (enList.length > 1) audit.duplicateIds += 1
    // 第 k 次出现所属分组必须两边一致，否则 k 对齐无意义
    const groupsAgree = enList.every((occurrence, k) => {
      const counterpart = targetList[k]
      return counterpart === undefined || counterpart.group === occurrence.group
    })
    if (!groupsAgree) {
      audit.groupMismatch += 1
      continue
    }
    for (const [k, occurrence] of enList.entries()) {
      const targetText = targetList[k]?.text
      if (targetText === undefined) {
        audit.missingInTarget += 1
        continue
      }
      const key = variantKey(id, k)
      const enStripped = stripTradeSuffix(foldMultiline(occurrence.text), 'en')
      const textStripped = stripTradeSuffix(foldMultiline(targetText), input.locale)
      // 原始投影保留上游占位供扩展审计。网站缺项由翻译器保留英文并计为未命中。
      if (!input.preserveLiteralNumbers && isStatPlaceholder(enStripped, textStripped)) {
        audit.excludedEntries += 1
        continue
      }
      const enCount = countPlaceholders(enStripped)
      // 占位符个数不一致：不输出（运行期本就 fail-closed），order 也救不了
      if (enCount !== countPlaceholders(textStripped)) {
        audit.placeholderMismatch.push(key)
        continue
      }
      // order 只来自覆盖表：精确键 <id>#<k>；第 0 个变体也接受不带 #k 的键
      const orderKey =
        input.orderOverrides[key] !== undefined
          ? key
          : k === 0 && input.orderOverrides[id] !== undefined
            ? id
            : null
      const order = orderKey === null ? undefined : input.orderOverrides[orderKey]
      const draft: StatEntry =
        order === undefined
          ? { id, en: enStripped, text: textStripped }
          : { id, en: enStripped, text: textStripped, order }
      // 字面数字改写成全归一化变体；对应不上的保持原样并记审计
      const literal = toLiteralVariant(draft)
      const entry =
        !input.preserveLiteralNumbers && literal.kind === 'variant' ? literal.entry : draft
      // 同一模板键且译文相同（explicit / fractured / crafted… 分组间的同文本词缀）只留先出现的一条
      const mergeKey = JSON.stringify([templateKey(entry.en), entry.text])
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
      if (literal.kind !== 'unchanged') {
        audit.literalNumber += 1
        audit.literalNumberIds.push({ key, en: enStripped, text: textStripped })
      }
      if (!input.preserveLiteralNumbers && literal.kind === 'variant') audit.literalVariant += 1
      if (literal.kind === 'skipped')
        audit.literalSkipped.push({
          key,
          en: enStripped,
          text: textStripped,
          reason: literal.reason,
        })
      if (textStripped === enStripped) audit.untranslatedSameAsEn += 1
      entries.push(entry)
      audit.joined += 1
    }
  }
  // 1.0.0c 跨服换号，旧装备仍有变量。严格限定新 ID 和整句，不改写当前来源。
  const replacement = en.get(recovery.replacement.id)
  if (
    replacement?.length === 1 &&
    replacement[0]?.text === recovery.replacement.en &&
    !en.has(recovery.id) &&
    !entries.some((row) => row.en === recovery.en)
  ) {
    entries.push({ id: recovery.id, en: recovery.en, text: recovery[input.locale] })
    audit.retained = [recovery.id]
  }
  for (const orderKey of Object.keys(input.orderOverrides)) {
    if (!usedOrderKeys.has(orderKey)) audit.unusedOrderKeys.push(orderKey)
  }
  audit.untranslatedDemoted = demoteUntranslated(entries)
  // 仲裁同键冲突：把 winners 指定的 id 移到该模板键所有条目最前，相对顺序其余不变
  for (const [winnerKey, winnerId] of Object.entries(input.winners)) {
    const winnerIndex = entries.findIndex(
      (entry) => entry.id === winnerId && templateKey(entry.en) === winnerKey,
    )
    if (winnerIndex === -1) {
      audit.unusedWinnerKeys.push(winnerKey)
      continue
    }
    const groupStart = entries.findIndex((entry) => templateKey(entry.en) === winnerKey)
    if (groupStart < winnerIndex) {
      const [winner] = entries.splice(winnerIndex, 1)
      if (winner !== undefined) entries.splice(groupStart, 0, winner)
    }
  }
  return {
    dict: {
      _meta: {
        ...input.meta,
        tier: 'primary',
        count: entries.length,
        ...(audit.retained
          ? { retained: { source: '_overrides/recovery-stat.json', ids: audit.retained } }
          : {}),
      },
      entries,
    },
    audit,
  }
}
