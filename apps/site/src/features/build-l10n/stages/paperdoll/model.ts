// I 键角色配装槽位盘纯模型（零 DOM）：
// - 委托 ./slices 处理多文件与单文件 level_interval 扫描线分段；
// - 覆盖 PoE2 I 键 10 核心槽位（含双手基底/传奇占副手虚影及切双手拆盾留痕）+ 扩展槽/同格附加槽；
// - 计算装备、技能（按当前等级有效辅助）、天赋（含 weapon_set）与构筑说明（含步骤顺序）的真实红绿 Diff 与精准语言标注；
// - 保证全部条目与待核对 100% 映射到可点击目标，绝不静默丢失或重复计次。
import {
  gemKey,
  type Locale,
  type PreviewName,
  type PreviewSkill,
  type PreviewSlot,
} from '@poe2-tools/build-core'
import {
  isTwoHandNoOffhandBase,
  isTwoHandNoOffhandUnique,
} from '../../../item-altar/catalogSignatures'
import { additionalTextAt, type FieldWithRows } from '../../preview/fields'
import type { MissEntry } from '../../preview/locate'
import { spanText } from '../../preview/markup'
import { levelRange, slotVariant } from '../../preview/plate'
import { isMissedRow, type PairRow } from '../../preview/rows'
import type { TranslatedFile } from '../../translate/runTranslation'
import { displayName, type FieldMaps, slotPath } from '../board/board'
import { coreSlotLabel, stageSlotLabel } from '../slotLabels'
import {
  type CellName,
  type Change,
  type Series,
  SLOT_ORDER,
  slotCellName,
  stripMarkupLine,
} from '../stages'
import { areaForInventoryId, type SlotArea } from './silhouettes'
import { buildSlices, type InactiveSupportRef, parseLevelInterval } from './slices'

export { type InactiveSupportRef, parseLevelInterval }

export interface CoreSlotDef {
  readonly key: string
  readonly inventoryId: string
  readonly slotX: number
  readonly kind: string
  readonly area: SlotArea
  readonly narrow: boolean
}

export const CORE_SLOTS: readonly CoreSlotDef[] = [
  {
    key: 'Weapon1#0',
    inventoryId: 'Weapon1',
    slotX: 0,
    kind: '主手',
    area: 'weapon',
    narrow: false,
  },
  { key: 'Helm1#0', inventoryId: 'Helm1', slotX: 0, kind: '头盔', area: 'helmet', narrow: true },
  {
    key: 'Amulet1#0',
    inventoryId: 'Amulet1',
    slotX: 0,
    kind: '项链',
    area: 'amulet',
    narrow: true,
  },
  {
    key: 'Offhand1#0',
    inventoryId: 'Offhand1',
    slotX: 0,
    kind: '副手',
    area: 'offhand',
    narrow: false,
  },
  { key: 'Ring1#0', inventoryId: 'Ring1', slotX: 0, kind: '左戒', area: 'ring1', narrow: true },
  {
    key: 'BodyArmour1#0',
    inventoryId: 'BodyArmour1',
    slotX: 0,
    kind: '胸甲',
    area: 'body',
    narrow: false,
  },
  { key: 'Ring2#0', inventoryId: 'Ring2', slotX: 0, kind: '右戒', area: 'ring2', narrow: true },
  {
    key: 'Gloves1#0',
    inventoryId: 'Gloves1',
    slotX: 0,
    kind: '手套',
    area: 'gloves',
    narrow: false,
  },
  { key: 'Belt1#0', inventoryId: 'Belt1', slotX: 0, kind: '腰带', area: 'belt', narrow: true },
  { key: 'Boots1#0', inventoryId: 'Boots1', slotX: 0, kind: '鞋子', area: 'boots', narrow: false },
]

const CORE_SLOT_KEYS = new Set(CORE_SLOTS.map((slot) => slot.key))

export interface ExtendedSlotDef {
  key: string
  label: string
  inventoryId: string
  slotX: number
  dupIndex: number
  area: SlotArea
}

export interface DiffSegment {
  text: string
  lang: 'en' | 'locale' | 'zh-CN'
  userText?: boolean
}

export interface DiffLine {
  prefix?: string
  text: string
  suffix?: string
  lang: 'en' | 'locale' | 'zh-CN'
  segments?: readonly DiffSegment[]
}

export interface SlotDiff {
  prevStageLabel: string
  currStageLabel: string
  prevTitle: string
  currTitle: string
  removed: DiffLine[]
  added: DiffLine[]
}

export type GearFrameKind = 'unique' | 'base' | 'note'

export interface PaperdollGearState {
  key: string
  label: string
  slot: PreviewSlot | null
  entry: FieldWithRows | null
  name: CellName | null
  frameKind: GearFrameKind
  baseEn: string | null
  level: string | null
  change: Change | null
  removedFromPrev: boolean
  twoHandGhost: boolean
  ghostWeaponName: string | null
  missCount: number
  diff: SlotDiff | null
  identity: string
  baseIdentity: string
}

export interface PaperdollSkillItem {
  skill: PreviewSkill
  index: number
  supportIndices: readonly number[]
  level: string | null
  missCount: number
}

export interface RemovedMainSkill {
  name: string
  lang: 'en' | 'locale'
}

export interface PaperdollSkillsState {
  items: PaperdollSkillItem[]
  inactiveSupports: readonly InactiveSupportRef[]
  /** 仅按主技能宝石键多重集计数严格减少时记录，避免仅换辅助或改备注时误报“已移除”（B5） */
  removedMainSkills: readonly RemovedMainSkill[]
  change: Change | null
  upgraded: boolean
  missCount: number
  summary: string
  summaryParts: readonly DiffSegment[]
  summaryLang: 'en' | 'locale' | 'zh-CN'
  diff: SlotDiff | null
}

export interface PassiveGroup {
  name: PreviewName
  weaponSet: 0 | 1 | 2
  count: number
}

export interface PaperdollPassivesState {
  total: number
  delta: number | null
  summary: PassiveGroup[]
  items: readonly { passive: PreviewName; index: number; weaponSet: 0 | 1 | 2 }[]
  change: Change | null
  upgraded: boolean
  /** 严格按节点/武器组多重集派生的移除与新增数（不含备注改动），用于区分洗点、纯加点与仅改说明 */
  nodesRemoved: number
  nodesAdded: number
  notesChanged: boolean
  missCount: number
  diff: SlotDiff | null
}

