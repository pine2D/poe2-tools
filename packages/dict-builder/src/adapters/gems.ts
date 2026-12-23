// RePoE 仅提供英文身份。相同英文标题可以属于多个物品 ID，不能拿它当作译名的连接键。
import { gemKey, type NamedDict } from '@poe2-tools/build-core'

export interface RepoeGem {
  gameId: string
  name: string
}

export interface GemsAudit {
  repoeGems: number
  noBaseItem: number
  skippedPlaceholder: number
  originals: number
}

export interface GemsBuildInput {
  gems: readonly RepoeGem[]
  noBaseItem: number
  meta: { source: string; gameVersion: string; fetchedAt: string }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseRepoeSkillGems(raw: unknown): { gems: RepoeGem[]; noBaseItem: number } {
  if (!isRecord(raw)) throw new Error('repoe skill_gems 形态不对：顶层不是对象')
  const gems: RepoeGem[] = []
  let noBaseItem = 0
  for (const [gameId, value] of Object.entries(raw)) {
    if (!isRecord(value)) throw new Error(`repoe skill_gems 形态不对：${gameId} 不是对象`)
    const base = value.base_item
    if (base === null || base === undefined) {
      noBaseItem += 1
      continue
    }
    if (!isRecord(base) || base.id !== gameId || typeof base.display_name !== 'string')
      throw new Error(`repoe skill_gems 形态不对：${gameId}.base_item.id 或 display_name 不符`)
    gems.push({ gameId, name: base.display_name })
  }
  return { gems, noBaseItem }
}

export function buildGemsDict(input: GemsBuildInput): {
  dict: NamedDict
  audit: GemsAudit
  byId: Map<string, string>
} {
  // 构建期用完整 ID 再核对主树的授予物。两种索引共用占位过滤，不向通用表写入译名。
  const byId = new Map<string, string>()
  const originals: Record<string, string> = {}
  let skippedPlaceholder = 0
  for (const gem of input.gems) {
    if (
      !gem.name ||
      gem.name === 'Coming Soon' ||
      gem.name.startsWith('[DNT') ||
      gem.name.includes('{')
    ) {
      skippedPlaceholder += 1
      continue
    }
    const key = gemKey(gem.gameId)
    if (!key || Object.hasOwn(originals, key)) throw Error(`重复宝石 ID ${key}`)
    originals[key] = gem.name
    byId.set(gem.gameId, gem.name)
  }
  const count = Object.keys(originals).length
  if (!count) throw Error('缺少宝石英文身份')
  return {
    byId,
    dict: { _meta: { ...input.meta, tier: 'primary', count: 0 }, entries: {}, originals },
    audit: {
      repoeGems: input.gems.length,
      noBaseItem: input.noBaseItem,
      skippedPlaceholder,
      originals: count,
    },
  }
}
