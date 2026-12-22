import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gemRankMismatch } from '../../../packages/dict-builder/src/gem-rank.mjs'
import { localPassiveFile } from '../../../packages/dict-builder/src/local-passives.mjs'
import { guideStaticNames, staticNames } from './static-names.mjs'

// 攻略翻译用的正文术语词典。与 CoE 用的 assets/dictionary.json 分开打包，攻略页启动时可预读。
const sha = (text) => createHash('sha256').update(text).digest('hex')

function clean(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function rejected(en, zh) {
  if (!en || !zh || en === zh) return true
  if (/\[\[|\]\]|\{\{|\}\}/.test(en) || /\[\[|\]\]|\{\{|\}\}/.test(zh)) return true
  return en.length > 1 && /^[A-Z0-9 ]+$/.test(en)
}

async function readJson(root, file, sources, tierOverride) {
  const text = await readFile(path.join(root, file), 'utf8')
  const data = JSON.parse(text)
  const tier = tierOverride ?? data._meta?.tier
  if (!['primary', 'gray', 'manual'].includes(tier)) throw new Error(`词典来源等级缺失：${file}`)
  sources.push({
    path: file,
    sha256: sha(text),
    tier,
    version: data._meta?.gameVersion ?? 'unknown',
  })
  return { data, tier }
}

export async function buildGuideDictionary(
  root,
  output,
  { allowGray = true, locale = 'zh-CN', local = false } = {},
) {
  const sources = []
  const entries = []
  const seen = new Set()
  const push = (id, en, zh, kind, tier, extra = {}) => {
    const e = clean(en)
    const z = clean(zh)
    if (rejected(e, z)) return
    if (kind === 'gem' && gemRankMismatch(e, z)) return
    const key = id
    if (seen.has(key)) return
    seen.add(key)
    entries.push({ id, en: e, zh: z, kind, tier, ...extra })
  }
  const gray = async (file) => {
    const { data, tier } = await readJson(root, file, sources)
    if (tier === 'gray' && !allowGray) {
      sources.pop()
      return null
    }
    return { data, tier }
  }

  // 各来源身份均保留；相同表面词的语义由正文匹配器按上下文处理。
  const gems = await gray(`data/dict/${locale}/gems.json`)
  const passivePath =
    (local && allowGray ? await localPassiveFile(root, locale) : null) ??
    `data/dict/${locale}/passives.json`
  const passives = await gray(passivePath)
  // 站点标题只有英文，没有游戏 ID。缺译节点也参与消歧，禁止删除后意外消除歧义。
  const originals = new Set()
  for (const name of ['classes', 'ascendancies']) {
    const table = await readJson(root, `data/dict/_overrides/${name}.json`, sources, 'manual')
    for (const row of Object.values(table.data.entries)) originals.add(clean(row.en))
  }
  for (const [table, kind] of [
    [gems, 'gem'],
    [passives, 'passive'],
  ]) {
    if (!table) continue
    const byName = new Map()
    const key = (name) => clean(name).replace(/\s+/g, ' ').replace(/’/g, "'").toLowerCase()
    for (const name of Object.values(table.data.originals ?? {})) {
      byName.set(key(name), null)
      originals.add(clean(name))
    }
    for (const v of Object.values(table.data.entries)) {
      const k = key(v.en)
      if (byName.has(k) && byName.get(k) !== v.text) {
        byName.set(k, null)
        originals.add(clean(v.en))
      } else byName.set(k, v.text)
    }
    for (const [id, v] of Object.entries(table.data.entries))
      if (byName.get(key(v.en))) push(`${kind}:${id}`, v.en, v.text, kind, table.tier)
  }
  const items = await gray(`data/dict/${locale}/items.json`)
  if (items) {
    for (const name of items.data.originals ?? []) originals.add(name)
    for (const [en, zh] of Object.entries(items.data.bases ?? {}))
      push(`base:${en}`, en, zh, 'base', items.tier)
    for (const [en, zh] of Object.entries(items.data.uniques ?? {}))
      push(`unique:${en}`, en, zh, 'unique', items.tier)
  }
  async function manual(name) {
    const data = await readJson(root, `data/l10n/guide/${name}.${locale}.json`, sources)
    const meta = data.data._meta
    if (
      data.tier !== 'manual' ||
      meta.locale !== locale ||
      !meta.gameVersion ||
      [gems, passives, items].some(
        (source) => source && source.data._meta.gameVersion !== meta.gameVersion,
      )
    )
      throw Error('攻略人工表语言或版本不匹配')
    return data
  }
  const snapshot = await readJson(root, `data/l10n/static-names.${locale}.json`, sources)
  const official = new Map(staticNames(snapshot.data, locale))
  const terms = await manual('terms')
  const ids = new Set(entries.map((e) => e.id))
  for (const t of terms.data.entries) {
    if (!['keyword', 'jargon'].includes(t.kind)) throw new Error(`攻略术语类型无效：${t.id}`)
    if (ids.has(t.id)) throw new Error(`攻略术语身份重复：${t.id}`)
    ids.add(t.id)
    if (
      t.matchWithoutContext !== undefined &&
      (t.matchWithoutContext !== true || t.kind !== 'keyword')
    )
      throw new Error(`攻略术语匹配例外无效：${t.id}`)
    const extra =
      Array.isArray(t.aliasesEn) && t.aliasesEn.length ? { aliasesEn: t.aliasesEn.map(clean) } : {}
    const en = clean(t.en)
    const zh = clean(t.zh)
    const slang = t.kind === 'jargon' && (en === 'league starter' || en === 'bricked')
    if (!slang && official.get(en) !== zh) throw Error(`攻略术语与本服官方名称不符 ${t.id}`)
    if (rejected(en, zh)) throw new Error(`攻略术语无效：${t.id}`)
    entries.push({
      id: t.id,
      en,
      zh,
      kind: t.kind,
      tier: 'manual',
      ...extra,
      ...(t.matchWithoutContext === true ? { matchWithoutContext: true } : {}),
    })
  }
  const abbr = await manual('abbreviations')
  if (abbr.data._meta.gameVersion !== terms.data._meta.gameVersion)
    throw Error('简称与术语版本不匹配')
  const abbreviations = abbr.data.entries.map((a) => ({ en: clean(a.en), note: clean(a.note) }))
  if (abbreviations.some((a) => !a.en || !a.note)) throw new Error('简称表存在空字段')

  const sourceFiles = {
    gem: `data/dict/${locale}/gems.json`,
    passive: passivePath,
    base: `data/dict/${locale}/items.json`,
    unique: `data/dict/${locale}/items.json`,
    keyword: `data/l10n/guide/terms.${locale}.json`,
    jargon: `data/l10n/guide/terms.${locale}.json`,
  }
  for (const entry of entries) {
    const source = sources.find((s) => s.path === sourceFiles[entry.kind])
    entry.provenance = {
      path: source.path,
      sha256: source.sha256,
      sourceId: ['keyword', 'jargon'].includes(entry.kind)
        ? entry.id
        : entry.id.slice(entry.id.indexOf(':') + 1),
      version: source.version,
      locale,
      purpose: 'guide-name',
    }
  }
  // 详情只允许本服官方静态快照。第三方任务、人物、技能说明没有同字段核验，不能兜底。
  const details = guideStaticNames(snapshot.data, locale)
  const readerNames = []
  const ruleVersion = 'guide-terms-v3'
  const originalNames = [...originals].filter(Boolean).sort()
  if (originalNames.some((en) => /[一-龥]/.test(en))) throw Error('攻略原文索引只能包含英文名称')
  const hash = sha(
    JSON.stringify({ ruleVersion, entries, abbreviations, details, originalNames }),
  ).slice(0, 16)
  const result = {
    schemaVersion: 1,
    locale,
    ruleVersion,
    hash,
    entries,
    abbreviations,
    details,
    readerNames,
    originalNames,
    sources,
    allowGray,
  }
  await mkdir(path.dirname(output), { recursive: true })
  await writeFile(output, `${JSON.stringify(result)}\n`)
  return result
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const appRoot = fileURLToPath(new URL('../', import.meta.url))
  const repoRoot = path.join(appRoot, '../..')
  const output = path.join(appRoot, 'dist/assets/guide-dictionary.json')
  const result = await buildGuideDictionary(repoRoot, output, {
    allowGray: !process.argv.includes('--no-gray'),
  })
  console.log(
    `攻略词典：${result.entries.length} 条（手工 ${result.entries.filter((e) => e.tier === 'manual').length}），${result.abbreviations.length} 条简称，hash ${result.hash}`,
  )
}