export interface PaperdollDescriptionState {
  entry: FieldWithRows | null
  missCount: number
  change: Change | null
  upgraded: boolean
  diff: SlotDiff | null
}

export interface PaperdollStageView {
  key: string
  file: TranslatedFile
  label: string
  stageIndex: number
  fromInterval: boolean
  levelWindow: readonly [number, number] | null
  singleIntervalBadge: string | null
  slots: ReadonlyMap<string, PaperdollGearState>
  skills: PaperdollSkillsState
  passives: PaperdollPassivesState
  description: PaperdollDescriptionState
  gearChangeCount: number
  hasSkillChange: boolean
  hasPassiveChange: boolean
  hasDescriptionChange: boolean
  upgradedTargets: readonly {
    id: string
    label: string
    name: string
    nameLang: 'en' | 'locale' | 'zh-CN'
  }[]
  missCount: number
}

export interface MissJumpTarget {
  id: string
  stageIndex: number
  stageKey: string
  stageLabel: string
  targetId: string
  where: string
  text: string
}

export interface PaperdollModel {
  stages: PaperdollStageView[]
  extendedSlots: ExtendedSlotDef[]
  hasDescription: boolean
  isSingleFileInterval: boolean
  totalMisses: number
  missTargets: MissJumpTarget[]
}

function rankInventory(inventoryId: string): number {
  const index = (SLOT_ORDER as readonly string[]).indexOf(inventoryId)
  return index === -1 ? SLOT_ORDER.length : index
}

function rowDiffLine(row: PairRow, baseName: boolean, includeMarker = false): DiffLine {
  const missed = isMissedRow(row, baseName)
  const fallback = missed || row.zh === null || row.status === 'kept'
  const rawText = spanText(fallback ? row.en : (row.zh ?? row.en)).trim()
  const markerPrefix = includeMarker && row.marker !== null ? `${row.marker}. ` : undefined
  return {
    ...(markerPrefix !== undefined ? { prefix: markerPrefix } : {}),
    text: rawText,
    lang: fallback ? 'en' : 'locale',
  }
}

function nonBaseRows(entry: FieldWithRows | null): PairRow[] {
  if (entry === null) return []
  return entry.rows.filter((row) => !(entry.entry.baseName && row.base))
}

interface KeyedLine {
  key: string
  line: DiffLine
}

/** 顺序敏感的行级 LCS Diff：同时存在顺序调换与内容增删改时，两条变动都如实呈现 */
function lcsOrderedDiff(
  prevItems: readonly KeyedLine[],
  currItems: readonly KeyedLine[],
): { changed: boolean; removed: DiffLine[]; added: DiffLine[] } {
  const m = prevItems.length
  const n = currItems.length
  const sameExact = m === n && prevItems.every((item, idx) => item.key === currItems[idx]?.key)
  if (sameExact) return { changed: false, removed: [], added: [] }

  // 动态规划求最长公共子序列（说明行数通常 < 100，O(m*n) 毫秒级）
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i -= 1) {
    const row = dp[i]
    const nextRow = dp[i + 1]
    if (row === undefined || nextRow === undefined) continue
    for (let j = n - 1; j >= 0; j -= 1) {
      if (prevItems[i]?.key === currItems[j]?.key) {
        row[j] = (nextRow[j + 1] ?? 0) + 1
      } else {
        row[j] = Math.max(nextRow[j] ?? 0, row[j + 1] ?? 0)
      }
    }
  }

  const matchedPrev = new Set<number>()
  const matchedCurr = new Set<number>()
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (prevItems[i]?.key === currItems[j]?.key) {
      matchedPrev.add(i)
      matchedCurr.add(j)
      i += 1
      j += 1
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      i += 1
    } else {
      j += 1
    }
  }

  const unmatchedPrevCount = new Map<string, number>()
  for (let p = 0; p < m; p += 1) {
    const item = prevItems[p]
    if (!matchedPrev.has(p) && item !== undefined) {
      unmatchedPrevCount.set(item.key, (unmatchedPrevCount.get(item.key) ?? 0) + 1)
    }
  }
  const unmatchedCurrCount = new Map<string, number>()
  for (let c = 0; c < n; c += 1) {
    const item = currItems[c]
    if (!matchedCurr.has(c) && item !== undefined) {
      unmatchedCurrCount.set(item.key, (unmatchedCurrCount.get(item.key) ?? 0) + 1)
    }
  }
  // 重复步骤按两侧未配对次数一对一配对“调序”，多余的如实按删除/新增呈现
  const movedPrevLeft = new Map<string, number>()
  const movedCurrLeft = new Map<string, number>()
  for (const [k, pCnt] of unmatchedPrevCount) {
    const pair = Math.min(pCnt, unmatchedCurrCount.get(k) ?? 0)
    if (pair > 0) {
      movedPrevLeft.set(k, pair)
      movedCurrLeft.set(k, pair)
    }
  }

  const removed: DiffLine[] = []
  for (let p = 0; p < m; p += 1) {
    const item = prevItems[p]
    if (matchedPrev.has(p) || item === undefined) continue
    const left = movedPrevLeft.get(item.key) ?? 0
    if (left > 0) {
      movedPrevLeft.set(item.key, left - 1)
      removed.push({ ...item.line, prefix: `调序（原第 ${p + 1} 行）：${item.line.prefix ?? ''}` })
    } else {
      removed.push(item.line)
    }
  }
  const added: DiffLine[] = []
  for (let c = 0; c < n; c += 1) {
    const item = currItems[c]
    if (matchedCurr.has(c) || item === undefined) continue
    const left = movedCurrLeft.get(item.key) ?? 0
    if (left > 0) {
      movedCurrLeft.set(item.key, left - 1)
      added.push({ ...item.line, prefix: `调序（现第 ${c + 1} 行）：${item.line.prefix ?? ''}` })
    } else {
      added.push(item.line)
    }
  }
  return { changed: true, removed, added }
}

