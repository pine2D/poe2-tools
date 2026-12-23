// 交易站英文清单只确定原名。装备分组、同名和基底集合都不是跨服对象标识。
import type { ItemsDict } from '@poe2-tools/build-core'

export interface Trade2ItemNames {
  bases: string[]
  uniques: string[]
}

export interface ItemsAudit {
  bases: number
  uniques: number
}

// 只收装备类分组；gem / currency / map / sanctum / wombgift 不是备注首行会写的基底
const BASE_GROUPS: ReadonlySet<string> = new Set([
  'accessory',
  'armour',
  'flask',
  'jewel',
  'weapon',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseTrade2Items(
  raw: unknown,
  onUnique?: (name: string, base: string) => void,
): Trade2ItemNames {
  if (!isRecord(raw) || !Array.isArray(raw.result))
    throw new Error('trade2 items 形态不对：缺少 result 数组')
  const bases = new Set<string>()
  const uniques = new Set<string>()
  for (const [g, group] of raw.result.entries()) {
    const where = `result[${g}]`
    if (!isRecord(group) || typeof group.id !== 'string' || !Array.isArray(group.entries))
      throw new Error(`trade2 items 形态不对：${where} 缺少 id 或 entries`)
    for (const [e, entry] of group.entries.entries()) {
      if (!isRecord(entry) || typeof entry.type !== 'string')
        throw new Error(`trade2 items 形态不对：${where}.entries[${e}].type 不是字符串`)
      if (BASE_GROUPS.has(group.id) && entry.type !== '') bases.add(entry.type)
      const flags = entry.flags
      if (
        isRecord(flags) &&
        flags.unique === true &&
        typeof entry.name === 'string' &&
        entry.name !== ''
      ) {
        uniques.add(entry.name)
        onUnique?.(entry.name, entry.type)
      }
    }
  }
  return { bases: [...bases].sort(), uniques: [...uniques].sort() }
}

export function buildItemsDict(
  names: Trade2ItemNames,
  meta: { source: string; gameVersion: string; fetchedAt: string },
): { dict: ItemsDict; audit: ItemsAudit } {
  const { bases, uniques } = names
  if (!bases.length || !uniques.length) throw Error('缺少装备基底或传奇英文名称')
  return {
    dict: {
      _meta: { ...meta, tier: 'primary', count: 0 },
      bases: {},
      uniques: {},
      originals: names,
    },
    audit: { bases: bases.length, uniques: uniques.length },
  }
}
