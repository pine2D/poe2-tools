// 阶段并排对照的纯模型（2026-10-03 方案 §3.2）：把一次导入的多份 .build 分成“构筑”，
// 天赋完整时按点数排成阶段，否则保留导入顺序；再按栏位、宝石对齐成行并判定变化。不碰 DOM。
import {
  gemKey,
  type Locale,
  type PreviewName,
  type PreviewSkill,
  type PreviewSlot,
} from '@poe2-tools/build-core'
import { additionalTextAt, type FieldWithRows } from '../preview/fields'
import type { MissEntry } from '../preview/locate'
import { spanText, splitMarkupLines } from '../preview/markup'
import { isMissedRow } from '../preview/rows'
import type { TranslatedFile } from '../translate/runTranslation'
import { stageSlotLabel } from './slotLabels'

export interface Stage {
  file: TranslatedFile
  /** 列头阶段名：构筑名里“ - ”之前的部分；没有分隔符时用整个名称，再退到文件名 */
  label: string
}

export interface Series {
  key: string
  title: string
  author: string | null
  stages: Stage[]
  order: 'passives' | 'import' | 'manual'
  separated: boolean
}

/** added 新出现；changed 基底／宝石不同；modded 同基底但词缀或辅助不同；same 完全相同 */
export type Change = 'added' | 'changed' | 'modded' | 'same'

export interface GearCell {
  slot: PreviewSlot
  /** 判定变化用：传奇名 + 原文备注全文（英文原文，不随界面语言变化） */
  identity: string
  /** 判定“换”用：传奇名 + 备注首行（基底名） */
  base: string
  /** 与上一阶段相比；首列为 null */
  change: Change | null
}

export interface GearRow {
  key: string
  label: string
  inventoryId: string
  slotX: number
  cells: (GearCell | null)[]
}

export interface SkillCell {
  skill: PreviewSkill
  /** 在该阶段 skills 数组里的下标，详情与字段路径用它 */
  index: number
  identity: string
  /** 判定“换”用：主技能宝石键 */
  base: string
  /** 仅比较辅助组合与辅助备注；false 且 change=modded 说明只改了主技能备注 */
  supportsChanged?: boolean
  change: Change | null
}

export interface SkillRow {
  key: string
  name: PreviewName
  cells: (SkillCell | null)[]
}

export interface PassiveCount {
  name: PreviewName
  count: number
  weaponSet: 0 | 1 | 2
}

export interface CellName {
  zh: string
  en: string | null
  /** false：词典未收录，zh 位置显示的是英文原文 */
  translated: boolean
}

const SEP = ' - '

/** 游戏装备栏的阅读顺序；不在表里的栏位排在后面，按首次出现 */
export const SLOT_ORDER = [
  'Weapon1',
  'Weapon2',
  'Offhand1',
  'Offhand2',
  'Helm1',
  'BodyArmour1',
  'Gloves1',
  'Boots1',
  'Amulet1',
  'Ring1',
  'Ring2',
  'Belt1',
  'Flask1',
  'Charm1',
] as const

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

export function splitStageName(name: string): { stage: string; series: string | null } {
  const at = name.indexOf(SEP)
  if (at <= 0 || at + SEP.length >= name.length) return { stage: name, series: null }
  return { stage: name.slice(0, at).trim(), series: name.slice(at + SEP.length).trim() }
}

export function seriesKey(file: TranslatedFile): string {
  const link = text(file.input.link)
  if (link !== null) return `link:${link}`
  const author = text(file.input.author)
  const name = text(file.input.name)
  const series = name === null ? null : splitStageName(name).series
  if (author !== null && series !== null) {
    return `series:${author}|${text(file.input.ascendancy) ?? ''}|${series}`
  }
  return `file:${file.id}`
}

/** 游戏内 name 约 40 字符截断（docs/build-format.md）；达到上限的名称视为可能被截断 */
const NAME_LIMIT = 40

interface Fallback {
  owner: string
  series: string
  truncated: boolean
}

