// 首页零摩擦粘贴与严格分流（DESIGN §6.1）：
// 使用 @poe2-tools/build-core 真实 parseBuildFile 校验 .build，并按 docs/build-format.md 核对字段类型，
// 区分合法构筑、仅含 name 的疑似普通配置 JSON、结构损坏的构筑、普通 JSON 与残缺 JSON；
// 绝不用 "inventory_slots" 子串脆弱判断；绝不劫持处于焦点中的输入框/文本域粘贴。
import { type BuildFile, parseBuildFile } from '@poe2-tools/build-core'
import { type ItemDocument, parseItem } from '@poe2-tools/item-core/text'

export const HANDOFF_BUILD_KEY = 'poe2-tools.handoff-build'

export interface BuildHandoffPayload {
  name: string
  text: string
  at: number
}

export type BuildConfidence = 'confirmed' | 'minimal' | 'ambiguous'

export type PastedClassification =
  | { kind: 'empty' }
  | {
      kind: 'build'
      build: BuildFile
      rawText: string
      name: string
      slotCount: number
      skillCount: number
      passiveCount: number
      confidence: BuildConfidence
      unknownKeys: readonly string[]
    }
  | { kind: 'ordinary-json'; error: string }
  | { kind: 'invalid-build'; error: string }
  | { kind: 'invalid-json'; error: string }
  | { kind: 'item'; item: ItemDocument; rawText: string }
  | { kind: 'invalid-item'; error: string }

/** 仅属于 PoE2 .build 的强领域字段（避免 package.json 常见的 description/author 绕过确认）。 */
const STRONG_BUILD_DOMAIN_KEYS = new Set(['ascendancy', 'passives', 'skills', 'inventory_slots'])
const GENERIC_BUILD_META_KEYS = new Set(['author', 'link', 'description'])

const OPTIONAL_STRING_FIELDS = ['author', 'link', 'description', 'ascendancy'] as const

