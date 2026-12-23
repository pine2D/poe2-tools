// 仅此显式命令采集天赋。默认写缓存中的核对报告，按摘要确认后才替换正式输入。
import { createHash } from 'node:crypto'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { parseVersions } from './adapters/manualTables'
import {
  officialNodes,
  parseWeGame,
  projectGrants,
  projectTitles,
  resourceFile,
  webNodes,
} from './adapters/passiveSources'
import {
  buildPassivesDict,
  displayTitle,
  identityDigest,
  type PassiveManifest,
  readPassives,
  referenceUrl,
  type Snapshot,
  type Source,
  snapshotDigest,
  WEB_TREE,
  WEGAME,
  WEGAME_INDEX,
} from './adapters/passives'
import { type FetchOptions, fetchCached } from './cache'
import {
  CACHE_DIR,
  grayEnabled,
  LOCALES,
  OVERRIDES_DIR,
  POE2DB_MIN_INTERVAL_MS,
  SOURCES_DIR,
  USER_AGENT,
} from './config'
import { readJson, sha256, stableJson, writeJson } from './util/json'

export async function collectPassives(
  gameVersion: string,
  tag: string,
  blob: string,
  options: FetchOptions,
) {
  async function get(key: string, url: string, ext = 'json') {
    const { body, meta } = await fetchCached(key, url, { ...options, ext })
    const source: Source = { url, fetchedAt: meta.fetchedAt, sha256: meta.sha256 }
    return { body, source }
  }
  const ggg = await get(`ggg-${tag}`, referenceUrl(tag, blob, gameVersion))
  const actual = createHash('sha1')
    .update(`blob ${Buffer.byteLength(ggg.body)}\0`)
    .update(ggg.body)
    .digest('hex')
  if (actual !== blob) throw Error('GGG 文件不符合固定 blob，请核实导出版本')
  const reference = { ...ggg.source, tag, blob }
  const en = await get('en', WEB_TREE.en)
  const exported = JSON.parse(ggg.body)
  const english = webNodes(en.body)
  const ref = officialNodes(exported, english)
  const tw = await get('zh-TW', WEB_TREE['zh-TW'])
  const page = await get('wegame', WEGAME, 'html')
  const indexes = [...page.body.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)]
    .map((m) => m[1] ?? '')
    .filter((url) => WEGAME_INDEX.test(url))
  const [index] = indexes
  if (!index || indexes.length !== 1) throw Error('WeGame 入口缺失或不唯一')
  let module = await get('wegame-index', index, 'js')
  for (const part of ['passive-tree', 'index.vue_vue_type_style_index_0_lang', 'tree'] as const) {
    const file = resourceFile(module.body, part)
    module = await get(file.slice(0, -3), new URL(file, index).href, 'js')
  }
  const localized = { 'zh-CN': parseWeGame(module.body), 'zh-TW': webNodes(tw.body) }
  const make = (locale: 'zh-CN' | 'zh-TW', source: Source) =>
    projectTitles(ref, localized[locale], {
      tier: 'gray',
      gameVersion,
      locale,
      ...source,
      clientPatch: null,
    })
  const snapshots = { 'zh-CN': make('zh-CN', module.source), 'zh-TW': make('zh-TW', tw.source) }
  snapshots['zh-TW'].grants = {
    idSource: module.source,
    rows: projectGrants(ref, exported.nodes, english, localized['zh-CN'], localized['zh-TW']),
  }
  const manifest: PassiveManifest = {
    gameVersion,
    reference,
    english: en.source,
    identitySha256: identityDigest(ref),
    snapshots: {
      'zh-CN': snapshotDigest(snapshots['zh-CN'], reference, en.source),
      'zh-TW': snapshotDigest(snapshots['zh-TW'], reference, en.source),
    },
  }
  const outside = (locale: 'zh-CN' | 'zh-TW') =>
    Object.entries(localized[locale]).filter(([hash, n]) => n.id && !Object.hasOwn(ref, hash))
      .length
  return { manifest, snapshots, outside: { 'zh-CN': outside('zh-CN'), 'zh-TW': outside('zh-TW') } }
}