// 没有 link 时的分组依据：作者 + 升华 + 构筑名，并记下名称是否可能被截断
function fallbackOf(file: TranslatedFile): Fallback | null {
  if (text(file.input.link) !== null) return null
  const author = text(file.input.author)
  const name = text(file.input.name)
  const series = name === null ? null : splitStageName(name).series
  if (author === null || name === null || series === null) return null
  return {
    owner: `${author}|${text(file.input.ascendancy) ?? ''}`,
    series,
    truncated: [...(file.input.name as string)].length >= NAME_LIMIT,
  }
}

// 阶段前缀越长，构筑名被截得越多：被截断的一方是另一方的前缀时也算同一套
function sameSeries(a: Fallback, b: Fallback): boolean {
  if (a.owner !== b.owner) return false
  if (a.series === b.series) return true
  return (
    (a.truncated && b.series.startsWith(a.series)) || (b.truncated && a.series.startsWith(b.series))
  )
}

export function groupSeries(files: readonly TranslatedFile[]): Series[] {
  // 同一链接可以包含多套攻略：仅用明确的作者／升华冲突分组，不猜缺失信息。
  const linked = new Map<string, { authors: Set<string>; ascendancies: Set<string> }>()
  for (const file of files) {
    const link = text(file.input.link)
    if (link === null) continue
    const info = linked.get(link) ?? { authors: new Set<string>(), ascendancies: new Set<string>() }
    const author = text(file.input.author)
    const ascendancy = text(file.input.ascendancy)
    if (author !== null) info.authors.add(author)
    if (ascendancy !== null) info.ascendancies.add(ascendancy)
    linked.set(link, info)
  }
  const separated = new Set<string>()
  const groups = new Map<string, TranslatedFile[]>()
  const fallbacks: { key: string; fallback: Fallback }[] = []
  for (const file of files) {
    const fallback = fallbackOf(file)
    let key =
      (fallback === null
        ? undefined
        : fallbacks.find((item) => sameSeries(item.fallback, fallback))?.key) ?? seriesKey(file)
    const link = text(file.input.link)
    const info = link === null ? undefined : linked.get(link)
    if (info !== undefined && (info.authors.size > 1 || info.ascendancies.size > 1)) {
      key += `|${JSON.stringify([text(file.input.author), text(file.input.ascendancy)])}`
      separated.add(key)
    }
    if (fallback !== null) fallbacks.push({ key, fallback })
    const list = groups.get(key)
    if (list === undefined) groups.set(key, [file])
    else list.push(file)
  }
  return [...groups.entries()].map(([key, list]) => {
    // 天赋点数只是排序依据；缺少天赋的文件不能被当成最早阶段。同数保持导入顺序。
    const complete = list.every((file) => file.preview.passives.length > 0)
    const ordered = complete
      ? [...list].sort((a, b) => a.preview.passives.length - b.preview.passives.length)
      : list
    const stages = ordered.map((file) => {
      const name = text(file.input.name)
      return { file, label: name === null ? file.name : splitStageName(name).stage }
    })
    const first = ordered[0]
    const firstName = first === undefined ? null : text(first.input.name)
    // 各阶段名称截断程度不同，标题取最完整（最长）的构筑名；等长保持阶段顺序
    let seriesName: string | null = null
    for (const file of ordered) {
      const name = text(file.input.name)
      const series = name === null ? null : splitStageName(name).series
      if (series !== null && (seriesName === null || series.length > seriesName.length)) {
        seriesName = series
      }
    }
    const title = (stages.length > 1 ? seriesName : null) ?? firstName ?? first?.name ?? ''
    return {
      key,
      title,
      author: first === undefined ? null : text(first.input.author),
      stages,
      order: complete ? 'passives' : 'import',
      separated: separated.has(key),
    }
  })
}

/** 构筑的显示名：同一链接被作者／升华拆开时追加二者区分（看板“切换构筑”与左列组标题共用） */
export function seriesLabel(series: Series): string {
  if (!series.separated) return series.title
  const first = series.stages[0]?.file
  const ascendancy = first?.preview.ascendancy?.text ?? first?.input.ascendancy ?? '升华未填写'
  return `${series.title} · ${series.author ?? '作者未填写'} · ${ascendancy}`
}

