// 首页黑曜展台核心引擎（DESIGN §6.1）：
// 1) 接入真实 @poe2-tools/item-core 与仓库词典做全品类鉴装、自动秒伤换算与区间 Roll 条；
// 2) 严格三态分离（可检视 / 可用当前通货 / 可移交 CoE），对已腐化、已镜像、未鉴定、不足门槛、
//    缺失高级词缀分组等装备直接前置拦截且零假百分比；满足条件时仅输出确定性游戏规则与均匀显式词缀占比，绝不伪造权重。
import type { DictBundle, StatEntry } from '@poe2-tools/build-core'
import { createCoeUrl, type InspectedMod, type Roll } from '@poe2-tools/item-core'
import {
  canonicalItemClass,
  type ItemDictionary,
  type ItemDocument,
  type ItemInspection,
  inspectItem,
  parseItem,
} from '@poe2-tools/item-core/text'
import {
  isVerifiedHybridExplicit,
  isVerifiedMultiLineImplicit,
  isVerifiedSerleBase,
} from './catalogSignatures'
import { normalizeItemInput } from './clipboard'

export type OrbId = 'chaos' | 'exalt' | 'annul' | 'divine' | 'fracture'
export type OmenId = 'none' | 'prefix' | 'suffix'

export interface RollSummary {
  label: string
  /** 固定值（min === max）为 null，不渲染伪进度条 */
  pct: number | null
}

export interface AltarStatView {
  line: number
  raw: string
  /** 输入为英文时从国服词典回填的中文译文；输入本身为中文时为 null */
  chinese: string | null
  english: string | null
  candidates: readonly { id: string; english: string }[]
  rolls: readonly Roll[]
  rollSummaries: readonly RollSummary[]
}

export interface AltarAffixView {
  key: string
  kind: InspectedMod['mod']['kind']
  headerLine: number
  name: string | null
  tier: number | null
  states: readonly ('crafted' | 'desecrated' | 'fractured')[]
  stats: readonly AltarStatView[]
}

export interface AltarExtraLineView {
  line: number
  raw: string
  english: string | null
  candidates: readonly { id: string; english: string }[]
}

export interface WeaponDpsSummary {
  aps: number
  physDps: number
  eleDps: number
  chaosDps: number
  totalDps: number
}

export interface AltarItemFlags {
  corrupted: boolean
  twiceCorrupted: boolean
  mirrored: boolean
  unidentified: boolean
  fractured: boolean
  split: boolean
}

export type CoeExportStatus = 'verified-ready' | 'export-with-boundary' | 'blocked'

export interface AltarItemView {
  item: ItemDocument
  inspection: ItemInspection
  locale: ItemDocument['locale']
  classDisplay: string
  classEn: string
  rarity: ItemDocument['rarity']
  rarityLabel: string
  nameDisplay: string
  baseDisplay: string
  baseLine: number | null
  baseEn: string | null
  baseZh: string | null
  baseCandidates: readonly { id: string; english: string }[]
  itemLevel: number | null
  properties: readonly string[]
  requirements: readonly string[]
  socketCount: number
  runes: readonly AltarExtraLineView[]
  skills: readonly AltarExtraLineView[]
  unknownLines: readonly { line: number; raw: string }[]
  weaponDps: WeaponDpsSummary | null
  implicits: readonly AltarAffixView[]
  prefixes: readonly AltarAffixView[]
  suffixes: readonly AltarAffixView[]
  others: readonly AltarAffixView[]
  maxPrefixes: number
  maxSuffixes: number
  totalMaxExplicits: number
  hasUncertainAffixStructure: boolean
  hasUnlocatedFracture: boolean
  invalidCapacityReason: string | null
  flags: AltarItemFlags
  flagLabels: readonly { label: string; tone: 'danger' | 'fractured' }[]
  unresolvedCount: number
  ambiguousCount: number
  issues: readonly { line: number | null; message: string }[]
  coeStatus: CoeExportStatus
  coeUrl: string | null
  coeNotice: string
  bridgeReasons: readonly string[]
  exportText: string
}

export interface AffixLensEffect {
  tone: 'risk' | 'immune' | 'reroll'
  tag: string
}

export interface RecommendedOmen {
  id: 'prefix' | 'suffix'
  /** 官方国服预兆译名（逐字取自 data/craft/catalog.json localizedNames['zh-CN']） */
  zhName: string
  enName: string
  /** 对应预兆开关的可访问操作描述（仅移除前缀 / 仅移除后缀） */
  actionLabel: string
}

export interface CurrencyLensResult {
  orbId: OrbId
  operable: boolean
  headline: string
  ruleText: string
  alertKind: 'none' | 'warn' | 'safe' | 'blocked'
  alertText: string
  /** 仅在目标侧存在可移除未破裂词缀且切换后可令全部想保词缀安全脱险时才推荐，杜绝推向不可用态 */
  recommendedOmen: RecommendedOmen | null
  supportsOmen: boolean
  effectiveOmen: OmenId
  highlightOpenP: boolean
  highlightOpenS: boolean
  rowEffects: ReadonlyMap<string, AffixLensEffect>
}

const RARITY_LABELS: Record<ItemDocument['rarity'], string> = {
  normal: '普通',
  magic: '魔法',
  rare: '稀有',
  unique: '传奇',
}

/** 23 种已通过 CoE 保真验收的普通法器官方英文基底名（与 packages/item-core/src/export.ts 对齐，不虚构中文译名）。 */
const VERIFIED_FOCUS_ENGLISH_BASES = [
  'Antler Focus',
  'Arrayed Focus',
  'Attuned Focus',
  'Crystal Focus',
  'Cultist Focus',
  'Druidic Focus',
  'Elegant Focus',
  'Engraved Focus',
  'Hallowed Focus',
  'Jingling Focus',
  'Leyline Focus',
  'Magus Focus',
  'Plumed Focus',
  'Runed Focus',
  'Sacred Focus',
  'Staghorn Focus',
  'Tasalian Focus',
  'Tonal Focus',
  'Twig Focus',
  'Voodoo Focus',
  'Whorl Focus',
  'Woven Focus',
  'Wreath Focus',
] as const

/** 官方英文物品类别 → 国服简体类别名（取自 data/l10n/coe-beta/ui.zh-CN.json 与 itemClasses.ts）。 */
const CLASS_EN_TO_ZH: Readonly<Record<string, string>> = {
  Amulets: '项链',
  Amulet: '项链',
  Belts: '腰带',
  Belt: '腰带',
  'Body Armours': '胸甲',
  'Body Armour': '胸甲',
  Boots: '靴子',
  Bows: '弓',
  Bow: '弓',
  Bucklers: '轻盾',
  Buckler: '轻盾',
  Charms: '咒符',
  Charm: '咒符',
  Claws: '爪',
  Claw: '爪',
  Crossbows: '弩',
  Crossbow: '弩',
  Daggers: '匕首',
  Dagger: '匕首',
  Flails: '连枷',
  Flail: '连枷',
  Flasks: '药剂',
  Flask: '药剂',
  Foci: '法器',
  Focus: '法器',
  Gloves: '手套',
  Helmets: '头盔',
  Helmet: '头盔',
  Jewels: '珠宝',
  Jewel: '珠宝',
  'Life Flasks': '生命药剂',
  'Mana Flasks': '魔力药剂',
  'One Hand Axes': '单手斧',
  'One Hand Axe': '单手斧',
  'One Hand Maces': '单手锤',
  'One Hand Mace': '单手锤',
  'One Hand Swords': '单手剑',
  'One Hand Sword': '单手剑',
  Quarterstaves: '节杖',
  Quarterstaff: '节杖',
  Quivers: '箭袋',
  Quiver: '箭袋',
  Relics: '圣物',
  Relic: '圣物',
  Rings: '戒指',
  Ring: '戒指',
  Sceptres: '权杖',
  Sceptre: '权杖',
  Shields: '盾牌',
  Shield: '盾牌',
  Spears: '长矛',
  Spear: '长矛',
  Staves: '法杖',
  Staff: '法杖',
  Talismans: '魔符',
  Talisman: '魔符',
  'Two Hand Axes': '双手斧',
  'Two Hand Axe': '双手斧',
  'Two Hand Maces': '双手锤',
  'Two Hand Mace': '双手锤',
  'Two Hand Swords': '双手剑',
  'Two Hand Sword': '双手剑',
  Wands: '短杖',
  Wand: '短杖',
}