/** 判断事件目标是否处于可编辑控件内：全局 Ctrl+V 监听遇到可编辑控件必须立即让行。 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLSelectElement) return true
  if ((target as HTMLElement).isContentEditable) return true
  return target.closest('[contenteditable=""], [contenteditable="true"]') !== null
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isNonNegInt(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isValidLevelInterval(value: unknown): boolean {
  if (value === undefined) return true
  if (isNonNegInt(value)) return true
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    isNonNegInt(value[0]) &&
    isNonNegInt(value[1]) &&
    (value[0] as number) <= (value[1] as number)
  )
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string'
}

/** 按 docs/build-format.md 校验所有已知字段类型，返回首个具体错误原因（合法返回 null）。 */
function validateKnownBuildFields(raw: Record<string, unknown>): string | null {
  for (const field of OPTIONAL_STRING_FIELDS) {
    if (raw[field] !== undefined && typeof raw[field] !== 'string') {
      return `字段 ${field} 类型错误（须为字符串）。`
    }
  }

  if (raw.inventory_slots !== undefined) {
    if (!Array.isArray(raw.inventory_slots)) {
      return '字段 inventory_slots 类型错误（须为装备槽位数组）。'
    }
    for (let i = 0; i < raw.inventory_slots.length; i += 1) {
      const slot = raw.inventory_slots[i]
      if (!isPlainObject(slot)) {
        return `inventory_slots[${i}] 类型错误（须为槽位对象）。`
      }
      if (typeof slot.inventory_id !== 'string' || slot.inventory_id.trim() === '') {
        return `inventory_slots[${i}] 缺少有效的 inventory_id 字符串。`
      }
      if (slot.slot_x !== undefined && !isNonNegInt(slot.slot_x)) {
        return `inventory_slots[${i}].slot_x 须为非负整数。`
      }
      if (slot.slot_y !== undefined && !isNonNegInt(slot.slot_y)) {
        return `inventory_slots[${i}].slot_y 须为非负整数。`
      }
      if (!isOptionalString(slot.unique_name) || !isOptionalString(slot.additional_text)) {
        return `inventory_slots[${i}] 的名称或备注字段须为字符串。`
      }
      if (!isValidLevelInterval(slot.level_interval)) {
        return `inventory_slots[${i}].level_interval 格式无效。`
      }
    }
  }

  if (raw.skills !== undefined) {
    if (!Array.isArray(raw.skills)) {
      return '字段 skills 类型错误（须为技能数组）。'
    }
    for (let i = 0; i < raw.skills.length; i += 1) {
      const skill = raw.skills[i]
      if (typeof skill === 'string') {
        if (skill.trim() === '') return `skills[${i}] 不能为空字符串。`
        continue
      }
      if (!isPlainObject(skill)) {
        return `skills[${i}] 类型错误（须为宝石 ID 字符串或技能对象）。`
      }
      if (typeof skill.id !== 'string' || skill.id.trim() === '') {
        return `skills[${i}] 缺少有效的 id 字符串。`
      }
      if (!isOptionalString(skill.additional_text)) {
        return `skills[${i}].additional_text 须为字符串。`
      }
      if (!isValidLevelInterval(skill.level_interval)) {
        return `skills[${i}].level_interval 格式无效。`
      }
      if (skill.support_skills !== undefined) {
        if (!Array.isArray(skill.support_skills)) {
          return `skills[${i}].support_skills 须为数组。`
        }
        for (let j = 0; j < skill.support_skills.length; j += 1) {
          const sup = skill.support_skills[j]
          if (typeof sup === 'string') {
            if (sup.trim() === '') return `skills[${i}].support_skills[${j}] 不能为空字符串。`
            continue
          }
          if (
            !isPlainObject(sup) ||
            typeof sup.id !== 'string' ||
            sup.id.trim() === '' ||
            !isOptionalString(sup.additional_text) ||
            !isValidLevelInterval(sup.level_interval)
          ) {
            return `skills[${i}].support_skills[${j}] 结构无效。`
          }
        }
      }
    }
  }

  if (raw.passives !== undefined) {
    if (!Array.isArray(raw.passives)) {
      return '字段 passives 类型错误（须为天赋数组）。'
    }
    for (let i = 0; i < raw.passives.length; i += 1) {
      const passive = raw.passives[i]
      if (typeof passive === 'string') {
        if (passive.trim() === '') return `passives[${i}] 不能为空字符串。`
        continue
      }
      if (!isPlainObject(passive)) {
        return `passives[${i}] 类型错误（须为节点 ID 字符串或天赋对象）。`
      }
      if (typeof passive.id !== 'string' || passive.id.trim() === '') {
        return `passives[${i}] 缺少有效的 id 字符串。`
      }
      if (!isOptionalString(passive.additional_text)) {
        return `passives[${i}].additional_text 须为字符串。`
      }
      if (
        passive.weapon_set !== undefined &&
        (!isNonNegInt(passive.weapon_set) || (passive.weapon_set as number) > 2)
      ) {
        return `passives[${i}].weapon_set 须为 0–2 的整数。`
      }
      if (!isValidLevelInterval(passive.level_interval)) {
        return `passives[${i}].level_interval 格式无效。`
      }
    }
  }

  return null
}

/** 规范化全角冒号头部与 BOM，与游戏内 Ctrl+Alt+C 文本解析对齐。 */
export function normalizeItemInput(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .replace(/^(物品类别|物品種類|稀有度)\s*：/gm, '$1:')
}