/** 手动顺序只作用于当前构筑：已移除的文件忽略，新导入的阶段追加，翻译与文件内容不变。 */
export function applyStageOrder(series: Series, ids: readonly string[]): Series {
  const remaining = new Map(series.stages.map((stage) => [stage.file.id, stage]))
  // 原文件已全部移除：新导入的文件没有可沿用的手动顺序，回到当前建议。
  if (!ids.some((id) => remaining.has(id))) return series
  const stages: Stage[] = []
  for (const id of ids) {
    const stage = remaining.get(id)
    if (stage === undefined) continue
    stages.push(stage)
    remaining.delete(id)
  }
  stages.push(...remaining.values())
  return { ...series, stages, order: 'manual' }
}

export function slotKey(slot: PreviewSlot): string {
  return `${slot.inventoryId}#${slot.slotX}`
}

function rank(inventoryId: string): number {
  const at = (SLOT_ORDER as readonly string[]).indexOf(inventoryId)
  return at === -1 ? SLOT_ORDER.length : at
}

function changeOf(
  previous: { identity: string; base: string } | null | undefined,
  cell: { identity: string; base: string },
  column: number,
): Change | null {
  if (column === 0) return null
  if (!previous) return 'added'
  if (previous.base !== cell.base) return 'changed'
  return previous.identity === cell.identity ? 'same' : 'modded'
}

function withChanges<C extends { identity: string; base: string; change: Change | null }>(
  cells: readonly (C | null)[],
): (C | null)[] {
  return cells.map((cell, column) =>
    cell === null ? null : { ...cell, change: changeOf(cells[column - 1], cell, column) },
  )
}

/** 规范解析 level_interval：整数 n → [n, n]；合法 [min, max] (0 <= min <= max) → [min, max]；其余视为不限等级（null）。 */
export function parseLevelInterval(list: unknown, index: number): readonly [number, number] | null {
  if (!Array.isArray(list)) return null
  const entry: unknown = list[index]
  if (entry === null || typeof entry !== 'object') return null
  const raw = (entry as { level_interval?: unknown }).level_interval
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) return [raw, raw]
  if (Array.isArray(raw) && raw.length >= 2) {
    const [from, to] = raw
    if (
      typeof from === 'number' &&
      typeof to === 'number' &&
      Number.isInteger(from) &&
      Number.isInteger(to) &&
      from >= 0 &&
      to >= from
    ) {
      return [from, to]
    }
  }
  return null
}

export function parseWeaponSet(list: unknown, index: number): 0 | 1 | 2 {
  if (!Array.isArray(list)) return 0
  const entry: unknown = list[index]
  if (entry === null || typeof entry !== 'object') return 0
  const ws = (entry as { weapon_set?: unknown }).weapon_set
  return ws === 1 || ws === 2 ? ws : 0
}

/** 剥离行内 <tag>{...} 颜色/粗体标记，只留纯文本，避免换色被误判成换基底 */
export function stripMarkupLine(line: string): string {
  const spans = splitMarkupLines(line)[0]
  return spans === undefined ? line.trim() : spanText(spans).trim()
}

function supportsListAt(skills: unknown, index: number): unknown {
  if (!Array.isArray(skills)) return undefined
  const entry: unknown = skills[index]
  if (entry === null || typeof entry !== 'object') return undefined
  return (entry as { support_skills?: unknown }).support_skills
}