const STRUCTURAL_DIAG_CODES = new Set([
  'unknown-line',
  'unknown-mod-header',
  'empty-mod-group',
  'incomplete-roll-range',
])

const HAN_RE = /\p{Script=Han}/u

const VERIFIED_FOCUS_INPUT_NAMES: Record<string, readonly string[]> = Object.fromEntries(
  VERIFIED_FOCUS_ENGLISH_BASES.map((name) => [name, [name]]),
)

/** 与 packages/item-core/src/charmText.ts:14 对齐，完整覆盖单复数英文及简繁中文咒符类别。 */
export function isCharmItemClass(itemClass: string): boolean {
  return /^(?:咒符|護符|Charms?)$/i.test(itemClass.trim())
}

function isFlaskItemClass(itemClass: string, classEn: string): boolean {
  return (
    /^(?:(?:Life|Mana)\s+Flasks?|Flasks?|生命药剂|魔力药剂|生命藥劑|魔力藥劑|药剂|藥劑)$/i.test(
      itemClass.trim(),
    ) || /^(?:(?:Life|Mana)\s+Flasks?|Flasks?)$/i.test(classEn)
  )
}

function isJewelItemClass(itemClass: string, classEn: string): boolean {
  return /^(?:Jewels?|珠宝|珠寶)$/i.test(itemClass.trim()) || /^Jewels?$/i.test(classEn)
}

/** 将已加载的本站词典转为 item-core 所需的 ItemDictionary（纯内存，不发额外请求）。 */
export function itemDictionaryFromBundle(bundle: DictBundle | null): ItemDictionary {
  if (bundle === null) {
    return {
      inputNames: { bases: VERIFIED_FOCUS_INPUT_NAMES, uniques: {} },
      mixedInput: true,
    }
  }
  return {
    items: {
      bases: bundle.items?.bases ?? {},
      uniques: bundle.items?.uniques ?? {},
    },
    inputNames: {
      bases: VERIFIED_FOCUS_INPUT_NAMES,
      uniques: {},
    },
    stats: {
      entries: bundle.stats?.entries ?? [],
    },
    mixedInput: true,
  }
}

/** 将属性行中的英文后缀转为中文标签，保持数值原样。 */
export function localizePropertyLine(line: string): string {
  return line
    .replace(/\s*\(augmented\)/gi, '（已强化）')
    .replace(/\s*\(unmet\)/gi, '（未满足）')
    .trim()
}

function parseDamageRanges(segment: string): number {
  let sum = 0
  for (const match of segment.matchAll(/(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)/g)) {
    const lo = Number(match[1])
    const hi = Number(match[2])
    if (Number.isFinite(lo) && Number.isFinite(hi)) sum += (lo + hi) / 2
  }
  return sum
}

/** 仅按原文武器面板块做数学换算（物理/元素/混沌平均伤害 × 每秒攻击次数），不重复叠加词缀、不虚构权重。 */
export function computeWeaponDps(properties: readonly string[]): WeaponDpsSummary | null {
  const joined = properties.join('\n')
  const apsMatch = /(?:每秒攻击次数|每秒攻擊次數|Attacks per Second)\s*[:：]\s*([0-9.]+)/i.exec(
    joined,
  )
  if (!apsMatch) return null
  const aps = Number(apsMatch[1])
  if (!Number.isFinite(aps) || aps <= 0) return null

  let physAvg = 0
  let eleAvg = 0
  let chaosAvg = 0
  for (const raw of properties) {
    const line = raw.trim()
    const phys = /^(?:物理伤害|物理傷害|Physical Damage)\s*[:：]\s*(.+)$/i.exec(line)
    if (phys?.[1]) {
      physAvg += parseDamageRanges(phys[1])
      continue
    }
    const ele =
      /^(?:元素伤害|元素傷害|Elemental Damage|火焰伤害|火焰傷害|Fire Damage|冰霜伤害|冰冷傷害|Cold Damage|闪电伤害|閃電傷害|Lightning Damage)\s*[:：]\s*(.+)$/i.exec(
        line,
      )
    if (ele?.[1]) {
      eleAvg += parseDamageRanges(ele[1])
      continue
    }
    const chaos = /^(?:混沌伤害|混沌傷害|Chaos Damage)\s*[:：]\s*(.+)$/i.exec(line)
    if (chaos?.[1]) {
      chaosAvg += parseDamageRanges(chaos[1])
    }
  }
  const physDps = physAvg * aps
  const eleDps = eleAvg * aps
  const chaosDps = chaosAvg * aps
  const totalDps = physDps + eleDps + chaosDps
  if (totalDps <= 0) return null
  return {
    aps,
    physDps: Math.round(physDps),
    eleDps: Math.round(eleDps),
    chaosDps: Math.round(chaosDps),
    totalDps: Math.round(totalDps),
  }
}

/** 仅对真正的双端点点伤词缀（剥离括号范围后匹配 # to # ... damage 与 # - # ... 伤害）合并为均伤区间。 */
function isPairedDamageStat(statText: string): boolean {
  const stripped = statText.replace(/\([^)]*\)/g, '').trim()
  if (!stripped) return false
  if (/(?:chance\s+to|几率|機率|for\s+[\d.]+\s*seconds?|持续|持續)/i.test(stripped)) return false
  const num = String.raw`[+-]?\d+(?:\.\d+)?`
  return (
    new RegExp(String.raw`${num}\s+to\s+${num}[^\n]*\bdamage\b`, 'i').test(stripped) ||
    new RegExp(String.raw`${num}\s*(?:[-–—]|至|到)\s*${num}[^\n]*(?:伤害|傷害)`).test(stripped)
  )
}

