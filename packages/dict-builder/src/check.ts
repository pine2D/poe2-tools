// dict:check：对入库词典做结构校验（parseDictBundle）、质量审计（auditDictBundle）与覆盖率回归比较。
import { join } from 'node:path'
import {
  auditDictBundle,
  type DictBundle,
  type Locale,
  parseDictBundle,
} from '@poe2-tools/build-core'
import { parseVersions } from './adapters/manualTables'
import { OVERRIDES_DIR, REPO_ROOT, SOURCES_DIR } from './config'
import {
  type CoverageSets,
  type FixtureSet,
  findRegressions,
  measureCoverageSets,
} from './coverage'
import { checkIntegrity } from './integrity'
import { type DictMetaFile, readBaseline } from './meta'
import { errorMessage } from './util/error'
import { readJson } from './util/json'

export interface CheckOptions {
  sourcesDir?: string
  l10nDir?: string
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
  'grantedGems',
  'ascendancies',
  'classes',
  'inventories',
] as const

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
      try {
        raw[table] = await readJson(path)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
        jsonError = `${locale}/${table}.json 无法读取或解析（${errorMessage(error)}）`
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
    let parseError: string | null = null
    try {
      const meta = (await readJson(join(localeDir, 'meta.json'))) as DictMetaFile
      if (
        !versions.en ||
        meta.locale !== locale ||
        meta.gameVersion !== versions[locale] ||
        meta.gameVersion !== versions.en
      )
        throw Error('词典版本或语言与目标不符')
      // 结构校验通过后仍核对原始 JSON，避免解析器忽略的字段逃过检查。
      await checkIntegrity(
        raw as Omit<DictBundle, 'locale'>,
        meta,
        options.sourcesDir ?? SOURCES_DIR,
        options.l10nDir ?? join(REPO_ROOT, 'data/l10n'),
      )
    } catch (error) {
      parseError = errorMessage(error)
      options.log(`${locale}：${parseError}`)
      ok = false
    }
    const problems = auditDictBundle(parsed.bundle)
    const coverage = await measureCoverageSets(parsed.bundle, options.fixtureDirs)
    const regressions = findRegressions(coverage, await readBaseline(join(localeDir, 'meta.json')))
    if (regressions.length > 0) ok = false
    details[locale] = { parseError, problems: problems.length, coverage, regressions }
    options.log(
      `${locale}：审计问题 ${problems.length}，覆盖率 synthetic ${percent(coverage.synthetic?.rate ?? null)} / local ${percent(coverage.local?.rate ?? null)}${regressions.length > 0 ? `，回归：${regressions.join('；')}` : ''}`,
    )
  }
  return { ok, details }
}