export function gearRows(stages: readonly Stage[], locale: Locale = 'zh-CN'): GearRow[] {
  const rows = new Map<string, GearRow & { dupIndex: number }>()
  stages.forEach((stage, column) => {
    // 同格有多条（含不限级 + 有区间）时，与配装盘保持一致：有效区间优先于不限级，起点高者优先，窄区间优先，同级按 rawIndex
    const byBase = new Map<string, PreviewSlot[]>()
    for (const slot of stage.file.preview.slots) {
      const baseKey = slotKey(slot)
      const list = byBase.get(baseKey) ?? []
      list.push(slot)
      byBase.set(baseKey, list)
    }
    for (const [baseKey, group] of byBase) {
      const ordered = [...group].sort((a, b) => {
        const aIv = parseLevelInterval(stage.file.input.inventory_slots, a.rawIndex)
        const bIv = parseLevelInterval(stage.file.input.inventory_slots, b.rawIndex)
        const aMin = aIv === null ? -1 : aIv[0]
        const bMin = bIv === null ? -1 : bIv[0]
        if (bMin !== aMin) return bMin - aMin
        const aMax = aIv === null ? Number.MAX_SAFE_INTEGER : aIv[1]
        const bMax = bIv === null ? Number.MAX_SAFE_INTEGER : bIv[1]
        if (aMax !== bMax) return aMax - bMax
        return a.rawIndex - b.rawIndex
      })
      ordered.forEach((slot, nth) => {
        const key = nth === 0 ? baseKey : `${baseKey}#dup${nth + 1}`
        let row = rows.get(key)
        if (row === undefined) {
          const baseLabel = stageSlotLabel(slot, locale)
          row = {
            key,
            label: nth === 0 ? baseLabel : `${baseLabel}（附加 ${nth + 1}）`,
            inventoryId: slot.inventoryId,
            slotX: slot.slotX,
            dupIndex: nth,
            cells: stages.map(() => null),
          }
          rows.set(key, row)
        }
        const original = additionalTextAt(stage.file.input.inventory_slots, slot.rawIndex)
        const firstLine = stripMarkupLine((original ?? '').split('\n')[0] ?? '')
        row.cells[column] = {
          slot,
          identity: `${slot.uniqueName ?? ''}\u0000${original ?? ''}`,
          base: `${slot.uniqueName ?? ''}\u0000${firstLine}`,
          change: null,
        }
      })
    }
  })
  return [...rows.values()]
    .sort(
      (a, b) =>
        rank(a.inventoryId) - rank(b.inventoryId) ||
        (a.inventoryId === b.inventoryId ? a.slotX - b.slotX || a.dupIndex - b.dupIndex : 0),
    )
    .map(({ dupIndex: _dup, ...row }) => ({ ...row, cells: withChanges(row.cells) }))
}

