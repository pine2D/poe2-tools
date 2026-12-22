import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { isStatPlaceholder, validateStatSource } from './stat-source.mjs'
import { guideStaticName, guideStaticNames } from './static-names.mjs'

export function compareTables(current, previous, other) {
  const ids = Object.keys(current)
  const shared = ids.filter((id) => Object.hasOwn(previous, id))
  return {
    count: ids.length,
    names: new Set(Object.values(current).map(([en]) => en)).size,
    added: ids.filter((id) => !Object.hasOwn(previous, id)),
    removed: Object.keys(previous).filter((id) => !Object.hasOwn(current, id)),
    renamed: shared.filter((id) => previous[id][0] !== current[id][0]),
    retranslated: shared.filter(
      (id) => previous[id][0] === current[id][0] && previous[id][1] !== current[id][1],
    ),
    untranslated: ids.filter(
      (id) =>
        !current[id][1] ||
        current[id][0] === current[id][1] ||
        !/[一-龥]/.test(current[id][1]) ||
        isStatPlaceholder(current[id][0], current[id][1]),
    ),
    missing: Object.keys(other).filter((id) => !Object.hasOwn(current, id)),
  }
}
// 同一词缀编号可能对应多种英文模板，按模板区分，避免覆盖。
function statRows(entries = []) {
  return Object.fromEntries(entries.map((v) => [`${v.id}|${v.en}`, [v.en, v.text]]))
}

const root = fileURLToPath(new URL('../../../', import.meta.url))
export function load(locale, ref) {
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
  const files = ref ? new Set(git('ls-tree', '-r', '--name-only', ref, 'data').split('\n')) : null
  function read(file) {
    if (files && !files.has(file)) return {}
    return JSON.parse(ref ? git('show', `${ref}:${file}`) : readFileSync(root + file, 'utf8'))
  }
  const dict = (name) => read(`data/dict/${locale}/${name}.json`)
  const meta = dict('meta')
  const result = {}
  for (const table of ['classes', 'ascendancies', 'passives', 'gems', 'stats', 'items']) {
    const d = dict(table)
    if (!ref && d._meta.gameVersion !== meta.gameVersion)
      throw Error(`${locale} ${table} 版本不匹配`)
    if (table === 'items') {
      for (const key of ['bases', 'uniques'])
        result[key] = Object.fromEntries(
          Object.entries(d[key] ?? {}).map(([en, v]) => [en, [en, v]]),
        )
    } else if (table === 'stats') {
      result.stats = statRows(d.entries)
    } else {
      const names = ['classes', 'ascendancies'].includes(table)
        ? read(`data/dict/_overrides/${table}.json`).entries
        : null
      result[table] = Object.fromEntries(
        Object.entries(d.entries ?? {}).map(([id, v]) => [
          id,
          typeof v === 'string' ? [names?.[id]?.en ?? id, v] : [v.en, v.text],
        ]),
      )
    }
  }
  const guideStats = read(`data/l10n/stats/${locale}.json`)
  if (!ref)
    validateStatSource(guideStats, read('data/l10n/stat-decisions.json').entries[locale], locale)
  result['guide-stats'] = statRows(guideStats.entries)
  const snapshot = read(`data/l10n/static-names.${locale}.json`)
  const pairs =
    ref && !snapshot.runes
      ? (
          snapshot.entries ??
          read(`data/l10n/guide/socket-names.${locale}.json`).entries ??
          []
        ).filter(([en]) => guideStaticName(en))
      : guideStaticNames(snapshot, locale)
  // 旧的攻略镶嵌表不含 CoE 全量名称，不能拿它代替旧版 CoE 快照。
  result['coe-static'] = Object.fromEntries((snapshot.entries ?? []).map((v) => [v[0], v]))
  result['static-names'] = Object.fromEntries(pairs.map((v) => [v[0], v]))
  for (const name of [
    'terms',
    'abbreviations',
    'reader-names',
    'quest-names',
    'npc-names',
    'keyword-names',
    'gem-details',
  ]) {
    const d = read(`data/l10n/guide/${name}.${locale}.json`)
    if (!ref && (d._meta.locale !== locale || d._meta.gameVersion !== meta.gameVersion))
      throw Error(`${locale} ${name} 版本不匹配`)
    result[name] = Object.fromEntries(
      (d.entries ?? []).map((v) =>
        Array.isArray(v) ? [v[0], v] : [v.id ?? v.en, [v.en, v.zh ?? v.note]],
      ),
    )
  }
  for (const [category, pattern] of [
    ['supportGems', /^Support/],
    ['skillGems', /^(?:Unique)?SkillGem/],
  ]) {
    result[category] = Object.fromEntries(
      Object.entries(result.gems).filter(([id]) => pattern.test(id)),
    )
  }
  if (!ref && read('data/dict/_overrides/versions.json')[locale] !== meta.gameVersion)
    throw Error(`${locale} 目标版本和已构建版本不同`)
  return { version: meta.gameVersion, tables: result, audit: meta.audit }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ref = process.argv.find((v) => v.startsWith('--base='))?.slice(7) ?? 'HEAD'
  if (!/^[a-zA-Z0-9][\w./~-]*$/.test(ref)) throw Error('无效的基准版本')
  const cn = load('zh-CN'),
    tw = load('zh-TW')
  const report = {}
  for (const [locale, current, other] of [
    ['zh-CN', cn, tw],
    ['zh-TW', tw, cn],
  ]) {
    const prev = load(locale, ref)
    const tables = Object.fromEntries(
      Object.entries(current.tables).map(([name, data]) => [
        name,
        compareTables(data, prev.tables[name], other.tables[name]),
      ]),
    )
    report[locale] = {
      base: prev.version,
      version: current.version,
      tables,
      missingPassives: tables.passives.missing.map((id) => ({
        id,
        en: other.tables.passives[id][0],
      })),
      sourceAudit: {
        passives: current.audit.passives,
        gems: current.audit.gems,
        items: current.audit.items,
      },
    }
    if (!process.argv.includes('--json')) {
      console.log(
        locale,
        prev.version,
        '→',
        current.version,
        '总数 / 英文名 / 新增 / 移除 / 改名 / 改译 / 疑似缺译 / 仅对服有',
      )
      for (const [name, counts] of Object.entries(tables))
        console.log(name, ...Object.values(counts).map((x) => (Array.isArray(x) ? x.length : x)))
    }
  }
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2))
}
