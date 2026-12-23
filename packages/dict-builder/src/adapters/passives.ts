// 正式构建只读已核准的完整主树快照。网络和脚本解析留在显式采集入口。

import { join } from 'node:path'
import type { Locale, NamedDict } from '@poe2-tools/build-core'
import type { SourceRecord } from '../meta'
import { readJson, sha256 } from '../util/json'

export const WEB_TREE = {
  en: 'https://pathofexile2.com/internal-api/content/game-passive-skill-tree',
  'zh-TW': 'https://pathofexile2.tw/internal-api/content/game-passive-skill-tree',
}
export const WEGAME = 'https://www.wegame.com.cn/helper/poe2/'
export const WEGAME_INDEX =
  /^https:\/\/wegame\.gtimg\.com\/g\.[\w.-]+\/helper\/poe2\/assets\/index-[\w-]+\.js$/

export type Source = Pick<SourceRecord, 'url' | 'sha256' | 'fetchedAt'>
export type TitleRows = Record<string, [id: string, en: string, raw: string | null]>
export interface Snapshot {
  _meta: Source & { tier: 'gray'; gameVersion: string; locale: Locale; clientPatch: null }
  entries: TitleRows
}
export interface PassiveManifest {
  gameVersion: string
  reference: Source & { tag: string; blob: string }
  english: Source
  identitySha256: string
  snapshots: Record<Locale, string>
}
export interface PassivesAudit {
  nodes: number
  joined: number
  untranslated: number
  exact: number
  formatted: number
}

export function referenceUrl(tag: string, blob: string, version: string) {
  if (
    !/^\d+\.\d+\.\d+$/.test(tag) ||
    (tag !== version && tag.split('.').slice(0, 2).join('.') !== version) ||
    !/^[0-9a-f]{40}$/.test(blob)
  )
    throw Error('GGG 天赋标签、目标版本或 blob 不符')
  return `https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/${tag}/data.json`
}

export function identityDigest(rows: TitleRows) {
  return sha256(JSON.stringify(Object.entries(rows).map(([hash, [id, en]]) => [hash, id, en])))
}
export function snapshotDigest(
  snapshot: Snapshot,
  reference: PassiveManifest['reference'],
  english: Source,
) {
  return sha256(JSON.stringify([reference, english, snapshot]))
}

export function displayTitle(raw: string | null) {
  if (!raw || /^(?:\[?DNT|UNUSED|placeholder)/i.test(raw.trim())) return null
  const text = raw.replace(/\[[^|\]]+\|([^\]]+)\]/g, '$1').trim()
  if (!/\p{Script=Han}/u.test(text) || /占位|佔位|\[|\]/.test(text)) return null
  return text
}

export function buildPassivesDict(snapshot: Snapshot) {
  const { url: source, gameVersion, fetchedAt } = snapshot._meta
  const entries: NamedDict['entries'] = {}
  const originals: Record<string, string> = {}
  const audit: PassivesAudit = { nodes: 0, joined: 0, untranslated: 0, exact: 0, formatted: 0 }
  for (const [hash, row] of Object.entries(snapshot.entries)) {
    if (!/^\d+$/.test(hash) || !Array.isArray(row) || row.length !== 3)
      throw Error(`天赋节点格式错误 ${hash}`)
    const [id, en, raw] = row
    if (
      typeof id !== 'string' ||
      !id.trim() ||
      typeof en !== 'string' ||
      !en.trim() ||
      (raw !== null && typeof raw !== 'string') ||
      id in entries ||
      id in originals
    )
      throw Error(`天赋节点身份重复或字段错误 ${hash}`)
    audit.nodes++
    const text = displayTitle(raw)
    if (text === null) {
      originals[id] = en
      audit.untranslated++
      continue
    }
    entries[id] = { en, text }
    audit.joined++
    if (text === raw) audit.exact++
    else audit.formatted++
  }
  if (!audit.joined) throw Error('天赋来源没有可核对的标题')
  const dict: NamedDict = {
    _meta: { source, gameVersion, fetchedAt, tier: 'gray', count: audit.joined },
    entries,
    originals,
  }
  return { dict, audit }
}

function approved(name: string, source: Source, url: string): SourceRecord {
  const { sha256, fetchedAt } = source
  if (
    source.url !== url ||
    !/^[\da-f]{64}$/.test(sha256) ||
    !Number.isFinite(Date.parse(fetchedAt))
  )
    throw Error(`天赋来源信息无效 ${name}`)
  return { name, url, sha256, fetchedAt, fromCache: true }
}

export async function readPassives(dir: string, locale: Locale, gameVersion: string) {
  const manifest = (await readJson(join(dir, 'passives.json'))) as PassiveManifest
  const snapshot = (await readJson(join(dir, `passives.${locale}.json`))) as Snapshot
  const { reference, english } = manifest
  const meta = snapshot._meta
  if (
    manifest.gameVersion !== gameVersion ||
    meta.locale !== locale ||
    meta.tier !== 'gray' ||
    meta.gameVersion !== gameVersion ||
    meta.clientPatch !== null
  )
    throw Error(`${locale} 天赋来源或版本不符`)
  if (
    snapshotDigest(snapshot, reference, english) !== manifest.snapshots[locale] ||
    identityDigest(snapshot.entries) !== manifest.identitySha256
  )
    throw Error(`${locale} 天赋标题或主树身份与核准清单不符`)
  if (
    locale === 'zh-CN' &&
    !/^https:\/\/wegame\.gtimg\.com\/g\.[\w.-]+\/helper\/poe2\/assets\/tree-[\w-]+\.js$/.test(
      meta.url,
    )
  )
    throw Error('国服天赋资源地址异常')
  const sources = [
    approved(
      'passive-reference',
      reference,
      referenceUrl(reference.tag, reference.blob, gameVersion),
    ),
    approved('passive-english', english, WEB_TREE.en),
    approved(`passive-titles-${locale}`, meta, locale === 'zh-CN' ? meta.url : WEB_TREE['zh-TW']),
  ]
  return { ...buildPassivesDict(snapshot), sources }
}