export function skillRows(stages: readonly Stage[]): SkillRow[] {
  interface InternalCell extends SkillCell {
    suppIds: string
    suppSig: string
  }
  interface InternalRow {
    key: string
    gem: string
    name: PreviewName
    cells: (InternalCell | null)[]
  }
  const rows: InternalRow[] = []
  const rowsByGem = new Map<string, InternalRow[]>()

  stages.forEach((stage, column) => {
    const byGem = new Map<string, InternalCell[]>()
    stage.file.preview.skills.forEach((skill, index) => {
      const gem = gemKey(skill.id)
      const ownNote = (additionalTextAt(stage.file.input.skills, index) ?? '').trim()
      const rawSupports = supportsListAt(stage.file.input.skills, index)
      const suppIds = skill.supports.map((support) => gemKey(support.id)).join(',')
      const suppSig = skill.supports
        .map((support, j) => {
          const sNote = (additionalTextAt(rawSupports, j) ?? '').trim()
          return sNote === '' ? gemKey(support.id) : `${gemKey(support.id)}:${sNote}`
        })
        .join(',')
      const cell: InternalCell = {
        skill,
        index,
        base: gem,
        suppIds,
        suppSig,
        identity: ownNote === '' ? suppSig : `${suppSig}\u0000${ownNote}`,
        change: null,
      }
      const list = byGem.get(gem) ?? []
      list.push(cell)
      byGem.set(gem, list)
    })

    // 同一主技能有多组时：优先按完全一致（identity）、其次按辅助 ID 组合（suppIds）对齐上一阶段行，
    // 避免两整组连法在 JSON 里互换顺序被误报成两行“辅助有变化”
    for (const [gem, incoming] of byGem) {
      const existing = rowsByGem.get(gem) ?? []
      const usedRows = new Set<InternalRow>()
      const assigned = new Map<number, InternalRow>()

      const lastCellOf = (row: InternalRow): InternalCell | null => {
        for (let c = column - 1; c >= 0; c -= 1) {
          const prev = row.cells[c]
          if (prev !== null && prev !== undefined) return prev
        }
        return null
      }

      // 第一轮：精确 identity 对齐
      incoming.forEach((cell, idx) => {
        const match = existing.find(
          (row) => !usedRows.has(row) && lastCellOf(row)?.identity === cell.identity,
        )
        if (match !== undefined) {
          usedRows.add(match)
          assigned.set(idx, match)
        }
      })
      // 第二轮：按辅助 ID 组合对齐（保持同连法备注变动落在原行）
      incoming.forEach((cell, idx) => {
        if (assigned.has(idx)) return
        const match = existing.find(
          (row) => !usedRows.has(row) && lastCellOf(row)?.suppIds === cell.suppIds,
        )
        if (match !== undefined) {
          usedRows.add(match)
          assigned.set(idx, match)
        }
      })
      // 第三轮：余下按顺序填入空行或新建行
      incoming.forEach((cell, idx) => {
        let target = assigned.get(idx)
        if (target === undefined) {
          target = existing.find((row) => !usedRows.has(row))
          if (target === undefined) {
            target = {
              key: `${gem}#${existing.length}`,
              gem,
              name: cell.skill,
              cells: stages.map(() => null),
            }
            existing.push(target)
            rowsByGem.set(gem, existing)
            rows.push(target)
          }
          usedRows.add(target)
        }
        target.cells[column] = cell
      })
    }
  })

  return rows.map(({ gem: _gem, cells, ...row }) => ({
    ...row,
    cells: cells.map((cell, column) => {
      if (cell === null) return null
      const prev = column > 0 ? cells[column - 1] : null
      const change = changeOf(prev, cell, column)
      const supportsChanged =
        change === 'modded' && prev !== null && prev !== undefined
          ? prev.suppSig !== cell.suppSig
          : undefined
      const { suppIds: _ids, suppSig: _sig, ...publicCell } = cell
      return {
        ...publicCell,
        ...(supportsChanged !== undefined ? { supportsChanged } : {}),
        change,
      }
    }),
  }))
}

export function passiveSummary(
  passives: readonly PreviewName[],
  rawPassives?: unknown,
): PassiveCount[] {
  const counts = new Map<string, PassiveCount>()
  passives.forEach((name, index) => {
    const weaponSet = parseWeaponSet(rawPassives, index)
    const key = `${name.text ?? name.en ?? name.id}@ws:${weaponSet}`
    const hit = counts.get(key)
    if (hit === undefined) counts.set(key, { name, count: 1, weaponSet })
    else hit.count += 1
  })
  return [...counts.values()].sort((a, b) => b.count - a.count || a.weaponSet - b.weaponSet)
}

export function slotCellName(
  slot: PreviewSlot,
  entry: FieldWithRows | undefined,
  locale: Locale = 'zh-CN',
): CellName {
  if (slot.uniqueName !== null) {
    return slot.uniqueText === null
      ? { zh: slot.uniqueName, en: null, translated: false }
      : { zh: slot.uniqueText, en: slot.uniqueName, translated: true }
  }
  const first = entry?.rows[0]
  if (first?.base === true) {
    const en = spanText(first.en)
    if (first.zh === null || isMissedRow(first, true))
      return { zh: en, en: null, translated: false }
    return { zh: spanText(first.zh), en, translated: true }
  }
  return { zh: stageSlotLabel(slot, locale), en: null, translated: slot.label !== null }
}

export function missPrefixes(misses: readonly MissEntry[]): Set<string> {
  const out = new Set<string>()
  for (const miss of misses) {
    const match = /^(inventory_slots|skills)\[(\d+)\]/.exec(miss.path)
    if (match !== null) out.add(`${match[1]}[${match[2]}]`)
  }
  return out
}