function formatRollNum(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

/** 计算单值、成对点伤（含一端固定）或多独立数值的区间摘要：非伤害双值分开展示，固定值（min===max）标示固定值。 */
export function computeRollSummaries(
  rolls: readonly Roll[],
  statText = '',
): readonly RollSummary[] {
  const ranged = rolls.filter(
    (roll): roll is Roll & { range: [number, number] } => roll.range !== null,
  )
  if (ranged.length === 0) return []

  if (rolls.length === 2 && isPairedDamageStat(statText)) {
    const [a, b] = rolls
    if (a && b) {
      const aMin = a.range ? Math.min(a.range[0], a.range[1]) : a.value
      const aMax = a.range ? Math.max(a.range[0], a.range[1]) : a.value
      const bMin = b.range ? Math.min(b.range[0], b.range[1]) : b.value
      const bMax = b.range ? Math.max(b.range[0], b.range[1]) : b.value
      const val = (a.value + b.value) / 2
      const min = (aMin + bMin) / 2
      const max = (aMax + bMax) / 2
      if (max <= min) {
        return [{ label: `均伤固定值 ${formatRollNum(min)}`, pct: null }]
      }
      const pct = Math.max(0, Math.min(100, Math.round(((val - min) / (max - min)) * 100)))
      return [{ label: `均伤区间 ${formatRollNum(min)}–${formatRollNum(max)}`, pct }]
    }
  }

  return ranged.map((roll, index) => {
    const min = Math.min(roll.range[0], roll.range[1])
    const max = Math.max(roll.range[0], roll.range[1])
    const prefix = ranged.length > 1 ? `第 ${index + 1} 项` : ''
    if (max <= min) {
      return { label: `${prefix}固定值 ${formatRollNum(min)}`, pct: null }
    }
    const pct = Math.max(0, Math.min(100, Math.round(((roll.value - min) / (max - min)) * 100)))
    return { label: `${prefix}数值区间 ${formatRollNum(min)}–${formatRollNum(max)}`, pct }
  })
}

interface ExtractedStatToken {
  sign: '+' | '-' | ''
  num: string
}

/** 将已解析的英文词缀按国服词典模板回填为保留正负号与 (min-max) 区间的中文对照文本。 */
function translateEnglishStatToChinese(
  raw: string,
  english: string | null,
  candidates: readonly { id: string; english: string }[],
  statById: ReadonlyMap<string, StatEntry>,
): string | null {
  if (english === null) return null
  const matched = candidates.find((c) => c.english === english) ?? candidates[0]
  if (!matched) return null
  const entry = statById.get(matched.id)
  if (!entry?.text) return null

  const stripped = raw
    .replace(/\s*—\s*Unscalable Value$/i, '')
    .replace(/(?:\s*\((?:crafted|desecrated|fractured|rune|implicit|enchant|scourge)\))+$/gi, '')
    .trim()

  // 同时保留句首及句中数值自带的正负号（如 Enemies in your Presence have -10(-15--5)% to Fire Resistance）
  const tokens: ExtractedStatToken[] = []
  const tokenPattern =
    /(?:^|(?<=[\s:(]))([+-]?)(\d+(?:\.\d+)?(?:\s*\(\s*[+-]?\d+(?:\.\d+)?(?:\s*[-–—]\s*[+-]?\d+(?:\.\d+)?)?\s*\))?)/g
  for (const match of stripped.matchAll(tokenPattern)) {
    const sign = (match[1] ?? '') as '+' | '-' | ''
    const num = (match[2] ?? '').replace(/\s+/g, '')
    if (num) tokens.push({ sign, num })
  }

  let ordered = tokens
  if (entry.order !== undefined) {
    if (entry.order.length !== tokens.length) return null
    const next: ExtractedStatToken[] = []
    for (const idx of entry.order) {
      const value = tokens[idx]
      if (value === undefined) return null
      next.push(value)
    }
    ordered = next
  }

  let used = 0
  const filled = entry.text.replace(/([+-]?)#/g, (_match, tplSign: string) => {
    const token = ordered[used]
    used += 1
    if (!token) return `${tplSign}#`
    const effectiveSign = token.sign !== '' ? token.sign : tplSign
    return `${effectiveSign}${token.num}`
  })
  return used === ordered.length ? filled : null
}

/** 严格整行锚定前缀/后缀容量增减声明（禁止子串误匹配畸形符文行）。 */
function parseCapacityDelta(text: string): { kind: 'prefix' | 'suffix'; delta: number } | null {
  const en =
    /^\s*([+-]\d+)\s+(Prefix|Suffix)\s+Modifiers?\s+allowed(?:\s*\((?:rune|crafted|implicit)\))?\s*$/i.exec(
      text,
    )
  if (en?.[1] && en[2]) {
    return {
      kind: en[2].toLowerCase() === 'prefix' ? 'prefix' : 'suffix',
      delta: Number(en[1]),
    }
  }
  const zh =
    /^\s*(?:允许的|允許的)(前缀|后缀|前綴|後綴)\s*([+-]\d+)(?:\s*\((?:rune|crafted|implicit)\))?\s*$/.exec(
      text,
    )
  if (zh?.[1] && zh[2]) {
    return {
      kind: zh[1] === '前缀' || zh[1] === '前綴' ? 'prefix' : 'suffix',
      delta: Number(zh[2]),
    }
  }
  return null
}

/**
 * 计算前后缀与总显式词缀上限：
 * 严格遵循 packages/item-core/src/{affixCapacity,skillVariantAmulets,serleRune}.ts 与 docs/crafting-rules.md。
 */
function computeExplicitCapacity(
  item: ItemDocument,
  classEn: string,
  baseEn: string | null,
  implicits: readonly AltarAffixView[],
  explicits: readonly AltarAffixView[],
  runes: readonly AltarExtraLineView[],
): { prefix: number; suffix: number; total: number; invalidCapacityReason: string | null } {
  // 先校验已识别的符文容量词缀（含普通/传奇/药剂，避免提前返回漏掉非法 Serle 诊断与 CoE 拦截）
  let invalidCapacityReason: string | null = null
  let serleBonus = 0
  const capacityRunes = runes.flatMap((rune) => {
    if (rune.english === null) return []
    const delta = parseCapacityDelta(rune.english)
    return delta ? [{ rune, delta }] : []
  })
  if (capacityRunes.length > 0) {
    const first = capacityRunes[0]
    const baseEligible = isVerifiedSerleBase(baseEn, classEn)
    if (capacityRunes.length > 1) {
      invalidCapacityReason =
        '检测到多条符文增容词缀（Serle 符文限一，重复镶嵌与容量叠加尚未核实），不累加额外空位。'
    } else if (!baseEligible) {
      invalidCapacityReason =
        '当前装备基底或类别不在已核实的 Serle 符文增容范围内，不计入额外空位。'
    } else if (item.rarity !== 'rare') {
      invalidCapacityReason = '普通、魔法或传奇装备的 Serle 符文容量规则尚未核实，不计入额外空位。'
    } else if (
      first &&
      first.delta.kind === 'suffix' &&
      (first.delta.delta === 1 || first.delta.delta === 2)
    ) {
      serleBonus = first.delta.delta
    } else {
      invalidCapacityReason = '检测到超出已验证范围的符文容量词缀，不计入额外空位。'
    }
  }

  if (item.rarity === 'normal' || item.rarity === 'unique') {
    return { prefix: 0, suffix: 0, total: 0, invalidCapacityReason }
  }
  if (isFlaskItemClass(item.itemClass, classEn)) {
    const limit = item.rarity === 'magic' ? 1 : 0
    return { prefix: limit, suffix: limit, total: limit * 2, invalidCapacityReason }
  }
  const isJewel = isJewelItemClass(item.itemClass, classEn)
  const baseLimit = item.rarity === 'magic' ? 1 : isJewel ? 2 : 3
  const cap = { prefix: baseLimit, suffix: baseLimit + serleBonus }

  let seenImplicitPrefixDelta = false
  let seenImplicitSuffixDelta = false

  for (const mod of implicits) {
    for (const stat of mod.stats) {
      const delta = parseCapacityDelta(stat.english ?? stat.raw)
      if (!delta) continue
      cap[delta.kind] = Math.max(0, cap[delta.kind] + delta.delta)
      if (delta.kind === 'prefix') seenImplicitPrefixDelta = true
      else seenImplicitSuffixDelta = true
    }
  }

  // 技能变体项链基底兜底（仅当固有文本未重复写出容量行时生效，避免双重扣减）
  if (baseEn === 'Lament Amulet' && !seenImplicitPrefixDelta) {
    cap.prefix = Math.max(0, cap.prefix - 1)
  } else if (baseEn === 'Portent Amulet' && !seenImplicitSuffixDelta) {
    cap.suffix = Math.max(0, cap.suffix - 1)
  } else if (baseEn === 'Absent Amulet') {
    if (!seenImplicitPrefixDelta) cap.prefix = Math.max(0, cap.prefix - 1)
    if (!seenImplicitSuffixDelta) cap.suffix = Math.max(0, cap.suffix - 1)
  }

  // 稀有珠宝工艺增容词缀（+1 Prefix/Suffix Modifier allowed）
  for (const mod of explicits) {
    for (const stat of mod.stats) {
      const delta = parseCapacityDelta(stat.english ?? stat.raw)
      if (!delta) continue
      cap[delta.kind] = Math.max(0, cap[delta.kind] + delta.delta)
    }
  }

  // 按 affixCapacity.ts:92-99 与 docs/crafting-rules.md:379：
  // 稀有珠宝移除轻蔑工艺后仍保留已有 3 条同侧词缀，总量上限始终为 5，而未满侧按 2/2 仍可新增（3P/1S → 1 后缀空位，2P/2S → 满槽）
  const total = isJewel && item.rarity === 'rare' ? 5 : cap.prefix + cap.suffix

  return { prefix: cap.prefix, suffix: cap.suffix, total, invalidCapacityReason }
}

function countSockets(item: ItemDocument): number {
  const lines = item.blocks
    .filter((block) => block.kind === 'sockets')
    .flatMap((block) => block.lines)
  if (lines.length === 0) return 0
  const first = lines[0]?.raw ?? ''
  const body = first.replace(/^[^:：]+[:：]\s*/, '').trim()
  return body ? body.split(/[\s-]+/).filter(Boolean).length : 0
}

function isVariableRoll(roll: Roll): boolean {
  return (
    roll.range !== null &&
    Math.min(roll.range[0], roll.range[1]) < Math.max(roll.range[0], roll.range[1])
  )
}

function affixHasVariableRoll(affix: AltarAffixView): boolean {
  return affix.stats.some((stat) => stat.rolls.some(isVariableRoll))
}

function affixHasFixedRollOnly(affix: AltarAffixView): boolean {
  const hasAnyRange = affix.stats.some((stat) => stat.rolls.some((r) => r.range !== null))
  return hasAnyRange && !affixHasVariableRoll(affix)
}

function toAffixView(
  entry: InspectedMod,
  locale: ItemDocument['locale'],
  statById: ReadonlyMap<string, StatEntry>,
): AltarAffixView {
  const states = new Set<'crafted' | 'desecrated' | 'fractured'>(entry.mod.states ?? [])
  for (const { source } of entry.stats) {
    for (const st of source.states ?? []) states.add(st)
  }
  return {
    key: `${entry.mod.kind}:${entry.mod.header.line}`,
    kind: entry.mod.kind,
    headerLine: entry.mod.header.line,
    name: entry.mod.name,
    tier: entry.mod.tier,
    states: [...states],
    stats: entry.stats.map(({ source, resolution }) => {
      const chinese =
        locale === 'en'
          ? translateEnglishStatToChinese(
              source.raw,
              resolution.english,
              resolution.candidates,
              statById,
            )
          : null
      return {
        line: source.line,
        raw: source.raw,
        chinese,
        english: resolution.english,
        candidates: resolution.candidates,
        rolls: source.rolls,
        rollSummaries: computeRollSummaries(source.rolls, resolution.english ?? source.raw),
      }
    }),
  }
}

export function inspectAltarItem(
  rawInput: string,
  dictionary: ItemDictionary,
  selections: Record<number, string> = {},
): { ok: true; view: AltarItemView } | { ok: false; error: string } {
  const normalized = normalizeItemInput(rawInput)
  const parsed = parseItem(normalized)
  if (!parsed.ok) return { ok: false, error: parsed.error }
  const item = parsed.item
  const inspection = inspectItem(item, dictionary, selections)

  const statById = new Map<string, StatEntry>()
  for (const entry of dictionary.stats?.entries ?? []) {
    if (!statById.has(entry.id)) statById.set(entry.id, entry)
  }

  const affixes = inspection.mods.map((entry) => toAffixView(entry, item.locale, statById))
  const implicits = affixes.filter((a) => a.kind === 'implicit')
  const prefixes = affixes.filter((a) => a.kind === 'prefix')
  const suffixes = affixes.filter((a) => a.kind === 'suffix')
  const others = affixes.filter(
    (a) => a.kind !== 'implicit' && a.kind !== 'prefix' && a.kind !== 'suffix',
  )

  const properties = item.blocks
    .filter((block) => block.kind === 'properties')
    .flatMap((block) => block.lines.map((line) => line.raw))
  const requirements = item.blocks
    .filter((block) => block.kind === 'requirements')
    .flatMap((block) => block.lines.map((line) => line.raw))
  const runes: AltarExtraLineView[] = inspection.runes.map((entry) => ({
    line: entry.source.line,
    raw: entry.source.raw,
    english:
      entry.resolution.english !== null && !HAN_RE.test(entry.resolution.english)
        ? entry.resolution.english
        : null,
    candidates: entry.resolution.candidates.filter((c) => !HAN_RE.test(c.english)),
  }))
  const skills: AltarExtraLineView[] = inspection.skills.map((entry) => ({
    line: entry.source.line,
    raw: entry.source.raw,
    english:
      entry.resolution.english !== null && !HAN_RE.test(entry.resolution.english)
        ? entry.resolution.english
        : null,
    candidates: entry.resolution.candidates.filter((c) => !HAN_RE.test(c.english)),
  }))
  const unknownLines = item.blocks
    .filter((block) => block.kind === 'unknown')
    .flatMap((block) => block.lines.map((line) => ({ line: line.line, raw: line.raw })))

  const classEn = canonicalItemClass(item.itemClass, item.locale)
  const classDisplay =
    item.locale === 'en'
      ? (CLASS_EN_TO_ZH[classEn] ?? CLASS_EN_TO_ZH[item.itemClass.trim()] ?? item.itemClass)
      : item.itemClass

  const cap = computeExplicitCapacity(
    item,
    classEn,
    inspection.base.english,
    implicits,
    [...prefixes, ...suffixes, ...others],
    runes,
  )

  // 用构建期由 catalog.json 投影出的签名表校验全部多行词缀组（显式混合词缀 + 基底多行固有）：
  // 真实复合词缀（如 Squire's / Oyster's / Imbued）与合法多行固有照常放行，缺组头拼接严格阻断。
  const unverifiedMultiLineMods: AltarAffixView[] = []
  for (const mod of [...prefixes, ...suffixes]) {
    if (mod.stats.length < 2) continue
    const kind = mod.kind as 'prefix' | 'suffix'
    if (
      !isVerifiedHybridExplicit(
        kind,
        mod.stats.map((s) => s.english),
        mod.name,
        item.locale === 'en',
      )
    ) {
      unverifiedMultiLineMods.push(mod)
    }
  }
  for (const mod of implicits) {
    if (mod.stats.length < 2) continue
    if (
      !isVerifiedMultiLineImplicit(
        inspection.base.english,
        mod.stats.map((s) => s.english),
      )
    ) {
      unverifiedMultiLineMods.push(mod)
    }
  }

  const hasUncertainAffixStructure =
    item.diagnostics.some((d) => STRUCTURAL_DIAG_CODES.has(d.code)) ||
    unknownLines.length > 0 ||
    others.some((a) => a.kind === 'unknown') ||
    unverifiedMultiLineMods.length > 0

  const hasUnlocatedFracture =
    item.fractured === true &&
    [...prefixes, ...suffixes].every((a) => !a.states.includes('fractured'))

  const flags: AltarItemFlags = {
    corrupted: item.corrupted,
    twiceCorrupted: item.twiceCorrupted === true,
    mirrored: item.mirrored,
    unidentified: item.unidentified,
    fractured: item.fractured === true || affixes.some((a) => a.states.includes('fractured')),
    split: item.split === true,
  }
  const flagLabels: { label: string; tone: 'danger' | 'fractured' }[] = []
  if (flags.twiceCorrupted) flagLabels.push({ label: '双重腐化', tone: 'danger' })
  else if (flags.corrupted) flagLabels.push({ label: '已腐化', tone: 'danger' })
  if (flags.mirrored) flagLabels.push({ label: '已镜像', tone: 'danger' })
  if (flags.unidentified) flagLabels.push({ label: '未鉴定', tone: 'danger' })
  if (flags.fractured) flagLabels.push({ label: '已破裂', tone: 'fractured' })
  if (flags.split) flagLabels.push({ label: '分裂之物', tone: 'danger' })

  const baseLine = item.nameLines.at(-1)?.line ?? null
  const baseEn = inspection.base.english
  const baseZh = baseEn !== null ? (dictionary.items?.bases[baseEn] ?? null) : null
  const rawFirst = item.nameLines[0]?.raw ?? item.itemClass
  const rawLast = item.nameLines.at(-1)?.raw ?? rawFirst
  const uniqueZh = item.rarity === 'unique' ? (dictionary.items?.uniques[rawFirst] ?? null) : null

  const nameDisplay =
    item.locale === 'en'
      ? item.rarity === 'unique'
        ? (uniqueZh ?? rawFirst)
        : item.nameLines.length === 1
          ? (baseZh ?? rawFirst)
          : rawFirst
      : rawFirst
  const baseDisplay = item.locale === 'en' ? (baseZh ?? rawLast) : rawLast

  const issues: { line: number | null; message: string }[] = []
  let unresolvedCount = 0
  let ambiguousCount = 0

  if (inspection.base.english === null) {
    unresolvedCount += 1
    if (inspection.base.candidates.length > 1) ambiguousCount += 1
    issues.push({
      line: baseLine,
      message:
        inspection.base.candidates.length > 1
          ? '基底存在多个同名英文候选，请在装备卡顶部点选确认。'
          : '词典未收录该基底译名，英文导出已保留原文。',
    })
  }
  for (const mod of affixes) {
    for (const stat of mod.stats) {
      if (stat.english === null) {
        unresolvedCount += 1
        if (stat.candidates.length > 1) ambiguousCount += 1
        issues.push({
          line: stat.line,
          message:
            stat.candidates.length > 1
              ? `「${stat.raw}」存在 ${stat.candidates.length} 个英文候选，请直接点选。`
              : `词典未收录词缀「${stat.raw}」，已保留原文。`,
        })
      }
    }
  }
  for (const rune of runes) {
    if (rune.english === null) {
      unresolvedCount += 1
      if (rune.candidates.length > 1) ambiguousCount += 1
      issues.push({
        line: rune.line,
        message:
          rune.candidates.length > 1
            ? `符文「${rune.raw}」存在 ${rune.candidates.length} 个候选，请点选确认。`
            : `词典未收录符文「${rune.raw}」，已保留原文。`,
      })
    }
  }
  for (const skill of skills) {
    if (skill.english === null) {
      unresolvedCount += 1
      if (skill.candidates.length > 1) ambiguousCount += 1
      issues.push({
        line: skill.line,
        message:
          skill.candidates.length > 1
            ? `授予技能「${skill.raw}」存在 ${skill.candidates.length} 个候选，请点选确认。`
            : HAN_RE.test(skill.raw) && /^Grants Skill/i.test(skill.raw.trim())
              ? `授予技能「${skill.raw}」在英文标签下包含中文技能名，未转换为英文；请改用英文技能名或国服标签「获得技能」。`
              : `词典未收录授予技能「${skill.raw}」，已保留原文。`,
      })
    }
  }
  for (const mod of unverifiedMultiLineMods) {
    issues.push({
      line: mod.headerLine,
      message: `该词缀组包含 ${mod.stats.length} 行属性且未匹配目录中已知的复合词缀或基底多行固有（可能遗漏了相邻词缀组头），已暂停空位/命中率测算与 CoE 直通链接。`,
    })
  }
  if (hasUnlocatedFracture) {
    issues.push({
      line: null,
      message:
        '装备带有物品级「已破裂」标记，但未在显式词缀中定位到具体破裂行，无法确定免疫项与命中池。',
    })
  }
  if (cap.invalidCapacityReason !== null) {
    issues.push({
      line: null,
      message: cap.invalidCapacityReason,
    })
  }
  for (const diag of item.diagnostics) {
    issues.push({ line: diag.line, message: diag.message })
  }

  // 与 export.ts:344-357 一致：检查非备注/描述区块是否存在未能识别或含未转换汉字的正文行
  const headerLines = new Set(item.mods.map((mod) => mod.header.line))
  let untranslatedBlockLineCount = 0
  for (const block of item.blocks) {
    if (block.kind === 'note' || block.kind === 'description') continue
    for (const line of block.lines) {
      if (line.raw.trim() === '') continue
      const outLine = inspection.englishByLine[line.line]
      if (outLine === undefined) {
        untranslatedBlockLineCount += 1
      } else if (!headerLines.has(line.line) && HAN_RE.test(outLine)) {
        untranslatedBlockLineCount += 1
      }
    }
  }

  const hasUnconvertedContent =
    untranslatedBlockLineCount > 0 ||
    item.diagnostics.length > 0 ||
    unverifiedMultiLineMods.length > 0 ||
    cap.invalidCapacityReason !== null ||
    inspection.bridgeReasons.includes('部分区块尚未完整识别或翻译。')

  let coeStatus: CoeExportStatus = 'blocked'
  let coeUrl: string | null = null
  let coeNotice = ''

  if (inspection.bridgeText !== null) {
    coeStatus = 'verified-ready'
    coeUrl = createCoeUrl(inspection.bridgeText)
    coeNotice =
      '点击将携带英文装备文本打开 Craft of Exile，可直接测算词缀池权重；也可点右侧手动复制。'
  } else if (inspection.comparisonOnly) {
    coeStatus = 'blocked'
    coeNotice = inspection.comparisonReason ?? '此类装备仅供中英对照与鉴装，不开放 CoE 导入。'
  } else if (unresolvedCount > 0) {
    coeStatus = 'blocked'
    coeNotice =
      ambiguousCount > 0
        ? `还有 ${unresolvedCount} 项基底或词条待核对（含 ${ambiguousCount} 项同名候选），请先在左侧装备卡点选消歧后再解锁 CoE 链接。`
        : `还有 ${unresolvedCount} 项基底或词条未被国服词典收录（暂无可选候选），暂不解锁直通 CoE 链接，可展开下方核对或手动复制。`
  } else if (hasUnconvertedContent) {
    coeStatus = 'blocked'
    coeNotice =
      '原文存在未识别区块、结构诊断或未完整转换的内容（见下方待核对项），暂不解锁直通 CoE 链接；请补全高级说明或手动核对后再导入。'
  } else {
    const candidateUrl = createCoeUrl(inspection.exportText)
    if (candidateUrl.length > 16000) {
      coeStatus = 'blocked'
      coeNotice = '英文文本过长，无法直接拼进链接，请使用“复制英文文本”手动粘贴到 CoE。'
    } else {
      coeStatus = 'export-with-boundary'
      coeUrl = candidateUrl
      coeNotice =
        '全部正文已转为英文，点击将携带英文文本打开 Craft of Exile；导入后请以原站词缀与基底核对为准（也可手动复制粘贴）。'
    }
  }

  return {
    ok: true,
    view: {
      item,
      inspection,
      locale: item.locale,
      classDisplay,
      classEn,
      rarity: item.rarity,
      rarityLabel: RARITY_LABELS[item.rarity],
      nameDisplay,
      baseDisplay,
      baseLine,
      baseEn,
      baseZh,
      baseCandidates: inspection.base.candidates,
      itemLevel: item.itemLevel,
      properties,
      requirements,
      socketCount: countSockets(item),
      runes,
      skills,
      unknownLines,
      weaponDps: computeWeaponDps(properties),
      implicits,
      prefixes,
      suffixes,
      others,
      maxPrefixes: cap.prefix,
      maxSuffixes: cap.suffix,
      totalMaxExplicits: cap.total,
      hasUncertainAffixStructure,
      hasUnlocatedFracture,
      invalidCapacityReason: cap.invalidCapacityReason,
      flags,
      flagLabels,
      unresolvedCount,
      ambiguousCount,
      issues,
      coeStatus,
      coeUrl,
      coeNotice,
      bridgeReasons: inspection.bridgeReasons,
      exportText: inspection.exportText,
    },
  }
}

const ORB_HEADLINES: Record<OrbId, string> = {
  chaos: '混沌石 · 移除 1 条并随机新增 1 条词缀',
  exalt: '崇高石 · 追加 1 条新词缀',
  annul: '剥离石 · 随机移除 1 条词缀',
  divine: '神圣石 · 当前等阶区间内重掷数值',
  fracture: '破裂石 · 永久锁定 1 条非亵渎显式词缀（需 ≥4 词缀）',
}

function blockedLens(
  orbId: OrbId,
  supportsOmen: boolean,
  effectiveOmen: OmenId,
  reason: string,
  alertText: string,
): CurrencyLensResult {
  return {
    orbId,
    operable: false,
    headline: `${ORB_HEADLINES[orbId]}（不可用）`,
    ruleText: reason,
    alertKind: 'blocked',
    alertText,
    recommendedOmen: null,
    supportsOmen,
    effectiveOmen,
    highlightOpenP: false,
    highlightOpenS: false,
    rowEffects: new Map(),
  }
}

function explicitSpace(view: AltarItemView): { openP: number; openS: number; totalOpen: number } {
  const usedP = view.prefixes.length
  const usedS = view.suffixes.length
  const remaining = Math.max(0, view.totalMaxExplicits - usedP - usedS)
  const openP = Math.min(remaining, Math.max(0, view.maxPrefixes - usedP))
  const openS = Math.min(remaining, Math.max(0, view.maxSuffixes - usedS))
  return { openP, openS, totalOpen: Math.min(remaining, openP + openS) }
}

/** 严格三态分离的通货与预兆确定性规则引擎：不可执行或分组不完整时绝不输出量化风险百分比或空位承诺。 */
export function evaluateCurrencyLens(
  orbId: OrbId,
  omen: OmenId,
  view: AltarItemView,
  keptAffixes: ReadonlySet<string>,
): CurrencyLensResult {
  const supportsOmen = orbId === 'chaos' || orbId === 'annul' || orbId === 'exalt'
  const effectiveOmen: OmenId = supportsOmen ? omen : 'none'

  // 一级硬门槛：装备状态阻断（不输出任何风险百分比或词缀命中标）
  if (view.flags.corrupted || view.flags.twiceCorrupted) {
    return blockedLens(
      orbId,
      false,
      'none',
      '已腐化装备在游戏规则上不可再使用常规做装通货改造。',
      '此装备已腐化：当前通货不可用，已隐藏命中与重洗风险估算；左侧仍可正常中英鉴装与核对数值。',
    )
  }
  if (view.flags.mirrored) {
    return blockedLens(
      orbId,
      false,
      'none',
      '已镜像复制装备不可再使用任何做装通货改造。',
      '此装备为镜像复制品：通货操作不可用，仅供检视对照。',
    )
  }
  if (view.flags.unidentified) {
    return blockedLens(
      orbId,
      false,
      'none',
      '未鉴定装备无法直接使用该通货，请先在游戏内鉴定后重新按 Ctrl+Alt+C 复制。',
      '装备尚未鉴定：请先鉴定再查看通货影响。',
    )
  }
  if (isCharmItemClass(view.item.itemClass) || view.classEn === 'Charms') {
    return blockedLens(
      orbId,
      false,
      'none',
      '咒符不适用常规做装通货模拟，仅提供中英对照检视。',
      '咒符暂不开放通货影响分析。',
    )
  }
  if (view.rarity === 'normal') {
    return blockedLens(
      orbId,
      false,
      'none',
      '普通（白色）装备尚无显式词缀，需先蜕变或点金升级稀有度后再使用此通货。',
      '白色基底不可直接使用该通货。',
    )
  }
  if (view.rarity === 'unique' && orbId !== 'divine') {
    return blockedLens(
      orbId,
      false,
      'none',
      '传奇装备不可使用混沌／崇高／剥离／破裂石，仅神圣石可在词缀浮动区间内重掷数值。',
      '传奇装备仅支持切换到「神圣石」核对重掷数值范围。',
    )
  }

  // 结构不完整门禁（常规 Ctrl+C 缺组头、多行未验证显式组或未分类属性行）：
  // 保持左侧可检视，但暂停空位与命中率测算，绝不在残缺计数上输出确定结论。
  if (view.hasUncertainAffixStructure) {
    return blockedLens(
      orbId,
      false,
      'none',
      '当前文本缺少完整高级词缀分组、存在未核实的多行显式词缀组或无法分类的属性行，无法可靠核对前后缀数量与命中池；请在游戏中按 Ctrl+Alt+C 重新复制完整文本。',
      '词缀分组边界无法确认，已暂停空位与风险读数；左侧仍可对照检视。',
    )
  }

  // 物品级已破裂标记与行级定位冲突（docs/crafting-rules.md:1075）：
  // 缺少具体破裂行标记时无法确定免疫词缀与合法候选池，禁止输出假风险占比。
  if (view.hasUnlocatedFracture) {
    if (orbId === 'fracture') {
      return blockedLens(
        orbId,
        false,
        'none',
        '此装备带有已破裂标记，游戏规则上不可再次使用破裂石。',
        '装备已破裂：不可重复使用破裂石。',
      )
    }
    return blockedLens(
      orbId,
      false,
      'none',
      '此装备带有物品级「已破裂」标记，但未标出具体哪一条显式词缀被锁定，无法确定免疫项与候选池；请按 Ctrl+Alt+C 复制完整高级文本后再核对。',
      '破裂位置未知，已暂停命中与重洗估算；左侧仍可对照检视。',
    )
  }

  const explicits = [...view.prefixes, ...view.suffixes]
  const fracturedMods = explicits.filter((a) => a.states.includes('fractured'))
  const allMutable = explicits.filter((a) => !a.states.includes('fractured'))
  const { openP, openS, totalOpen } = explicitSpace(view)
  const keptList = explicits.filter((a) => keptAffixes.has(a.key))
  const rowEffects = new Map<string, AffixLensEffect>()

  if (orbId === 'chaos' || orbId === 'annul') {
    const isChaos = orbId === 'chaos'
    const verb = isChaos ? '重洗' : '剥离'
    if (isChaos && view.rarity !== 'rare') {
      return blockedLens(
        orbId,
        supportsOmen,
        effectiveOmen,
        'PoE2 混沌石仅能用于稀有（金色）装备。',
        '当前非稀有装备：混沌石不可用。',
      )
    }

    const omenLabel =
      effectiveOmen === 'prefix'
        ? '（预兆：仅移除前缀）'
        : effectiveOmen === 'suffix'
          ? '（预兆：仅移除后缀）'
          : ''
    const targetPool =
      effectiveOmen === 'prefix'
        ? allMutable.filter((a) => a.kind === 'prefix')
        : effectiveOmen === 'suffix'
          ? allMutable.filter((a) => a.kind === 'suffix')
          : allMutable
    const shielded = allMutable.filter((a) => !targetPool.includes(a))

    if (targetPool.length === 0) {
      const reason =
        effectiveOmen === 'none'
          ? `当前没有可被${verb}的未破裂显式词缀。`
          : `当前${effectiveOmen === 'prefix' ? '前缀' : '后缀'}没有可移除的未破裂词缀，该预兆无法生效。`
      return blockedLens(
        orbId,
        supportsOmen,
        effectiveOmen,
        reason,
        '所选范围内无可移除词缀，请切换预兆或先调整词缀。',
      )
    }

    for (const a of fracturedMods) rowEffects.set(a.key, { tone: 'immune', tag: '破裂免疫' })
    for (const a of shielded) rowEffects.set(a.key, { tone: 'immune', tag: '预兆避开' })
    for (const a of targetPool) {
      rowEffects.set(a.key, { tone: 'risk', tag: `${verb}风险 1/${targetPool.length}` })
    }

    const pct = Math.round((1 / targetPool.length) * 100)
    const ruleText = `命中池共 ${targetPool.length} 条未破裂词缀（单条均匀占比 1/${targetPool.length} ≈ ${pct}%）${
      fracturedMods.length ? `；${fracturedMods.length} 条破裂词缀绝对免疫` : ''
    }${shielded.length ? `；${shielded.length} 条受预兆保护避开` : ''}。新增词缀权重请在 CoE 查看。`

    const keptAtRisk = keptList.filter((a) => targetPool.includes(a))
    const keptProtected = keptList.filter((a) => !targetPool.includes(a))
    let alertKind: CurrencyLensResult['alertKind'] = 'none'
    let alertText = ''
    let recommendedOmen: RecommendedOmen | null = null
    if (keptAtRisk.length > 0) {
      const names = keptAtRisk
        .map((a) => `「${a.stats[0]?.chinese ?? a.stats[0]?.raw ?? '词缀'}」`)
        .join('、')
      // 先按同一规则引擎实算候选定向预兆：仅当对侧确有可移除的未破裂词缀且切换后想保词缀零风险时才推荐（B3）
      const candidateSide: 'prefix' | 'suffix' | null =
        effectiveOmen !== 'none'
          ? null
          : keptAtRisk.every((a) => a.kind === 'prefix')
            ? 'suffix'
            : keptAtRisk.every((a) => a.kind === 'suffix')
              ? 'prefix'
              : null
      if (candidateSide !== null) {
        const candidatePool = allMutable.filter((a) => a.kind === candidateSide)
        const candidateKeptAtRisk = keptList.filter((a) => candidatePool.includes(a))
        if (candidatePool.length > 0 && candidateKeptAtRisk.length === 0) {
          recommendedOmen =
            candidateSide === 'suffix'
              ? {
                  id: 'suffix',
                  zhName: isChaos ? '右旋消抹预兆' : '右旋剥离预兆',
                  enName: isChaos ? 'Omen of Dextral Erasure' : 'Omen of Dextral Annulment',
                  actionLabel: '仅移除后缀',
                }
              : {
                  id: 'prefix',
                  zhName: isChaos ? '左旋消抹预兆' : '左旋剥离预兆',
                  enName: isChaos ? 'Omen of Sinistral Erasure' : 'Omen of Sinistral Annulment',
                  actionLabel: '仅移除前缀',
                }
        }
      }
      const tip =
        recommendedOmen !== null ? ` 可切换「${recommendedOmen.actionLabel}」预兆规避。` : ''
      alertKind = 'warn'
      alertText = `想保词缀预警：你锁定的 ${names} 在命中池内，有 ${keptAtRisk.length}/${targetPool.length}（${Math.round(
        (keptAtRisk.length / targetPool.length) * 100,
      )}%）可能被${verb}。${tip}`
    } else if (keptProtected.length > 0) {
      alertKind = 'safe'
      alertText = `安全保底：你锁定的 ${keptProtected.length} 条想保词缀已由${
        effectiveOmen !== 'none' ? '预兆或破裂' : '破裂锁定'
      }避开，本次不会伤及想保词缀。`
    }

    return {
      orbId,
      operable: true,
      headline: `${isChaos ? '混沌石' : '剥离石'}${omenLabel}`,
      ruleText,
      alertKind,
      alertText,
      recommendedOmen,
      supportsOmen,
      effectiveOmen,
      highlightOpenP: false,
      highlightOpenS: false,
      rowEffects,
    }
  }

  if (orbId === 'exalt') {
    if (view.rarity !== 'rare') {
      return blockedLens(
        orbId,
        supportsOmen,
        effectiveOmen,
        'PoE2 崇高石仅能用于拥有空词缀槽的稀有（金色）装备。',
        '当前非稀有装备：崇高石不可用。',
      )
    }
    if (view.invalidCapacityReason !== null) {
      return blockedLens(
        orbId,
        false,
        'none',
        view.invalidCapacityReason,
        '符文或词缀容量规则待核对，已暂停崇高石空位测算。',
      )
    }
    const shownMaxP = Math.max(view.prefixes.length, view.maxPrefixes)
    const shownMaxS = Math.max(view.suffixes.length, view.maxSuffixes)
    if (effectiveOmen === 'prefix' && openP === 0) {
      return blockedLens(
        orbId,
        supportsOmen,
        effectiveOmen,
        `前缀已满（${view.prefixes.length}/${shownMaxP}），无法使用前缀崇高预兆。`,
        '前缀槽已满，需先空出前缀槽位或关闭前缀预兆。',
      )
    }
    if (effectiveOmen === 'suffix' && openS === 0) {
      return blockedLens(
        orbId,
        supportsOmen,
        effectiveOmen,
        `后缀已满（${view.suffixes.length}/${shownMaxS}），无法使用后缀崇高预兆。`,
        '后缀槽已满，需先空出后缀槽位或关闭后缀预兆。',
      )
    }
    if (totalOpen === 0) {
      return blockedLens(
        orbId,
        supportsOmen,
        effectiveOmen,
        `前后缀已满（前缀 ${view.prefixes.length}/${shownMaxP}、后缀 ${view.suffixes.length}/${shownMaxS}），当前无空位可用崇高石。`,
        '词缀槽已满，需先用剥离石或混沌石腾位。',
      )
    }

    const omenLabel =
      effectiveOmen === 'prefix'
        ? '（预兆：仅新增前缀）'
        : effectiveOmen === 'suffix'
          ? '（预兆：仅新增后缀）'
          : ''
    const highlightOpenP = (effectiveOmen === 'none' || effectiveOmen === 'prefix') && openP > 0
    const highlightOpenS = (effectiveOmen === 'none' || effectiveOmen === 'suffix') && openS > 0
    const targetText =
      effectiveOmen === 'prefix'
        ? `${openP} 个前缀空位`
        : effectiveOmen === 'suffix'
          ? `${openS} 个后缀空位`
          : `${openP > 0 ? `${openP} 前缀` : ''}${openP > 0 && openS > 0 ? ' + ' : ''}${
              openS > 0 ? `${openS} 后缀` : ''
            }空位`
    for (const a of explicits) rowEffects.set(a.key, { tone: 'immune', tag: '保留不动' })

    return {
      orbId,
      operable: true,
      headline: `崇高石 · 追加 1 条新词缀${omenLabel}`,
      ruleText: `将随机填入 ${targetText}，完全不改动任何已有词缀；具体词缀池出率请带进 CoE 测算。`,
      alertKind: 'safe',
      alertText: '已有词缀全部保留，左侧装备卡已点亮目标空槽。',
      recommendedOmen: null,
      supportsOmen,
      effectiveOmen,
      highlightOpenP,
      highlightOpenS,
      rowEffects,
    }
  }

  if (orbId === 'divine') {
    const implicitCandidates = view.implicits.filter((a) => !a.states.includes('fractured'))
    const explicitCandidates =
      view.rarity === 'unique'
        ? [...explicits, ...view.others].filter((a) => !a.states.includes('fractured'))
        : allMutable
    const rerollableImplicits = implicitCandidates.filter(affixHasVariableRoll)
    const rerollableExplicits = explicitCandidates.filter(affixHasVariableRoll)
    const rerollable = [...rerollableImplicits, ...rerollableExplicits]
    const divinePool = [...implicitCandidates, ...explicitCandidates]
    const fixedMods = divinePool.filter(affixHasFixedRollOnly)
    const hasMissingRange = divinePool.some((a) =>
      a.stats.some((s) => s.rolls.some((r) => r.range === null)),
    )

    if (rerollable.length === 0) {
      if (divinePool.length === 0) {
        return blockedLens(
          orbId,
          false,
          'none',
          fracturedMods.length > 0
            ? '当前所有显式词缀均已破裂锁定且无浮动固有属性，神圣石不会改动任何数值。'
            : '当前装备没有可被神圣石重掷的词缀。',
          '没有可重掷的未破裂词缀。',
        )
      }
      if (hasMissingRange) {
        return blockedLens(
          orbId,
          false,
          'none',
          '部分未破裂词缀缺少 (最小-最大) 数值区间信息，无法判断神圣石是否可重掷；请在游戏中开启高级词缀说明后按 Ctrl+Alt+C 复制。',
          '缺少数值区间信息，无法核对神圣石浮动范围。',
        )
      }
      return blockedLens(
        orbId,
        false,
        'none',
        '当前没有存在浮动区间的可重掷词缀（固定数值词缀与破裂词缀不会被神圣石改动）。',
        '未检测到可重掷的浮动数值区间。',
      )
    }

    for (const a of fracturedMods) rowEffects.set(a.key, { tone: 'immune', tag: '破裂锁值' })
    for (const a of fixedMods) rowEffects.set(a.key, { tone: 'immune', tag: '固定值不动' })
    for (const a of rerollableImplicits) {
      rowEffects.set(a.key, { tone: 'reroll', tag: '重掷固有数值' })
    }
    for (const a of rerollableExplicits) {
      rowEffects.set(a.key, { tone: 'reroll', tag: '重掷数值' })
    }

    const parts: string[] = []
    if (rerollableImplicits.length > 0) parts.push(`${rerollableImplicits.length} 条固有浮动词缀`)
    if (rerollableExplicits.length > 0) parts.push(`${rerollableExplicits.length} 条显式浮动词缀`)

    return {
      orbId,
      operable: true,
      headline: ORB_HEADLINES.divine,
      ruleText: `保持词缀种类与等阶（T 级）不变，重掷 ${parts.join('与 ')} 的区间数值${
        fracturedMods.length ? '；破裂词缀数值永久固定' : ''
      }${fixedMods.length ? `；${fixedMods.length} 条固定数值词缀不受影响` : ''}。`,
      alertKind: 'safe',
      alertText: '可对照左侧每条词缀的数值进度条，再决定是否值得追高 Roll。',
      recommendedOmen: null,
      supportsOmen: false,
      effectiveOmen: 'none',
      highlightOpenP: false,
      highlightOpenS: false,
      rowEffects,
    }
  }

  // fracture（遵循 packages/item-core/src/fracture.ts:41-44 与 docs/crafting-rules.md:1071）
  if (view.flags.fractured || fracturedMods.length > 0) {
    return blockedLens(
      orbId,
      false,
      'none',
      '此装备已含破裂词缀，游戏规则上不可再次使用破裂石。',
      '装备已破裂：不可重复使用破裂石。',
    )
  }
  if (view.rarity !== 'rare' || explicits.length < 4) {
    const need = Math.max(0, 4 - explicits.length)
    return blockedLens(
      orbId,
      false,
      'none',
      `PoE2 破裂石要求稀有装备至少有 4 条显式词缀（当前 ${explicits.length} 条${
        view.rarity === 'rare' && need > 0 ? `，还差 ${need} 条` : ''
      }）。`,
      `未达到破裂门槛（${explicits.length}/4）：需先补满至少 4 条显式词缀后再锁定。`,
    )
  }

  const desecratedMods = explicits.filter((a) => a.states.includes('desecrated'))
  const fractureCandidates = explicits.filter((a) => !a.states.includes('desecrated'))
  if (fractureCandidates.length === 0) {
    return blockedLens(
      orbId,
      false,
      'none',
      '当前显式词缀均为亵渎词缀，按规则亵渎词缀计入门槛但不可成为破裂锁定目标。',
      '没有可被破裂锁定的非亵渎词缀。',
    )
  }

  const pct = Math.round((1 / fractureCandidates.length) * 100)
  for (const a of desecratedMods) {
    rowEffects.set(a.key, { tone: 'immune', tag: '亵渎不可锁定' })
  }
  for (const a of fractureCandidates) {
    rowEffects.set(a.key, { tone: 'risk', tag: `锁定候选 1/${fractureCandidates.length}` })
  }

  const keptInCandidates = keptList.filter((a) => fractureCandidates.includes(a))
  const keptDesecrated = keptList.filter((a) => a.states.includes('desecrated'))
  let alertKind: CurrencyLensResult['alertKind'] = 'none'
  let alertText = ''
  if (keptInCandidates.length > 0) {
    alertKind = 'safe'
    alertText = `你锁定的 ${keptInCandidates.length} 条非亵渎想保词缀命中破裂的均匀占比为 ${
      keptInCandidates.length
    }/${fractureCandidates.length}（${Math.round(
      (keptInCandidates.length / fractureCandidates.length) * 100,
    )}%）。${keptDesecrated.length > 0 ? ' 另已标记的亵渎词缀不会成为破裂锁定结果。' : ''}`
  } else if (keptDesecrated.length > 0) {
    alertKind = 'warn'
    alertText = '你标记的想保词缀为亵渎词缀：按规则亵渎词缀不可被破裂石锁定。'
  }

  return {
    orbId,
    operable: true,
    headline: ORB_HEADLINES.fracture,
    ruleText:
      desecratedMods.length > 0
        ? `满足 4 词缀门槛（${desecratedMods.length} 条亵渎词缀计入门槛但不参与候选），剩余 ${fractureCandidates.length} 条非亵渎词缀中随机锁定 1 条（单条均匀占比 1/${fractureCandidates.length} ≈ ${pct}%）。`
        : `满足 4 词缀门槛，随机永久锁定 1 条显式词缀（单条均匀占比 1/${fractureCandidates.length} ≈ ${pct}%）。`,
    alertKind,
    alertText,
    recommendedOmen: null,
    supportsOmen: false,
    effectiveOmen: 'none',
    highlightOpenP: false,
    highlightOpenS: false,
    rowEffects,
  }
}

/** 快速检查某个通货在当前装备上是否满足前置门槛（用于 5 个通货槽的角标提示）。 */
export function orbEligibilityHint(orbId: OrbId, view: AltarItemView): string | null {
  if (view.flags.corrupted || view.flags.twiceCorrupted) return '已腐化'
  if (view.flags.mirrored) return '已镜像'
  if (view.flags.unidentified) return '未鉴定'
  if (isCharmItemClass(view.item.itemClass) || view.classEn === 'Charms') return '不可用'
  if (view.rarity === 'normal') return '需升稀有'
  if (view.rarity === 'unique' && orbId !== 'divine') return '传奇不可用'
  if (view.hasUncertainAffixStructure) return '待核对分组'
  if (view.hasUnlocatedFracture) return orbId === 'fracture' ? '已破裂' : '待定位破裂'
  if (view.rarity === 'magic' && ['chaos', 'exalt', 'fracture'].includes(orbId)) return '需稀有'
  const explicits = [...view.prefixes, ...view.suffixes]
  if (orbId === 'fracture') {
    if (view.flags.fractured) return '已破裂'
    if (explicits.length < 4) return '需≥4词缀'
    if (explicits.every((a) => a.states.includes('desecrated'))) return '无非亵渎候选'
  }
  if (orbId === 'exalt') {
    if (view.invalidCapacityReason !== null) return '容量待核对'
    if (explicitSpace(view).totalOpen === 0) return '词缀已满'
  }
  if (orbId === 'chaos' || orbId === 'annul') {
    if (explicits.every((a) => a.states.includes('fractured'))) return '无可移除词缀'
  }
  if (orbId === 'divine') {
    const pool = [
      ...view.implicits.filter((a) => !a.states.includes('fractured')),
      ...(view.rarity === 'unique'
        ? [...explicits, ...view.others].filter((a) => !a.states.includes('fractured'))
        : explicits.filter((a) => !a.states.includes('fractured'))),
    ]
    if (!pool.some(affixHasVariableRoll)) {
      if (pool.length === 0) return '无可重掷词缀'
      const hasMissingRange = pool.some((a) =>
        a.stats.some((s) => s.rolls.some((r) => r.range === null)),
      )
      return hasMissingRange ? '缺区间数据' : '无浮动数值'
    }
  }
  return null
}
