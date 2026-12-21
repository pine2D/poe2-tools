// 天赋：repoe 提供字符串 id ↔ 数字 hash ↔ 英文名；poe2db 树 JSON 按同一 hash 给中文名。
// 词典范围只到"节点标题"（name），不含数值文案。
import type { NamedDict, NamedEntry } from '@poe2-tools/build-core'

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
  fromTrade?: number
  fromManual?: number
  fromList?: number
  fromNodes?: number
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

interface NodeTitle extends NamedEntry {
  id: string
}

// 按树中的数字编号索引，匹配时仍须核对字符串 ID 和英文全名。
export function parsePassiveNodes(raw: unknown, gameVersion: string): Map<string, NodeTitle> {
  const nodes = new Map<string, NodeTitle>()
  if (
    !isRecord(raw) ||
    !isRecord(raw._meta) ||
    raw._meta.locale !== 'zh-CN' ||
    raw._meta.tier !== 'gray' ||
    !Array.isArray(raw.entries) ||
    raw.entries.length !== raw._meta.count
  )
    throw Error('国服天赋节点补名表异常')
  if (raw._meta.gameVersion !== gameVersion) return nodes
  const ids = new Set<string>()
  for (const row of raw.entries) {
    if (!Array.isArray(row) || row.length !== 5) throw Error('天赋节点补名字段不完整')
    const [hash, id, en, text, page] = row
    if (
      !Number.isSafeInteger(hash) ||
      hash < 0 ||
      ![id, en, text, page].every((v) => typeof v === 'string' && v.trim()) ||
      !/[一-龥]/.test(text) ||
      /占位|\bDNT\b|Placeholder/i.test(text) ||
      nodes.has(String(hash)) ||
      ids.has(id)
    )
      throw Error(`天赋节点补名无效或重复：${hash}`)
    ids.add(id)
    nodes.set(String(hash), { id, en, text })
  }
  return nodes
}

export function buildPassivesDict(
  repoe: RepoePassives,
  tree: Poe2dbTree,
  meta: { source: string; gameVersion: string; fetchedAt: string },
  allocations?: readonly { id: string; en: string; text: string }[],
  titles: {
    nodes?: ReadonlyMap<string, NodeTitle> | undefined
    manual?: ReadonlyMap<string, string> | undefined
    listed?: ReadonlyMap<string, string> | undefined
  } = {},
): { dict: NamedDict; audit: PassivesAudit } {
  const entries: Record<string, NamedEntry> = {}
  const byHash = new Map(allocations?.map((e) => [e.id, e]))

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
    let text = node.name ?? ''
    if (allocations && !/[一-龥]/.test(text)) {
      const match =
        byHash.get(`explicit.stat_2954116742|${hash}`) ??
        byHash.get(`enchant.stat_2954116742|${hash}`)
      // 列表和交易站会去掉节点名末尾的空格。只在查找时修剪，保留原始英文身份。
      const name = passive.name.trim()
      const sameName = name !== '' && text.trim() === name
      const exact = sameName ? titles.nodes?.get(hash) : undefined
      const fallback = sameName ? titles.manual?.get(name) : undefined
      const title = sameName ? titles.listed?.get(name) : undefined
      if (
        match &&
        match.en.trim() === `Allocates ${name}` &&
        sameName &&
        /^配置\s+[一-龥]/.test(match.text)
      ) {
        text = match.text.replace(/^配置\s+/, '')
        audit.fromTrade = (audit.fromTrade ?? 0) + 1
      } else if (exact && exact.id === passive.id && exact.en === name) {
        text = exact.text
        audit.fromNodes = (audit.fromNodes ?? 0) + 1
      } else if (fallback) {
        text = fallback
        audit.fromManual = (audit.fromManual ?? 0) + 1
      } else if (title && /[一-龥]/.test(title)) {
        text = title
        audit.fromList = (audit.fromList ?? 0) + 1
      } else if (text && passive.name) {
        audit.untranslated = (audit.untranslated ?? 0) + 1
        continue
      }
    }
    if (passive.name === '' || text === '') {
      audit.emptyName += 1
      continue
    }
    if (entries[passive.id] !== undefined) audit.duplicateId += 1
    entries[passive.id] = { en: passive.name, text }
    audit.joined += 1
  }
  return {
    dict: { _meta: { ...meta, tier: 'gray', count: Object.keys(entries).length }, entries },
    audit,
  }
}
