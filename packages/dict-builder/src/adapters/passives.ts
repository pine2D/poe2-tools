// 天赋：repoe 提供字符串 id ↔ 数字 hash ↔ 英文名；树 JSON 复核身份，词缀不能代替标题字段，当前只输出英文索引。
// 词典范围只到"节点标题"（name），不含数值文案。
import type { NamedDict } from '@poe2-tools/build-core'

export interface RepoePassive {
  id: string
  name: string
}

export interface RepoePassives {
  passives: Record<string, RepoePassive>
}

export interface Poe2dbNode {
  id?: string
  name?: string
}

export interface Poe2dbTree {
  nodes: Record<string, Poe2dbNode>
}

export interface PassivesAudit {
  repoeNodes: number
  joined: number
  missingInTree: number
  idMismatch: number
  emptyName: number
  untranslated?: number
  duplicateId: number
  // repoe 或树节点的 name 以 "[DNT"（Do Not Translate）开头：占位/未使用节点，跳过并计数
  dntSkipped: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseRepoePassives(raw: unknown): RepoePassives {
  if (!isRecord(raw) || !isRecord(raw.passives))
    throw new Error('repoe 形态不对：缺少 passives 对象')
  const passives: Record<string, RepoePassive> = {}
  for (const [hash, node] of Object.entries(raw.passives)) {
    if (!isRecord(node) || typeof node.id !== 'string')
      throw new Error(`repoe 形态不对：passives.${hash}.id 不是字符串`)
    if (typeof node.name !== 'string')
      throw new Error(`repoe 形态不对：passives.${hash}.name 不是字符串`)
    passives[hash] = { id: node.id, name: node.name }
  }
  return { passives }
}

export function parsePoe2dbTree(raw: unknown): Poe2dbTree {
  if (!isRecord(raw) || !isRecord(raw.nodes)) throw new Error('poe2db 树形态不对：缺少 nodes 对象')
  const nodes: Record<string, Poe2dbNode> = {}
  for (const [hash, node] of Object.entries(raw.nodes)) {
    if (!isRecord(node)) throw new Error(`poe2db 树形态不对：nodes.${hash} 不是对象`)
    const parsed: Poe2dbNode = {}
    if (typeof node.id === 'string') parsed.id = node.id
    if (typeof node.name === 'string') parsed.name = node.name
    nodes[hash] = parsed
  }
  return { nodes }
}

export function buildPassivesDict(
  repoe: RepoePassives,
  tree: Poe2dbTree,
  meta: { source: string; gameVersion: string; fetchedAt: string },
): { dict: NamedDict; audit: PassivesAudit } {
  const originals: Record<string, string> = {}
  const audit: PassivesAudit = {
    repoeNodes: 0,
    joined: 0,
    missingInTree: 0,
    idMismatch: 0,
    emptyName: 0,
    duplicateId: 0,
    dntSkipped: 0,
  }
  for (const [hash, passive] of Object.entries(repoe.passives)) {
    audit.repoeNodes += 1
    const node = tree.nodes[hash]
    if (passive.name.startsWith('[DNT') || node?.name?.startsWith('[DNT') === true) {
      audit.dntSkipped += 1
      continue
    }
    if (node === undefined) {
      audit.missingInTree += 1
      continue
    }
    if (node.id !== passive.id) {
      audit.idMismatch += 1
      continue
    }
    const name = passive.name.trim()
    if (!name || !node.name?.trim()) {
      audit.emptyName += 1
      continue
    }
    if (Object.hasOwn(originals, passive.id)) throw new Error(`重复天赋 ID ${passive.id}`)
    originals[passive.id] = passive.name
    audit.untranslated = (audit.untranslated ?? 0) + 1
  }
  return {
    dict: { _meta: { ...meta, tier: 'gray', count: 0 }, entries: {}, originals },
    audit,
  }
}
