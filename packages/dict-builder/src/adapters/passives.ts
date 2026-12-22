// RePoE 和树 JSON 核对节点身份，中文名称只取本服主树中对应节点的标题。
// 词典范围只到"节点标题"（name），不含数值文案。
import type { Locale, NamedDict } from '@poe2-tools/build-core'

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
  untranslated: number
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

function isTitleRow(row: unknown): row is [string, string, string] {
  return Array.isArray(row) && row.length === 3 && row.every((v) => typeof v === 'string')
}

export function parsePassiveTitles(raw: unknown, locale: Locale, gameVersion: string) {
  if (!isRecord(raw) || !isRecord(raw._meta) || !isRecord(raw.entries))
    throw Error('天赋标题缺少来源或条目')
  const meta = raw._meta
  if (meta.locale !== locale || meta.gameVersion !== gameVersion || meta.tier !== 'gray')
    throw Error(`${locale} 天赋标题的语言、版本或来源等级不符`)
  const { url, fetchedAt, sha256 } = meta
  if (
    typeof url !== 'string' ||
    !url.startsWith('https://') ||
    typeof fetchedAt !== 'string' ||
    !Number.isFinite(Date.parse(fetchedAt)) ||
    typeof sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(sha256)
  )
    throw Error(`${locale} 天赋标题缺少来源信息`)
  const nodes = new Map<string, { id: string; en: string; text: string }>()
  for (const [hash, row] of Object.entries(raw.entries)) {
    if (!/^\d+$/.test(hash) || !isTitleRow(row)) throw Error(`${locale} 天赋标题格式错误：${hash}`)
    const [id, en, name] = row
    // 仅展开游戏链接的显示文字。占位或未能完整解析的标题留给英文索引。
    const text = name.replace(/\[[^|\]]+\|([^\]]+)\]/g, '$1').trim()
    if (!/\p{Script=Han}/u.test(text) || /占位|佔位|\[|\]/.test(text) || name.startsWith('[DNT'))
      continue
    nodes.set(hash, { id, en, text })
  }
  return {
    source: { name: `passive-titles-${locale}`, url, sha256, fetchedAt, fromCache: true },
    nodes,
  }
}

export function buildPassivesDict(
  repoe: RepoePassives,
  tree: Poe2dbTree,
  meta: { source: string; gameVersion: string; fetchedAt: string },
  titles?: ReturnType<typeof parsePassiveTitles>,
): { dict: NamedDict; audit: PassivesAudit } {
  const entries: NamedDict['entries'] = {}
  const originals: Record<string, string> = {}
  const audit: PassivesAudit = {
    repoeNodes: 0,
    joined: 0,
    untranslated: 0,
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
    if (Object.hasOwn(originals, passive.id) || Object.hasOwn(entries, passive.id))
      throw new Error(`重复天赋 ID ${passive.id}`)
    const title = titles?.nodes.get(hash)
    if (title?.id === passive.id && title.en === passive.name) {
      entries[passive.id] = { en: passive.name, text: title.text }
      audit.joined++
    } else {
      originals[passive.id] = passive.name
      audit.untranslated++
    }
  }
  return {
    dict: { _meta: { ...meta, tier: 'gray', count: audit.joined }, entries, originals },
    audit,
  }
}
