// 仅天赋读取已核准的灰区快照。英文索引独立生成，不从第三方列表配对译名。
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { auditDictBundle, type DictBundle, type Locale } from '@poe2-tools/build-core'
import { buildGemsDict, parseRepoeSkillGems } from './adapters/gems'
import { buildItemsDict, parseTrade2Items } from './adapters/items'
import {
  parseOverrideTable,
  parseStatOrder,
  parseVersions,
  toNamesTable,
} from './adapters/manualTables'
import { readPassives } from './adapters/passives'
import { buildStatsDict, parseTrade2Stats } from './adapters/trade2Stats'
import { type FetchLike, type FetchOptions, fetchCached } from './cache'
import { REPOE_SKILL_GEMS_URL, TRADE2_HOSTS, trade2Url, USER_AGENT } from './config'
import {
  type CoverageSets,
  type FixtureSet,
  findRegressions,
  measureCoverageSets,
} from './coverage'
import {
  type DictMetaFile,
  readBaseline,
  type SourceRecord,
  sourceRecord,
  summarizeProblems,
} from './meta'
import { errorMessage } from './util/error'
import { readJson, writeJson } from './util/json'

export interface BuildOptions {
  locales: readonly Locale[]
  offline: boolean
  allowRegression: boolean
  allowGray: boolean
  today: string
  now: string
  cacheDir: string
  dictDir: string
  overridesDir: string
  sourcesDir: string
  fixtureDirs: Record<FixtureSet, string>
  fetchImpl?: FetchLike
  log(message: string): void
}

export interface BuildResult {
  ok: boolean
  regressions: Record<string, string[]>
  // 天赋快照失败而整体未写入的 locale
  skipped: Locale[]
}

function firstLeagueText(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null) return null
  const result = (raw as { result?: unknown }).result
  if (!Array.isArray(result)) return null
  const first: unknown = result[0]
  if (typeof first !== 'object' || first === null) return null
  const text = (first as { text?: unknown }).text
  return typeof text === 'string' ? text : null
}

function percent(rate: number | null): string {
  return rate === null ? '—' : `${(rate * 100).toFixed(1)}%`
}