function multisetDiff(
  prevItems: readonly KeyedLine[],
  currItems: readonly KeyedLine[],
): { removed: DiffLine[]; added: DiffLine[] } {
  const prevCounts = new Map<string, number>()
  for (const item of prevItems) prevCounts.set(item.key, (prevCounts.get(item.key) ?? 0) + 1)
  const currCounts = new Map<string, number>()
  for (const item of currItems) currCounts.set(item.key, (currCounts.get(item.key) ?? 0) + 1)

  const removed: DiffLine[] = []
  const remLeft = new Map<string, number>()
  for (const [k, count] of prevCounts) {
    const diff = count - (currCounts.get(k) ?? 0)
    if (diff > 0) remLeft.set(k, diff)
  }
  for (const item of prevItems) {
    const left = remLeft.get(item.key) ?? 0
    if (left > 0) {
      removed.push(item.line)
      remLeft.set(item.key, left - 1)
    }
  }

  const added: DiffLine[] = []
  const addLeft = new Map<string, number>()
  for (const [k, count] of currCounts) {
    const diff = count - (prevCounts.get(k) ?? 0)
    if (diff > 0) addLeft.set(k, diff)
  }
  for (const item of currItems) {
    const left = addLeft.get(item.key) ?? 0
    if (left > 0) {
      added.push(item.line)
      addLeft.set(item.key, left - 1)
    }
  }
  return { removed, added }
}

function collapsePassiveLines(items: readonly { key: string; line: DiffLine }[]): DiffLine[] {
  const map = new Map<string, { line: DiffLine; count: number }>()
  for (const item of items) {
    const hit = map.get(item.key)
    if (hit === undefined) map.set(item.key, { line: item.line, count: 1 })
    else hit.count += 1
  }
  return [...map.values()].map(({ line, count }) =>
    count > 1 ? { ...line, suffix: `${line.suffix ?? ''} ×${count}` } : line,
  )
}

function buildGearDiff(
  prevStageLabel: string,
  currStageLabel: string,
  prev: PaperdollGearState | null,
  curr: {
    name: CellName
    entry: FieldWithRows | null
    baseIdentity: string
    identity: string
    change: Change | null
  } | null,
): SlotDiff | null {
  if (curr === null) {
    if (prev === null || prev.slot === null || prev.name === null) return null
    const prevRows = nonBaseRows(prev.entry).map((row) =>
      rowDiffLine(row, prev.entry?.entry.baseName ?? true),
    )
    return {
      prevStageLabel,
      currStageLabel,
      prevTitle: prev.name.zh,
      currTitle: '本阶段空置',
      removed: [{ text: prev.name.zh, lang: prev.name.translated ? 'locale' : 'en' }, ...prevRows],
      added: [],
    }
  }

  if (prev === null || prev.slot === null || prev.name === null) {
    if (curr.change !== 'added') return null
    const currRows = nonBaseRows(curr.entry).map((row) =>
      rowDiffLine(row, curr.entry?.entry.baseName ?? true),
    )
    return {
      prevStageLabel,
      currStageLabel,
      prevTitle: '空槽',
      currTitle: curr.name.zh,
      removed: [],
      added: [{ text: curr.name.zh, lang: curr.name.translated ? 'locale' : 'en' }, ...currRows],
    }
  }

  if (curr.change === 'same' || curr.change === null) return null

  const removed: DiffLine[] = []
  const added: DiffLine[] = []
  if (prev.baseIdentity !== curr.baseIdentity) {
    removed.push({
      prefix: '装备：',
      text: prev.name.zh,
      lang: prev.name.translated ? 'locale' : 'en',
    })
    added.push({
      prefix: '装备：',
      text: curr.name.zh,
      lang: curr.name.translated ? 'locale' : 'en',
    })
  }

  const prevModItems: KeyedLine[] = nonBaseRows(prev.entry).map((row) => ({
    key: spanText(row.en).trim(),
    line: rowDiffLine(row, prev.entry?.entry.baseName ?? true),
  }))
  const currModItems: KeyedLine[] = nonBaseRows(curr.entry).map((row) => ({
    key: spanText(row.en).trim(),
    line: rowDiffLine(row, curr.entry?.entry.baseName ?? true),
  }))
  const diff = multisetDiff(prevModItems, currModItems)
  removed.push(...diff.removed)
  added.push(...diff.added)

  if (removed.length === 0 && added.length === 0) {
    added.push({ text: '词缀排序或标记格式已调整', lang: 'zh-CN' })
  }

  return {
    prevStageLabel,
    currStageLabel,
    prevTitle: prev.name.zh,
    currTitle: curr.name.zh,
    removed,
    added,
  }
}

function skillGroupSegments(
  skill: PreviewSkill,
  activeSupports: readonly { support: PreviewName; origIndex: number }[],
  includeSupports: boolean,
): DiffSegment[] {
  const mainLang: 'en' | 'locale' = skill.text === null ? 'en' : 'locale'
  const segs: DiffSegment[] = [{ text: displayName(skill), lang: mainLang, userText: true }]
  if (!includeSupports) return segs
  if (activeSupports.length === 0) {
    segs.push({ text: '（无辅助）', lang: 'zh-CN' })
    return segs
  }
  segs.push({ text: '（', lang: 'zh-CN' })
  activeSupports.forEach(({ support }, idx) => {
    if (idx > 0) segs.push({ text: ' + ', lang: 'zh-CN' })
    segs.push({
      text: displayName(support),
      lang: support.text === null ? 'en' : 'locale',
      userText: true,
    })
  })
  segs.push({ text: '）', lang: 'zh-CN' })
  return segs
}