export function compareTitles(previous: Snapshot, snapshot: Snapshot) {
  const groups = new Map<string, Set<string | null>>()
  const changed = [],
    originals = []
  const { audit } = buildPassivesDict(snapshot)
  for (const [hash, [id, en, name]] of Object.entries(snapshot.entries)) {
    const key = en.trim().replace(/\s+/g, ' ').replace(/’/g, "'").toLowerCase()
    const names = groups.get(key) ?? new Set<string | null>()
    const text = displayTitle(name)
    groups.set(key, names.add(text))
    if (!text)
      originals.push({
        hash,
        id,
        en,
        reason: name === null ? '缺失或身份不符' : '占位或无可用标题',
      })
    if (JSON.stringify(previous.entries[hash]) !== JSON.stringify(snapshot.entries[hash]))
      changed.push({ hash, before: previous.entries[hash] ?? null, after: snapshot.entries[hash] })
  }
  const removed = Object.keys(previous.entries).filter(
    (hash) => !Object.hasOwn(snapshot.entries, hash),
  )
  const ambiguous = [...groups].filter(([, v]) => v.size > 1 && !v.has(null)).map(([en]) => en)
  const incomplete = [...groups].filter(([, v]) => v.has(null)).map(([en]) => en)
  const before = previous.grants?.rows ?? []
  const after = snapshot.grants?.rows ?? []
  function difference(rows: typeof before, other: typeof before) {
    const known = new Set(other.map((row) => JSON.stringify(row)))
    return rows.filter((row) => !known.has(JSON.stringify(row)))
  }
  const grantChanges = { added: difference(after, before), removed: difference(before, after) }
  return { audit, changed, removed, originals, ambiguous, incomplete, grantChanges }
}

export function compactSnapshot(s: Snapshot) {
  const lines = Object.entries(s.entries).map(([k, v]) => `    "${k}": ${JSON.stringify(v)}`)
  const rows = s.grants?.rows.map((row) => `      ${JSON.stringify(row)}`)
  const extra = s.grants
    ? `,\n  "grants": {\n    "idSource": ${JSON.stringify(s.grants.idSource)},\n    "rows": [\n${rows?.join(',\n')}\n    ]\n  }`
    : ''
  return (
    stableJson({ _meta: s._meta }).trimEnd().slice(0, -2) +
    `,\n  "entries": {\n${lines.join(',\n')}\n  }${extra}\n}\n`
  )
}

async function main() {
  const { values } = parseArgs({
    options: {
      offline: { type: 'boolean' },
      tag: { type: 'string' },
      blob: { type: 'string' },
      accept: { type: 'string' },
    },
  })
  if (!grayEnabled()) throw Error('灰区来源已关闭，未采集天赋')
  if (values.accept !== undefined && !values.offline)
    throw Error('确认天赋快照须用 --offline 重放已核对的响应')
  const versions = parseVersions(await readJson(join(OVERRIDES_DIR, 'versions.json')))
  const gameVersion = versions.en
  if (!gameVersion || LOCALES.some((l) => versions[l] !== gameVersion))
    throw Error('三服天赋目标版本不符')
  const cacheDir = join(CACHE_DIR, 'passives')
  if ((values.tag === undefined) !== (values.blob === undefined))
    throw Error('请同时提供 --tag 和 --blob')
  const pin =
    values.tag && values.blob
      ? { tag: values.tag, blob: values.blob }
      : ((await readJson(join(SOURCES_DIR, 'passives.json'))) as PassiveManifest).reference
  const { manifest, snapshots, outside } = await collectPassives(gameVersion, pin.tag, pin.blob, {
    cacheDir,
    today: new Date().toISOString().slice(0, 10),
    offline: values.offline ?? false,
    ua: USER_AGENT,
    minIntervalMs: POE2DB_MIN_INTERVAL_MS,
  })
  const candidate = join(cacheDir, 'candidate')
  await mkdir(candidate, { recursive: true })
  const files = ['passives.zh-CN.json', 'passives.zh-TW.json', 'passives.json']
  await writeJson(join(candidate, 'passives.json'), manifest)
  const digest = sha256(stableJson(manifest))
  for (const locale of LOCALES) {
    const file = `passives.${locale}.json`
    const previous = (await readJson(join(SOURCES_DIR, file))) as Snapshot
    const report = compareTitles(previous, snapshots[locale])
    await writeFile(join(candidate, file), compactSnapshot(snapshots[locale]))
    await readPassives(candidate, locale, gameVersion)
    await writeJson(join(candidate, `report.${locale}.json`), {
      digest,
      outside: outside[locale],
      ...report,
    })
    console.log(
      locale,
      report.audit,
      '新增或变化',
      report.changed.length,
      '移除',
      report.removed.length,
      '同名异译',
      report.ambiguous.length,
      '同名缺译',
      report.incomplete.length,
    )
  }
  if (values.accept === undefined) {
    console.log('候选和报告已写入 data/cache/passives/candidate，正式词典未变。核对摘要', digest)
    return
  }
  if (values.accept !== digest) throw Error('确认摘要与候选不符，未更新正式快照')
  // 清单最后替换。即使中途被打断，旧清单也不会接受混合的快照。
  for (const file of files) await rename(join(candidate, file), join(SOURCES_DIR, file))
  console.log('双服天赋快照已更新，请构建并检查正式词典。')
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((error: unknown) => {
    console.error(error)
    process.exitCode = 1
  })