export async function runBuild(options: BuildOptions): Promise<BuildResult> {
  const fetchOptions: FetchOptions = {
    cacheDir: options.cacheDir,
    today: options.today,
    offline: options.offline,
    ua: USER_AGENT,
    ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
  }
  const warnings: string[] = []
  const versions = parseVersions(await readJson(join(options.overridesDir, 'versions.json')))
  if (!versions.en) throw Error('缺少英文身份版本')
  for (const locale of options.locales)
    if (versions.en !== versions[locale]) throw Error(`拒绝合并不同版本的词典 ${locale}`)

  const orderOverrides = parseStatOrder(
    await readJson(join(options.overridesDir, 'stat-order.json')),
  )
  const tables = {
    ascendancies: parseOverrideTable(
      'ascendancies',
      await readJson(join(options.overridesDir, 'ascendancies.json')),
    ),
    classes: parseOverrideTable(
      'classes',
      await readJson(join(options.overridesDir, 'classes.json')),
    ),
    inventories: parseOverrideTable(
      'inventories',
      await readJson(join(options.overridesDir, 'inventories.json')),
    ),
  }
  const enFetched = await fetchCached('trade2-en-stats', trade2Url('en', 'stats'), fetchOptions)
  const enStats = parseTrade2Stats(JSON.parse(enFetched.body))
  const gemsSource = await fetchCached('repoe-skill-gems', REPOE_SKILL_GEMS_URL, fetchOptions)
  const itemsSource = await fetchCached('trade2-en-items', trade2Url('en', 'items'), fetchOptions)
  const gems = buildGemsDict({
    ...parseRepoeSkillGems(JSON.parse(gemsSource.body)),
    meta: {
      source: 'repoe-fork/poe2 skill_gems (en)',
      gameVersion: versions.en,
      fetchedAt: gemsSource.meta.fetchedAt,
    },
  })
  const items = buildItemsDict(parseTrade2Items(JSON.parse(itemsSource.body)), {
    source: 'trade2 en /items',
    gameVersion: versions.en,
    fetchedAt: itemsSource.meta.fetchedAt,
  })

  const regressions: Record<string, string[]> = {}
  const skipped: Locale[] = []
  for (const locale of options.locales) {
    const gameVersion = versions[locale]
    if (gameVersion === undefined) throw new Error(`versions.json 缺少 ${locale}`)
    const sources: SourceRecord[] = [sourceRecord('trade2-en-stats', enFetched)]

    const targetFetched = await fetchCached(
      `trade2-${locale}-stats`,
      trade2Url(locale, 'stats'),
      fetchOptions,
    )
    sources.push(sourceRecord(`trade2-${locale}-stats`, targetFetched))
    const stats = buildStatsDict({
      en: enStats,
      target: parseTrade2Stats(JSON.parse(targetFetched.body)),
      locale,
      orderOverrides: orderOverrides[locale],
      meta: {
        source: `trade2 ${TRADE2_HOSTS[locale]}`,
        gameVersion,
        fetchedAt: targetFetched.meta.fetchedAt,
      },
    })

    let leagueName: string | null = null
    try {
      const leagues = await fetchCached(
        `trade2-${locale}-leagues`,
        trade2Url(locale, 'leagues'),
        fetchOptions,
      )
      leagueName = firstLeagueText(JSON.parse(leagues.body))
    } catch (error) {
      options.log(`提示：${locale} 的 leagues 端点不可用（${errorMessage(error)}）`)
    }

    const bundle: DictBundle = {
      locale,
      stats: stats.dict,
      gems: gems.dict,
      items: items.dict,
      ascendancies: toNamesTable(tables.ascendancies, '_overrides/ascendancies.json', gameVersion),
      classes: toNamesTable(tables.classes, '_overrides/classes.json', gameVersion),
      inventories: toNamesTable(tables.inventories, '_overrides/inventories.json', gameVersion),
    }
    sources.push(
      sourceRecord('repoe-skill-gems', gemsSource),
      sourceRecord('trade2-en-items', itemsSource),
    )
    let passives: Awaited<ReturnType<typeof readPassives>> | undefined
    if (options.allowGray) {
      try {
        passives = await readPassives(options.sourcesDir, locale, gameVersion)
        for (const [id, entry] of Object.entries(passives.grants?.entries ?? {})) {
          if (gems.byId.get(id) !== entry.en)
            throw Error(`授予宝石的完整 ID 或英文名与英文索引不符 ${id}`)
        }
        if (passives.grants) bundle.grantedGems = passives.grants
        bundle.passives = passives.dict
        sources.push(...passives.sources)
      } catch (error) {
        const message = `${locale} 天赋快照无法核对，本次未更新（${errorMessage(error)}）`
        options.log(message)
        warnings.push(message)
        skipped.push(locale)
        continue
      }
    }

    const problems = auditDictBundle(bundle)
    const coverage: CoverageSets = await measureCoverageSets(bundle, options.fixtureDirs)
    const localeDir = join(options.dictDir, locale)
    const found = findRegressions(coverage, await readBaseline(join(localeDir, 'meta.json')))
    if (found.length > 0) {
      regressions[locale] = found
      options.log(
        `${locale} 覆盖率回归：${found.join('；')}${options.allowRegression ? '（已放行）' : '（未写入）'}`,
      )
      if (!options.allowRegression) continue
    }

    await writeJson(join(localeDir, 'stats.json'), stats.dict)
    await writeJson(join(localeDir, 'ascendancies.json'), bundle.ascendancies)
    await writeJson(join(localeDir, 'classes.json'), bundle.classes)
    await writeJson(join(localeDir, 'inventories.json'), bundle.inventories)
    if (passives) await writeJson(join(localeDir, 'passives.json'), passives.dict)
    else await rm(join(localeDir, 'passives.json'), { force: true })
    const grantFile = join(localeDir, 'grantedGems.json')
    if (passives?.grants) await writeJson(grantFile, passives.grants)
    else await rm(grantFile, { force: true })
    await writeJson(join(localeDir, 'gems.json'), gems.dict)
    await writeJson(join(localeDir, 'items.json'), items.dict)
    const { multiPlaceholderIds, literalNumberIds, ...statsAudit } = stats.audit
    await writeJson(join(localeDir, '_review', 'multi-placeholder.json'), {
      locale,
      generatedAt: options.now,
      note: '含多个 # 的原始词缀：逐条核对中英语序，语序不同的把 key 与顺序写进 _overrides/stat-order.json',
      entries: multiPlaceholderIds,
    })
    await writeJson(join(localeDir, '_review', 'literal-number.json'), {
      locale,
      generatedAt: options.now,
      note: '含固定数字的原始词缀。只有 # 可以填入数值。',
      entries: literalNumberIds,
    })
    const meta: DictMetaFile = {
      locale,
      gameVersion,
      leagueName,
      builtAt: options.now,
      sources,
      counts: {
        stats: stats.dict.entries.length,
        passives: passives?.dict._meta.count ?? 0,
        ...(passives?.grants && { grantedGems: passives.grants._meta.count }),
        gems: gems.dict._meta.count,
        bases: Object.keys(items.dict.bases).length,
        uniques: Object.keys(items.dict.uniques).length,
        ascendancies: bundle.ascendancies?._meta.count ?? 0,
        classes: bundle.classes?._meta.count ?? 0,
        inventories: bundle.inventories?._meta.count ?? 0,
      },
      audit: {
        stats: statsAudit,
        passives: passives?.audit ?? null,
        gems: gems.audit,
        items: items.audit,
        problems: summarizeProblems(problems),
      },
      coverage,
      warnings,
    }
    await writeJson(join(localeDir, 'meta.json'), meta)
    options.log(
      `${locale}：词缀 ${meta.counts.stats} 条，天赋 ${meta.counts.passives} 条，英文索引含 ${gems.audit.originals} 个宝石 ID、${items.audit.bases} 个基底名和 ${items.audit.uniques} 个传奇名，天赋授予宝石另有 ${passives?.audit.grantedGems ?? 0} 个，通用宝石、基底、传奇的译名分别为 ${meta.counts.gems}、${meta.counts.bases}、${meta.counts.uniques} 条，审计问题 ${problems.length}，覆盖率 synthetic ${percent(coverage.synthetic?.rate ?? null)} / local ${percent(coverage.local?.rate ?? null)}，名称行命中 ${(coverage.synthetic?.namesTranslated ?? 0) + (coverage.local?.namesTranslated ?? 0)}`,
    )
  }
  return {
    ok: skipped.length === 0 && (Object.keys(regressions).length === 0 || options.allowRegression),
    regressions,
    skipped,
  }
}