function skillSignatureItems(
  skills: readonly { skill: PreviewSkill; index: number; supportIndices: readonly number[] }[],
  fields: ReadonlyMap<string, FieldWithRows>,
): KeyedLine[] {
  const mainCounts = new Map<string, number>()
  const groupCounts = new Map<string, number>()
  for (const { skill, supportIndices } of skills) {
    const k = gemKey(skill.id)
    mainCounts.set(k, (mainCounts.get(k) ?? 0) + 1)
    const sk = supportIndices
      .map((origIndex) => skill.supports[origIndex])
      .filter((s): s is PreviewName => s !== undefined)
      .map((s) => gemKey(s.id))
      .join('+')
    const gk = `${k}|${sk}`
    groupCounts.set(gk, (groupCounts.get(gk) ?? 0) + 1)
  }

  const items: KeyedLine[] = []
  for (const { skill, index, supportIndices } of skills) {
    const mainKey = gemKey(skill.id)
    const mainName = displayName(skill)
    const mainLang: 'en' | 'locale' = skill.text === null ? 'en' : 'locale'
    const activeSupports = supportIndices.flatMap((origIndex) => {
      const s = skill.supports[origIndex]
      return s === undefined ? [] : [{ support: s, origIndex }]
    })
    const supportNames = activeSupports.map(({ support }) => displayName(support))
    const suppKeys = activeSupports.map(({ support }) => gemKey(support.id)).join('+')
    const groupSuffix = supportNames.length > 0 ? `（${supportNames.join(' + ')}）` : '（无辅助）'
    const duplicatedMain = (mainCounts.get(mainKey) ?? 0) > 1
    const duplicatedGroup = (groupCounts.get(`${mainKey}|${suppKeys}`) ?? 0) > 1
    const fullGroupSegs = skillGroupSegments(skill, activeSupports, true)
    const contextSegs = skillGroupSegments(skill, activeSupports, duplicatedMain)

    items.push({
      key: `skill:${mainKey}|${suppKeys}`,
      line: { text: `${mainName}${groupSuffix}`, lang: mainLang, segments: fullGroupSegs },
    })

    const own = fields.get(`skills[${index}].additional_text`)
    const ownRows = own?.rows ?? []
    const ownKey = ownRows.map((row) => spanText(row.en).trim()).join('\u001f')
    const firstOwnLine = ownRows[0] !== undefined ? rowDiffLine(ownRows[0], false) : null
    // 同主同辅出现多组时，将所属主技能备注纳入辅助备注键与提示语境，确保互换辅助备注可被准确检出
    const suppGroupContextSegs: DiffSegment[] =
      duplicatedGroup && firstOwnLine !== null
        ? [
            ...contextSegs,
            { text: ' · ', lang: 'zh-CN' },
            { text: firstOwnLine.text, lang: firstOwnLine.lang, userText: true },
          ]
        : contextSegs

    for (const row of ownRows) {
      const noteLine = rowDiffLine(row, false)
      items.push({
        key: `skill-note:${mainKey}|${suppKeys}:${spanText(row.en).trim()}`,
        line: {
          text: noteLine.text,
          lang: noteLine.lang,
          segments: [
            ...contextSegs,
            { text: ' 备注：', lang: 'zh-CN' },
            { text: noteLine.text, lang: noteLine.lang, userText: true },
          ],
        },
      })
    }

    for (const { support, origIndex } of activeSupports) {
      const suppField = fields.get(`skills[${index}].support_skills[${origIndex}].additional_text`)
      for (const row of suppField?.rows ?? []) {
        const noteLine = rowDiffLine(row, false)
        items.push({
          key: `supp-note:${mainKey}|${suppKeys}|${ownKey}:${gemKey(support.id)}:${spanText(row.en).trim()}`,
          line: {
            text: noteLine.text,
            lang: noteLine.lang,
            segments: [
              ...suppGroupContextSegs,
              { text: ' · ', lang: 'zh-CN' },
              {
                text: displayName(support),
                lang: support.text === null ? 'en' : 'locale',
                userText: true,
              },
              { text: '：', lang: 'zh-CN' },
              { text: noteLine.text, lang: noteLine.lang, userText: true },
            ],
          },
        })
      }
    }
  }
  return items
}

function passiveSignatureItems(
  passives: readonly { passive: PreviewName; index: number; weaponSet: 0 | 1 | 2 }[],
  fields: ReadonlyMap<string, FieldWithRows>,
): { nodes: KeyedLine[]; notes: KeyedLine[] } {
  const nodes: KeyedLine[] = passives.map(({ passive, weaponSet }) => ({
    key: `${passive.id}@ws:${weaponSet}`,
    line: {
      text: displayName(passive),
      ...(weaponSet > 0 ? { suffix: `（武器组 ${weaponSet}）` } : {}),
      lang: passive.text === null ? 'en' : 'locale',
    },
  }))
  const notes: KeyedLine[] = []
  for (const { passive, index, weaponSet } of passives) {
    const field = fields.get(`passives[${index}].additional_text`)
    const pLang: 'en' | 'locale' = passive.text === null ? 'en' : 'locale'
    for (const row of field?.rows ?? []) {
      const noteLine = rowDiffLine(row, false)
      notes.push({
        key: `${passive.id}@ws:${weaponSet}:${spanText(row.en).trim()}`,
        line: {
          text: noteLine.text,
          lang: noteLine.lang,
          segments: [
            { text: displayName(passive), lang: pLang, userText: true },
            { text: `${weaponSet > 0 ? `（武器组 ${weaponSet}）` : ''}：`, lang: 'zh-CN' },
            { text: noteLine.text, lang: noteLine.lang, userText: true },
          ],
        },
      })
    }
  }
  return { nodes, notes }
}

function summarizePassivesWithWeaponSet(
  passives: readonly { passive: PreviewName; weaponSet: 0 | 1 | 2 }[],
): PassiveGroup[] {
  const map = new Map<string, PassiveGroup>()
  for (const { passive, weaponSet } of passives) {
    const key = `${passive.text ?? passive.en ?? passive.id}@ws:${weaponSet}`
    const hit = map.get(key)
    if (hit === undefined) map.set(key, { name: passive, weaponSet, count: 1 })
    else hit.count += 1
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.weaponSet - b.weaponSet)
}

function countMissesForPrefix(misses: readonly MissEntry[], prefix: string): number {
  let count = 0
  for (const miss of misses) {
    if (miss.path === prefix || miss.path.startsWith(`${prefix}.`)) count += 1
  }
  return count
}

function countMissesForSkill(
  misses: readonly MissEntry[],
  skillIndex: number,
  supportIndices: readonly number[],
): number {
  const allowed = new Set(supportIndices)
  const suppPrefix = `skills[${skillIndex}].support_skills[`
  let count = 0
  for (const miss of misses) {
    if (miss.path === `skills[${skillIndex}].additional_text`) {
      count += 1
    } else if (miss.path.startsWith(suppPrefix)) {
      const rest = miss.path.slice(suppPrefix.length)
      const close = rest.indexOf(']')
      if (close > 0 && allowed.has(Number(rest.slice(0, close)))) count += 1
    }
  }
  return count
}