/** 区分官方 .build 构筑、仅含 name 的疑似配置 JSON、结构损坏的构筑、普通 JSON 与装备文本。 */
export function classifyPastedText(raw: string): PastedClassification {
  const cleaned = raw.replace(/^\uFEFF/, '').trim()
  if (!cleaned) return { kind: 'empty' }

  if (cleaned.startsWith('{') || cleaned.startsWith('[')) {
    let rawValue: unknown
    try {
      rawValue = JSON.parse(cleaned)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'JSON 语法错误'
      return {
        kind: 'invalid-json',
        error: `粘贴的 JSON 内容不完整或语法错误：${msg}`,
      }
    }
    if (!isPlainObject(rawValue)) {
      return {
        kind: 'ordinary-json',
        error: '检测到普通 JSON 数据（根节点不是对象），并非 PoE2 .build 构筑文件。',
      }
    }

    const parsed = parseBuildFile(cleaned)
    if (!parsed.ok) {
      return {
        kind: 'invalid-json',
        error: `粘贴的 JSON 无法按 .build 解析：${parsed.error}`,
      }
    }

    if (typeof rawValue.name !== 'string' || rawValue.name.trim() === '') {
      return {
        kind: 'ordinary-json',
        error: '检测到普通 JSON 对象（缺少构筑必填的 name 字符串标题），并非 PoE2 .build 文件。',
      }
    }

    const fieldError = validateKnownBuildFields(rawValue)
    if (fieldError !== null) {
      return {
        kind: 'invalid-build',
        error: `检测到字段结构损坏的 JSON，未按有效 .build 放行：${fieldError}`,
      }
    }

    const keys = Object.keys(rawValue)
    const hasStrongDomainKey = keys.some((key) => STRONG_BUILD_DOMAIN_KEYS.has(key))
    const unknownKeys = keys.filter(
      (key) =>
        key !== 'name' && !STRONG_BUILD_DOMAIN_KEYS.has(key) && !GENERIC_BUILD_META_KEYS.has(key),
    )
    const confidence: BuildConfidence = hasStrongDomainKey
      ? 'confirmed'
      : unknownKeys.length === 0
        ? 'minimal'
        : 'ambiguous'

    return {
      kind: 'build',
      build: parsed.build,
      rawText: cleaned,
      name: rawValue.name.trim(),
      slotCount: parsed.build.inventory_slots?.length ?? 0,
      skillCount: parsed.build.skills?.length ?? 0,
      passiveCount: parsed.build.passives?.length ?? 0,
      confidence,
      unknownKeys,
    }
  }

  const normalized = normalizeItemInput(cleaned)
  const itemResult = parseItem(normalized)
  if (itemResult.ok) {
    return { kind: 'item', item: itemResult.item, rawText: normalized }
  }
  return {
    kind: 'invalid-item',
    error: `${itemResult.error}（请在游戏内对装备按 Ctrl+Alt+C 复制完整文本，或直接粘贴官方 .build 文件内容）`,
  }
}

/** 写入 sessionStorage 并读回确认；失败时尽力清除旧残留并返回 false，绝不静默放行跳转。 */
export function saveBuildHandoff(rawText: string, name: string): boolean {
  const payload: BuildHandoffPayload = { name, text: rawText, at: Date.now() }
  const serialized = JSON.stringify(payload)
  try {
    window.sessionStorage.setItem(HANDOFF_BUILD_KEY, serialized)
    if (window.sessionStorage.getItem(HANDOFF_BUILD_KEY) !== serialized) {
      try {
        window.sessionStorage.removeItem(HANDOFF_BUILD_KEY)
      } catch {
        // 忽略清理异常
      }
      return false
    }
    return true
  } catch {
    try {
      window.sessionStorage.removeItem(HANDOFF_BUILD_KEY)
    } catch {
      // 忽略清理异常
    }
    return false
  }
}

export function consumeBuildHandoff(): BuildHandoffPayload | null {
  try {
    const raw = window.sessionStorage.getItem(HANDOFF_BUILD_KEY)
    if (!raw) return null
    window.sessionStorage.removeItem(HANDOFF_BUILD_KEY)
    const parsed = JSON.parse(raw) as Partial<BuildHandoffPayload>
    if (typeof parsed.text !== 'string' || parsed.text.trim() === '') return null
    return {
      name:
        typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : '已导入构筑',
      text: parsed.text,
      at: typeof parsed.at === 'number' ? parsed.at : Date.now(),
    }
  } catch {
    return null
  }
}
