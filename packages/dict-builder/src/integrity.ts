import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { DictBundle, Locale } from '@poe2-tools/build-core'
import { parseOverrideTable, toNamesTable } from './adapters/manualTables'
import { readPassives } from './adapters/passives'
import type { buildStatCatalog, StatSnapshot } from './adapters/statCatalog'
import { OVERRIDES_DIR, TRADE2_HOSTS, trade2Url } from './config'
import type { DictMetaFile } from './meta'
import { isStatPlaceholder } from './stat-signature.mjs'
import { readJson, sha256 } from './util/json'

// 保留原始文件中的键和数组顺序，忽略排版。构建命令不能更新这份独立基线。
type Baseline = Record<Locale, Record<string, string>>

interface TradeSnapshot {
  _meta: {
    locale: Locale
    tier: string
    gameVersion: string
    count: number
    sources: Omit<StatSnapshot, 'gameVersion'>[]
  }
  entries: unknown[]
}

// 这两个端点均未声明游戏版本。目标版本由外层清单记录，不给响应补写版本。
function checkTradeSnapshot(data: TradeSnapshot, locale: Locale, endpoint: 'stats' | 'static') {
  const { _meta, entries } = data
  if (
    _meta.locale !== locale ||
    _meta.tier !== 'primary' ||
    _meta.gameVersion !== 'unknown' ||
    !Array.isArray(entries) ||
    !entries.length ||
    _meta.count !== entries.length ||
    _meta.sources.length !== 2 ||
    (['en', locale] as const).some((realm, i) => {
      const row = _meta.sources[i]
      return (
        row?.locale !== realm ||
        row.url !== trade2Url(realm, endpoint) ||
        !/^[a-f0-9]{64}$/.test(row.sha256) ||
        !Number.isFinite(Date.parse(row.fetchedAt))
      )
    })
  )
    throw Error(`扩展 ${endpoint} 的语言、版本、条数或交易站来源不符`)
}

export async function checkIntegrity(
  raw: Omit<DictBundle, 'locale'>,
  meta: DictMetaFile,
  sourcesDir: string,
  l10nDir: string,
) {
  const { locale, gameVersion, counts, audit, sources } = meta
  const manifest = (await readJson(join(sourcesDir, 'integrity.json'))) as Baseline
  const baseline = manifest[locale]
  if (!baseline) throw Error('缺少本服的词典核对记录')
  const changes: string[] = []
  if (baseline.gameVersion !== gameVersion) changes.push(`gameVersion ${gameVersion}`)
  function compare(key: string, data: unknown) {
    const digest = sha256(JSON.stringify(data))
    if (baseline[key] !== digest) changes.push(`${key} ${digest}`)
  }

  for (const table of ['ascendancies', 'classes', 'inventories'] as const) {
    const name = `${table}.json`
    const input = parseOverrideTable(table, await readJson(join(OVERRIDES_DIR, name)))
    const expected = toNamesTable(input, `_overrides/${name}`, gameVersion)
    if (!isDeepStrictEqual(raw[table], expected) || counts[table] !== expected._meta.count)
      throw Error(`${table} 与英文身份表、版本或条数不符`)
  }

  const { stats, gems, items, passives } = raw
  const catalog = (await readJson(join(l10nDir, 'stats', `${locale}.json`))) as ReturnType<
    typeof buildStatCatalog
  >
  const staticNames = (await readJson(
    join(l10nDir, `static-names.${locale}.json`),
  )) as TradeSnapshot
  checkTradeSnapshot(staticNames, locale, 'static')
  checkTradeSnapshot(catalog, locale, 'stats')
  compare('staticNames', staticNames)
  compare('statCatalog', catalog)
  const statSources = sources.filter((s) => s.name.endsWith('-stats'))
  if (
    !stats ||
    stats._meta.gameVersion !== gameVersion ||
    stats._meta.tier !== 'primary' ||
    stats._meta.source !== `trade2 ${TRADE2_HOSTS[locale]}` ||
    stats._meta.fetchedAt !== statSources[1]?.fetchedAt ||
    stats._meta.count !== stats.entries.length ||
    counts.stats !== stats.entries.length ||
    audit.stats.joined !== stats.entries.length ||
    statSources.length !== 2 ||
    catalog._meta.sources.some(({ locale: realm, url, sha256, fetchedAt, gameVersion }, i) => {
      const source = statSources[i]
      return (
        gameVersion !== 'unknown' ||
        source?.name !== `trade2-${realm}-stats` ||
        source.url !== url ||
        source.sha256 !== sha256 ||
        source.fetchedAt !== fetchedAt
      )
    }) ||
    !isDeepStrictEqual(
      stats.entries,
      catalog.entries.filter((e) => !isStatPlaceholder(e.en, e.text)),
    )
  )
    throw Error('stats 与本服版本、词缀来源或扩展词缀不符')
  if (sources.some((s) => typeof s.fromCache !== 'boolean')) throw Error('来源记录缺少缓存标记')
  const provenance = (rows: typeof sources) =>
    rows.map(({ name, url, sha256, fetchedAt }) => [name, url, sha256, fetchedAt])
  compare('stats', [stats, audit.stats, provenance(statSources)])

  // 允许显式关闭全部灰区表。任何残留来源、计数或审计均表示快照不完整。
  if (!gems && !items && !passives) {
    if (
      sources.length !== 2 ||
      ['passives', 'gems', 'bases', 'uniques'].some((key) => counts[key] !== 0) ||
      audit.gems !== null ||
      audit.items !== null ||
      audit.passives !== null
    )
      throw Error('灰区词典缺失或仍有来源、计数或审计记录')
  } else {
    if (!gems || !items || !passives) throw Error('gems、items 和 passives 必须同时存在')
    const expected = await readPassives(sourcesDir, locale, gameVersion)
    if (
      !isDeepStrictEqual(passives, expected.dict) ||
      !isDeepStrictEqual(audit.passives, expected.audit) ||
      counts.passives !== expected.audit.joined ||
      !isDeepStrictEqual(
        sources.filter((s) => s.name.startsWith('passive-')),
        expected.sources,
      )
    )
      throw Error('天赋标题、英文索引或来源与核准快照不符')
    const names = sources.filter(
      (s) => !s.name.startsWith('passive-') && !s.name.endsWith('-stats'),
    )
    compare('nameSources', provenance(names))
    const bases = Object.keys(items.bases).length
    const uniques = Object.keys(items.uniques).length
    if (
      gems._meta.gameVersion !== gameVersion ||
      gems._meta.tier !== 'gray' ||
      gems._meta.count !== Object.keys(gems.entries).length ||
      counts.gems !== gems._meta.count ||
      items._meta.gameVersion !== gameVersion ||
      items._meta.tier !== 'gray' ||
      items._meta.count !== bases + uniques ||
      counts.bases !== bases ||
      counts.uniques !== uniques ||
      audit.items?.bases.joined !== bases ||
      audit.items.uniques.joined !== uniques ||
      audit.gems?.joined !== counts.gems
    )
      throw Error('gems 或 items 版本、来源、审计或实际条数不符')
    compare('gems', [gems, audit.gems])
    compare('items', [items, audit.items])
  }
  if (changes.length)
    throw Error(
      `词典与独立记录不符，请按换版手册核对来源与逐项差异。候选摘要 ${changes.join('，')}`,
    )
}