export function buildPaperdollModel(
  series: Series,
  fieldMaps: FieldMaps,
  missesByFile: ReadonlyMap<string, readonly MissEntry[]>,
  locale: Locale = 'zh-CN',
): PaperdollModel {
  const { slices, isSingleFileInterval } = buildSlices(series.stages)

  const extMap = new Map<string, ExtendedSlotDef>()
  for (const slice of slices) {
    for (const [key, { slot, dupIndex }] of slice.slotMap) {
      if (CORE_SLOT_KEYS.has(key) || extMap.has(key)) continue
      const baseLabel = stageSlotLabel(slot, locale)
      extMap.set(key, {
        key,
        label: dupIndex > 0 ? `${baseLabel}（附加 ${dupIndex + 1}）` : baseLabel,
        inventoryId: slot.inventoryId,
        slotX: slot.slotX,
        dupIndex,
        area: areaForInventoryId(slot.inventoryId),
      })
    }
  }
  // 整套构筑都没写副手时也要给第二套双手武器留出占用位置。若没有双手武器，仍隐藏这个空槽。
  const pendingOffhand = extMap.has('Weapon2#0') && !extMap.has('Offhand2#0')
  if (pendingOffhand) {
    extMap.set('Offhand2#0', {
      key: 'Offhand2#0',
      label: '副手2',
      inventoryId: 'Offhand2',
      slotX: 0,
      dupIndex: 0,
      area: areaForInventoryId('Offhand2'),
    })
  }
  const extendedSlots = [...extMap.values()].sort(
    (a, b) =>
      rankInventory(a.inventoryId) - rankInventory(b.inventoryId) ||
      (a.inventoryId === b.inventoryId ? a.slotX - b.slotX || a.dupIndex - b.dupIndex : 0),
  )

  const allSlotDefs: { key: string; label: string }[] = [
    ...CORE_SLOTS.map((s) => ({
      key: s.key,
      label: coreSlotLabel(s.inventoryId, locale) ?? s.kind,
    })),
    ...extendedSlots.map((s) => ({ key: s.key, label: s.label })),
  ]

  const hasDescription = slices.some(
    (slice) => (fieldMaps.get(slice.file.id)?.get('description')?.rows.length ?? 0) > 0,
  )

  const stageViews: PaperdollStageView[] = []

  slices.forEach((slice, stageIndex) => {
    const prevStage = stageIndex > 0 ? (stageViews[stageIndex - 1] ?? null) : null
    const fields = fieldMaps.get(slice.file.id) ?? new Map<string, FieldWithRows>()
    const fileMisses = missesByFile.get(slice.file.id) ?? []

    const slots = new Map<string, PaperdollGearState>()

    for (const def of allSlotDefs) {
      const found = slice.slotMap.get(def.key) ?? null
      const prevSlotState = prevStage?.slots.get(def.key) ?? null
      if (found === null) {
        const removedFromPrev = prevSlotState !== null && prevSlotState.slot !== null
        const diff =
          prevStage !== null && removedFromPrev
            ? buildGearDiff(prevStage.label, slice.label, prevSlotState, null)
            : null
        slots.set(def.key, {
          key: def.key,
          label: def.label,
          slot: null,
          entry: null,
          name: null,
          frameKind: 'note',
          baseEn: null,
          level: null,
          change: null,
          removedFromPrev,
          twoHandGhost: false,
          ghostWeaponName: null,
          missCount: 0,
          diff,
          identity: '',
          baseIdentity: '',
        })
        continue
      }

      const { slot } = found
      const entry = fields.get(slotPath(slot.rawIndex)) ?? null
      const original = additionalTextAt(slice.file.input.inventory_slots, slot.rawIndex)
      const firstRow = entry?.rows[0]
      const baseEn = firstRow?.base === true ? spanText(firstRow.en).trim() : null
      const strippedFirst = stripMarkupLine((original ?? '').split('\n')[0] ?? '')
      const identity = `${slot.uniqueName ?? ''}\u0000${original ?? ''}`
      // 基底身份剥离 <gold>{...} 等标记，避免纯改色被误判成“换装”
      const baseIdentity = `${slot.uniqueName ?? ''}\u0000${baseEn ?? strippedFirst}`
      const name = slotCellName(slot, entry ?? undefined, locale)
      const variant =
        entry !== null
          ? slotVariant(slot, entry)
          : slot.uniqueName !== null
            ? 'unique'
            : 'collapsed'
      const frameKind: GearFrameKind =
        variant === 'unique' ? 'unique' : variant === 'base' ? 'base' : 'note'

      let change: Change | null = null
      if (stageIndex > 0) {
        if (prevSlotState === null || prevSlotState.slot === null) {
          change = 'added'
        } else if (prevSlotState.baseIdentity !== baseIdentity) {
          change = 'changed'
        } else {
          change = prevSlotState.identity === identity ? 'same' : 'modded'
        }
      }

      const missCount = countMissesForPrefix(fileMisses, `inventory_slots[${slot.rawIndex}]`)
      const diff =
        prevStage !== null
          ? buildGearDiff(prevStage.label, slice.label, prevSlotState, {
              name,
              entry,
              baseIdentity,
              identity,
              change,
            })
          : null

      slots.set(def.key, {
        key: def.key,
        label: def.label,
        slot,
        entry,
        name,
        frameKind,
        baseEn,
        level: levelRange(slice.file.input.inventory_slots, slot.rawIndex),
        change,
        removedFromPrev: false,
        twoHandGhost: false,
        ghostWeaponName: null,
        missCount,
        diff,
        identity,
        baseIdentity,
      })
    }

    // 双手武器占副手虚影：同时覆盖第一套（Weapon1/Offhand1）与第二套（Weapon2/Offhand2）
    for (const [weaponKey, offhandKey] of [
      ['Weapon1#0', 'Offhand1#0'],
      ['Weapon2#0', 'Offhand2#0'],
    ] as const) {
      const weapon = slots.get(weaponKey)
      const offhand = slots.get(offhandKey)
      if (
        weapon?.slot !== null &&
        weapon !== undefined &&
        offhand !== undefined &&
        offhand.slot === null &&
        (isTwoHandNoOffhandBase(weapon.baseEn) || isTwoHandNoOffhandUnique(weapon.slot.uniqueName))
      ) {
        const ghostName = weapon.name?.zh ?? weapon.baseEn ?? weapon.slot.uniqueName
        slots.set(offhandKey, {
          ...offhand,
          twoHandGhost: true,
          ghostWeaponName: ghostName,
        })
        // 若上一阶段对应副手因换双手武器被拆下，把拆下副手及词缀纳入主手红栏，同时允许点副手查阅
        if (offhand.removedFromPrev && offhand.diff !== null && prevStage !== null) {
          const offhandRemoved: DiffLine[] = offhand.diff.removed.map((item, idx) =>
            idx === 0 ? { ...item, prefix: `副手拆下：${item.prefix ?? ''}` } : item,
          )
          const existing = weapon.diff
          slots.set(weaponKey, {
            ...weapon,
            diff:
              existing !== null
                ? { ...existing, removed: [...existing.removed, ...offhandRemoved] }
                : {
                    prevStageLabel: prevStage.label,
                    currStageLabel: slice.label,
                    prevTitle: prevStage.slots.get(weaponKey)?.name?.zh ?? '空槽',
                    currTitle: weapon.name?.zh ?? weapon.label,
                    removed: offhandRemoved,
                    added: [],
                  },
          })
        }
      }
    }

    // 技能汇总与真实 Diff（只计当前等级段激活的辅助宝石；主辅区间不相交的未生效辅助单列保留疑点）
    const skillItems: PaperdollSkillItem[] = slice.skills.map(
      ({ skill, index, supportIndices }) => ({
        skill,
        index,
        supportIndices,
        level: levelRange(slice.file.input.skills, index),
        missCount: countMissesForSkill(fileMisses, index, supportIndices),
      }),
    )
    const inactiveSupportMissCount = slice.inactiveSupports.reduce(
      (sum, ref) =>
        sum +
        countMissesForPrefix(
          fileMisses,
          `skills[${ref.skillIndex}].support_skills[${ref.supportIndex}].additional_text`,
        ),
      0,
    )
    const skillMissCount =
      skillItems.reduce((sum, item) => sum + item.missCount, 0) + inactiveSupportMissCount
    const currSkillSigs = skillSignatureItems(slice.skills, fields)
    let skillChange: Change | null = null
    let skillDiff: SlotDiff | null = null
    const removedMainSkills: RemovedMainSkill[] = []
    if (prevStage !== null) {
      const prevSlice = slices[stageIndex - 1]
      const prevFields =
        prevSlice === undefined
          ? new Map<string, FieldWithRows>()
          : (fieldMaps.get(prevSlice.file.id) ?? new Map<string, FieldWithRows>())
      const prevSkillSigs =
        prevSlice === undefined ? [] : skillSignatureItems(prevSlice.skills, prevFields)
      const d = multisetDiff(prevSkillSigs, currSkillSigs)
      // 按主技能宝石键多重集比对：仅计数严格减少的主技能记入 removedMainSkills，不把辅助/备注改动误判为移除（B5）
      const currGemCounts = new Map<string, number>()
      for (const item of skillItems) {
        const key = gemKey(item.skill.id)
        currGemCounts.set(key, (currGemCounts.get(key) ?? 0) + 1)
      }
      const seenRemoved = new Set<string>()
      for (const prevItem of prevStage.skills.items) {
        const key = gemKey(prevItem.skill.id)
        const remain = currGemCounts.get(key) ?? 0
        if (remain > 0) {
          currGemCounts.set(key, remain - 1)
        } else if (!seenRemoved.has(key)) {
          seenRemoved.add(key)
          removedMainSkills.push({
            name: displayName(prevItem.skill),
            lang: prevItem.skill.text === null ? 'en' : 'locale',
          })
        }
      }
      if (d.removed.length === 0 && d.added.length === 0) {
        skillChange = 'same'
      } else {
        skillChange = prevSlice && prevSlice.skills.length === 0 ? 'added' : 'modded'
        skillDiff = {
          prevStageLabel: prevStage.label,
          currStageLabel: slice.label,
          prevTitle: `${prevStage.skills.items.length} 组技能`,
          currTitle: `${skillItems.length} 组技能`,
          removed: d.removed,
          added: d.added,
        }
      }
    }
    // 摘要仅引用当前阶段切片生效的辅助宝石（item.supportIndices），绝不提前透出晚段才启用的辅助
    const firstSkill = skillItems[0]
    const firstActiveSupports =
      firstSkill === undefined
        ? []
        : firstSkill.supportIndices
            .map((si) => firstSkill.skill.supports[si])
            .filter((sup): sup is PreviewName => sup !== undefined)
    const showSingleSkillWithSupports =
      skillItems.length === 1 && firstSkill !== undefined && firstActiveSupports.length > 0
    const skillNames = skillItems.slice(0, 2).map((item) => displayName(item.skill))
    const skillSummary =
      skillItems.length === 0
        ? '本阶段无技能配置'
        : showSingleSkillWithSupports
          ? `${displayName(firstSkill.skill)} + ${firstActiveSupports
              .slice(0, 2)
              .map(displayName)
              .join(
                ' + ',
              )}${firstActiveSupports.length > 2 ? ` 等 ${firstActiveSupports.length} 辅` : ''}`
          : `${skillNames.join(' · ')}${skillItems.length > 2 ? ` 等 ${skillItems.length} 组` : ''}`
    const skillSummaryParts: DiffSegment[] =
      skillItems.length === 0
        ? [{ text: '本阶段无技能配置', lang: 'zh-CN' }]
        : showSingleSkillWithSupports
          ? [
              {
                text: displayName(firstSkill.skill),
                lang: firstSkill.skill.text === null ? 'en' : 'locale',
                userText: true,
              },
              ...firstActiveSupports.slice(0, 2).flatMap((sup): DiffSegment[] => [
                { text: ' + ', lang: 'zh-CN' as const },
                {
                  text: displayName(sup),
                  lang: sup.text === null ? 'en' : 'locale',
                  userText: true,
                },
              ]),
              ...(firstActiveSupports.length > 2
                ? [{ text: ` 等 ${firstActiveSupports.length} 辅`, lang: 'zh-CN' as const }]
                : []),
            ]
          : [
              ...skillItems.slice(0, 2).flatMap((item, idx): DiffSegment[] => [
                ...(idx > 0 ? [{ text: ' · ', lang: 'zh-CN' as const }] : []),
                {
                  text: displayName(item.skill),
                  lang: item.skill.text === null ? 'en' : 'locale',
                  userText: true,
                },
              ]),
              ...(skillItems.length > 2
                ? [{ text: ` 等 ${skillItems.length} 组`, lang: 'zh-CN' as const }]
                : []),
            ]
    const skillSummaryLang: 'en' | 'locale' | 'zh-CN' =
      skillItems.length === 0
        ? 'zh-CN'
        : skillItems.slice(0, 2).every((item) => item.skill.text === null)
          ? 'en'
          : 'locale'

    // 天赋汇总与真实 Diff（含 weapon_set 武器组）
    const passiveSummaryList = summarizePassivesWithWeaponSet(slice.passives)
    const passiveMissCount = slice.passives.reduce(
      (sum, item) => sum + countMissesForPrefix(fileMisses, `passives[${item.index}]`),
      0,
    )
    const passiveDeltaValue =
      prevStage === null ? null : slice.passives.length - prevStage.passives.total
    const currPassSigs = passiveSignatureItems(slice.passives, fields)
    let passiveChange: Change | null = null
    let passiveDiff: SlotDiff | null = null
    let passiveNodesRemoved = 0
    let passiveNodesAdded = 0
    let passiveNotesChanged = false
    if (prevStage !== null) {
      const prevSlice = slices[stageIndex - 1]
      const prevFields =
        prevSlice === undefined
          ? new Map<string, FieldWithRows>()
          : (fieldMaps.get(prevSlice.file.id) ?? new Map<string, FieldWithRows>())
      const prevPassSigs =
        prevSlice === undefined
          ? { nodes: [], notes: [] }
          : passiveSignatureItems(prevSlice.passives, prevFields)
      const nodeDiff = multisetDiff(prevPassSigs.nodes, currPassSigs.nodes)
      const noteDiff = multisetDiff(prevPassSigs.notes, currPassSigs.notes)
      passiveNodesRemoved = nodeDiff.removed.length
      passiveNodesAdded = nodeDiff.added.length
      passiveNotesChanged = noteDiff.removed.length > 0 || noteDiff.added.length > 0
      const removed = [
        ...collapsePassiveLines(
          nodeDiff.removed.map((line) => ({
            key: `${line.text}${line.suffix ?? ''}`,
            line,
          })),
        ),
        ...noteDiff.removed,
      ]
      const added = [
        ...collapsePassiveLines(
          nodeDiff.added.map((line) => ({
            key: `${line.text}${line.suffix ?? ''}`,
            line,
          })),
        ),
        ...noteDiff.added,
      ]
      if (removed.length === 0 && added.length === 0) {
        passiveChange = 'same'
      } else {
        passiveChange = prevStage.passives.total === 0 ? 'added' : 'modded'
        passiveDiff = {
          prevStageLabel: prevStage.label,
          currStageLabel: slice.label,
          prevTitle: `${prevStage.passives.total} 点天赋`,
          currTitle: `${slice.passives.length} 点天赋`,
          removed,
          added,
        }
      }
    }

    // 构筑说明（LCS 顺序敏感 Diff：同时改顺序与改文字时两者都如实呈现）
    const descEntry = fields.get('description') ?? null
    const descMissCount = fileMisses.filter((m) => m.path === 'description').length
    let descChange: Change | null = null
    let descDiff: SlotDiff | null = null
    if (prevStage !== null) {
      const prevDesc = prevStage.description.entry
      const prevItems: KeyedLine[] = (prevDesc?.rows ?? []).map((r) => ({
        key: `${r.marker ?? ''}:${spanText(r.en).trim()}`,
        line: rowDiffLine(r, false, true),
      }))
      const currItems: KeyedLine[] = (descEntry?.rows ?? []).map((r) => ({
        key: `${r.marker ?? ''}:${spanText(r.en).trim()}`,
        line: rowDiffLine(r, false, true),
      }))
      const d = lcsOrderedDiff(prevItems, currItems)
      if (!d.changed) {
        descChange = 'same'
      } else {
        descChange = prevItems.length === 0 ? 'added' : 'modded'
        descDiff = {
          prevStageLabel: prevStage.label,
          currStageLabel: slice.label,
          prevTitle: prevStage.label,
          currTitle: slice.label,
          removed: d.removed,
          added: d.added,
        }
      }
    }

    // 本阶段更新快捷切签（含切双手拆盾与构筑说明更新）
    const upgradedTargets: {
      id: string
      label: string
      name: string
      nameLang: 'en' | 'locale' | 'zh-CN'
    }[] = []
    let gearChangeCount = 0
    for (const def of allSlotDefs) {
      const state = slots.get(def.key)
      if (state === undefined) continue
      if (state.twoHandGhost && !state.removedFromPrev) continue
      if (
        state.change === 'added' ||
        state.change === 'changed' ||
        state.change === 'modded' ||
        state.removedFromPrev
      ) {
        gearChangeCount += 1
        upgradedTargets.push({
          id: def.key,
          label: def.label,
          name: state.name?.zh ?? (state.twoHandGhost ? '双手占拆' : '已拆下'),
          nameLang: state.name === null ? 'zh-CN' : state.name.translated ? 'locale' : 'en',
        })
      }
    }
    const hasSkillChange = skillChange === 'added' || skillChange === 'modded'
    if (hasSkillChange) {
      upgradedTargets.push({
        id: 'skills',
        label: '技能',
        name: `${skillItems.length} 组`,
        nameLang: 'zh-CN',
      })
    }
    const hasPassiveChange = passiveChange === 'added' || passiveChange === 'modded'
    if (hasPassiveChange) {
      upgradedTargets.push({
        id: 'passives',
        label: '天赋',
        name: `${slice.passives.length} 点`,
        nameLang: 'zh-CN',
      })
    }
    const hasDescriptionChange = descChange === 'added' || descChange === 'modded'
    if (hasDescriptionChange) {
      upgradedTargets.push({
        id: 'description',
        label: '说明',
        name: '构筑说明',
        nameLang: 'zh-CN',
      })
    }

    let stageMissCount = 0
    for (const state of slots.values()) stageMissCount += state.missCount
    stageMissCount += skillMissCount + passiveMissCount + descMissCount

    stageViews.push({
      key: slice.key,
      file: slice.file,
      label: slice.label,
      stageIndex,
      fromInterval: slice.fromInterval,
      levelWindow: slice.levelWindow,
      singleIntervalBadge: slice.singleIntervalBadge,
      slots,
      skills: {
        items: skillItems,
        inactiveSupports: slice.inactiveSupports,
        removedMainSkills,
        change: skillChange,
        upgraded: hasSkillChange,
        missCount: skillMissCount,
        summary: skillSummary,
        summaryParts: skillSummaryParts,
        summaryLang: skillSummaryLang,
        diff: skillDiff,
      },
      passives: {
        total: slice.passives.length,
        delta: passiveDeltaValue,
        summary: passiveSummaryList,
        items: slice.passives,
        change: passiveChange,
        upgraded: hasPassiveChange,
        nodesRemoved: passiveNodesRemoved,
        nodesAdded: passiveNodesAdded,
        notesChanged: passiveNotesChanged,
        missCount: passiveMissCount,
        diff: passiveDiff,
      },
      description: {
        entry: descEntry,
        missCount: descMissCount,
        change: descChange,
        upgraded: hasDescriptionChange,
        diff: descDiff,
      },
      gearChangeCount,
      hasSkillChange,
      hasPassiveChange,
      hasDescriptionChange,
      upgradedTargets,
      missCount: stageMissCount,
    })
  })

  const totalMisses = series.stages.reduce(
    (sum, stage) => sum + (missesByFile.get(stage.file.id)?.length ?? 0),
    0,
  )

  const missTargets: MissJumpTarget[] = []
  const seenTargets = new Set<string>()

  const resolveTargetId = (stage: PaperdollStageView, miss: MissEntry): string | null => {
    const slotMatch = /^inventory_slots\[(\d+)\]/.exec(miss.path)
    if (slotMatch !== null) {
      const rawIndex = Number(slotMatch[1])
      for (const [key, state] of stage.slots) {
        if (state.slot?.rawIndex === rawIndex) return key
      }
      return null
    }
    const suppMatch = /^skills\[(\d+)\]\.support_skills\[(\d+)\]/.exec(miss.path)
    if (suppMatch !== null) {
      const skillIdx = Number(suppMatch[1])
      const suppIdx = Number(suppMatch[2])
      return stage.skills.items.some(
        (item) => item.index === skillIdx && item.supportIndices.includes(suppIdx),
      ) ||
        stage.skills.inactiveSupports.some(
          (ref) => ref.skillIndex === skillIdx && ref.supportIndex === suppIdx,
        )
        ? 'skills'
        : null
    }
    const skillMatch = /^skills\[(\d+)\]/.exec(miss.path)
    if (skillMatch !== null) {
      const skillIdx = Number(skillMatch[1])
      return stage.skills.items.some((item) => item.index === skillIdx) ? 'skills' : null
    }
    const passiveMatch = /^passives\[(\d+)\]/.exec(miss.path)
    if (passiveMatch !== null) {
      const passIdx = Number(passiveMatch[1])
      return stage.passives.items.some((item) => item.index === passIdx) ? 'passives' : null
    }
    if (miss.path === 'description') {
      return stage.description.entry !== null ? 'description' : null
    }
    return null
  }

  if (isSingleFileInterval) {
    const onlyFile = series.stages[0]?.file
    const fileMisses = onlyFile === undefined ? [] : (missesByFile.get(onlyFile.id) ?? [])
    for (const miss of fileMisses) {
      let chosenStage: PaperdollStageView | null = null
      let chosenTargetId: string | null = null
      for (let i = stageViews.length - 1; i >= 0; i -= 1) {
        const candidate = stageViews[i]
        if (candidate === undefined) continue
        const targetId = resolveTargetId(candidate, miss)
        if (targetId !== null) {
          chosenStage = candidate
          chosenTargetId = targetId
          break
        }
      }
      if (chosenStage === null || chosenTargetId === null) continue
      const dedupeKey = `${chosenStage.key}:${chosenTargetId}`
      if (seenTargets.has(dedupeKey)) continue
      seenTargets.add(dedupeKey)
      missTargets.push({
        id: dedupeKey,
        stageIndex: chosenStage.stageIndex,
        stageKey: chosenStage.key,
        stageLabel: chosenStage.label,
        targetId: chosenTargetId,
        where: miss.where,
        text: miss.text,
      })
    }
  } else {
    for (const stage of stageViews) {
      const fileMisses = missesByFile.get(stage.file.id) ?? []
      for (const miss of fileMisses) {
        const targetId = resolveTargetId(stage, miss)
        if (targetId === null) continue
        const dedupeKey = `${stage.key}:${targetId}`
        if (seenTargets.has(dedupeKey)) continue
        seenTargets.add(dedupeKey)
        missTargets.push({
          id: dedupeKey,
          stageIndex: stage.stageIndex,
          stageKey: stage.key,
          stageLabel: stage.label,
          targetId,
          where: miss.where,
          text: miss.text,
        })
      }
    }
  }

  return {
    stages: stageViews,
    extendedSlots:
      pendingOffhand && !stageViews.some((stage) => stage.slots.get('Offhand2#0')?.twoHandGhost)
        ? extendedSlots.filter((slot) => slot.key !== 'Offhand2#0')
        : extendedSlots,
    hasDescription,
    isSingleFileInterval,
    totalMisses,
    missTargets,
  }
}

/** 为某阶段挑选默认高亮槽位：优先首个本阶段换装/变动槽 → 首个非空装备槽 → 技能 → 天赋 → 说明 → 主手。 */
export function pickDefaultTarget(stage: PaperdollStageView): string {
  const firstUpgraded = stage.upgradedTargets[0]
  if (firstUpgraded !== undefined) return firstUpgraded.id
  for (const def of CORE_SLOTS) {
    const state = stage.slots.get(def.key)
    if (state !== undefined && state.slot !== null && !state.twoHandGhost) return def.key
  }
  for (const [key, state] of stage.slots) {
    if (state.slot !== null && !state.twoHandGhost) return key
  }
  if (stage.skills.items.length > 0) return 'skills'
  if (stage.passives.total > 0) return 'passives'
  if (stage.description.entry !== null) return 'description'
  return 'Weapon1#0'
}
