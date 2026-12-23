// dict:check：对入库词典做结构校验（parseDictBundle）、质量审计（auditDictBundle）与覆盖率回归比较。
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { auditDictBundle, type Locale, parseDictBundle } from '@poe2-tools/build-core'
import { parseVersions } from './adapters/manualTables'
import { readPassives } from './adapters/passives'
import { OVERRIDES_DIR, SOURCES_DIR } from './config'
import {
  type CoverageSets,
  type FixtureSet,
  findRegressions,
  measureCoverageSets,
} from './coverage'
import { type DictMetaFile, readBaseline } from './meta'
import { errorMessage } from './util/error'
import { readJson } from './util/json'

export interface CheckOptions {
  sourcesDir?: string
  locales: readonly Locale[]
  dictDir: string
  fixtureDirs: Record<FixtureSet, string>
  log(message: string): void
}

export interface LocaleCheck {
  parseError: string | null
  problems: number
  coverage: CoverageSets
  regressions: string[]
}

export interface CheckResult {
  ok: boolean
  details: Record<string, LocaleCheck>
}

const TABLES = [
  'stats',
  'items',
  'gems',
  'passives',
  'ascendancies',
  'classes',
  'inventories',
] as const

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

function percent(rate: number | null): string {
  return rate === null ? '—' : `${(rate * 100).toFixed(1)}%`
}

export async function runCheck(options: CheckOptions): Promise<CheckResult> {
  const versions = parseVersions(await readJson(join(OVERRIDES_DIR, 'versions.json')))
  const details: Record<string, LocaleCheck> = {}
  let ok = true
  for (const locale of options.locales) {
    const localeDir = join(options.dictDir, locale)
    const raw: Record<string, unknown> = {}
    const empty: CoverageSets = { synthetic: null, local: null }
    let jsonError: string | null = null
    for (const table of TABLES) {
      const path = join(localeDir, `${table}.json`)
      if (!(await exists(path))) continue
      try {
        raw[table] = await readJson(path)
      } catch (error) {
        jsonError = `${locale}/${table}.json 不是合法 JSON（${errorMessage(error)}）`
        break
      }
    }
    if (jsonError !== null) {
      details[locale] = { parseError: jsonError, problems: 0, coverage: empty, regressions: [] }
      ok = false
      options.log(`${locale}：词典结构错误——${jsonError}`)
      continue
    }
    if (Object.keys(raw).length === 0) {
      details[locale] = {
        parseError: `${locale} 没有任何词典文件（${localeDir}）`,
        problems: 0,
        coverage: empty,
        regressions: [],
      }
      ok = false
      options.log(`${locale}：缺少词典文件`)
      continue
    }
    const parsed = parseDictBundle(raw, locale)
    if (!parsed.ok) {
      details[locale] = { parseError: parsed.error, problems: 0, coverage: empty, regressions: [] }
      ok = false
      options.log(`${locale}：词典结构错误——${parsed.error}`)
      continue
    }
    try {
      const meta = (await readJson(join(localeDir, 'meta.json'))) as DictMetaFile
      if (
        meta.locale !== locale ||
        meta.gameVersion !== versions[locale] ||
        meta.gameVersion !== versions.en
      )
        throw Error('词典版本或语言与目标不符')
      // 显式关闭全部灰区来源时允许不含天赋，单张表丢失不能伪装成关闭。
      const disabled =
        !raw.gems &&
        !raw.items &&
        !raw.passives &&
        meta.counts.passives === 0 &&
        meta.audit.passives === null
      if (!disabled) {
        const expected = await readPassives(
          options.sourcesDir ?? SOURCES_DIR,
          locale,
          meta.gameVersion,
        )
        if (
          !isDeepStrictEqual(raw.passives, expected.dict) ||
          !isDeepStrictEqual(meta.audit.passives, expected.audit) ||
          meta.counts.passives !== expected.audit.joined ||
          !isDeepStrictEqual(
            meta.sources.filter((s) => s.name.startsWith('passive-')),
            expected.sources,
          )
        )
          throw Error('天赋标题、英文索引或来源与核准快照不符')
      }
    } catch (error) {
      const reason = errorMessage(error)
      details[locale] = { parseError: reason, problems: 0, coverage: empty, regressions: [] }
      options.log(`${locale}：${reason}`)
      ok = false
      continue
    }
    const problems = auditDictBundle(parsed.bundle)
    const coverage = await measureCoverageSets(parsed.bundle, options.fixtureDirs)
    const regressions = findRegressions(coverage, await readBaseline(join(localeDir, 'meta.json')))
    if (regressions.length > 0) ok = false
    details[locale] = { parseError: null, problems: problems.length, coverage, regressions }
    options.log(
      `${locale}：审计问题 ${problems.length}，覆盖率 synthetic ${percent(coverage.synthetic?.rate ?? null)} / local ${percent(coverage.local?.rate ?? null)}${regressions.length > 0 ? `，回归：${regressions.join('；')}` : ''}`,
    )
  }
  return { ok, details }
}
