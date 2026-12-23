import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { grayEnabled } from './gray.mjs'
import { isStatPlaceholder, statTerm, validateStatSource } from './stat-source.mjs'
import { staticNames } from './static-names.mjs'

export async function buildDictionary(
  root,
  output,
  { allowGray = true, includeTaiwan = false } = {},
) {
  const terms = []
  let originals
  const sources = []
  async function read(relative) {
    const bytes = await readFile(path.join(root, relative))
    return {
      data: JSON.parse(bytes.toString()),
      sha256: createHash('sha256').update(bytes).digest('hex'),
      path: relative,
    }
  }
  function add(id, en, zh, domain, source, version, extra = {}) {
    terms.push({ id, en, zh, domain, source, version, ...extra })
  }
  for (const [relative, kind, inputOnly = false] of [
    ['data/dict/zh-CN/items.json', 'items'],
    ['data/l10n/stats/zh-CN.json', 'stats'],
    ['data/dict/zh-TW/items.json', 'items', true],
    ['data/l10n/stats/zh-TW.json', 'stats', true],
  ]) {
    const entry = await read(relative)
    const { _meta: meta } = entry.data
    if (!['primary', 'gray', 'manual'].includes(meta?.tier))
      throw new Error(`词典来源等级缺失：${relative}`)
    if (!allowGray && meta.tier === 'gray') continue
    if (kind === 'stats') {
      const locale = inputOnly ? 'zh-TW' : 'zh-CN'
      validateStatSource(entry.data, locale)
    }
    sources.push({
      path: entry.path,
      sha256: entry.sha256,
      tier: meta.tier,
      source: meta.source,
      version: meta.gameVersion,
      ...(kind === 'stats' ? { snapshots: meta.sources } : {}),
    })
    if (kind === 'items') {
      if (!inputOnly) originals = entry.data.originals
      for (const [field, domain] of [
        ['bases', 'base'],
        ['uniques', 'unique'],
      ]) {
        for (const [en, zh] of Object.entries(entry.data[field]))
          add(
            `${inputOnly ? 'input:zh-TW:' : ''}${domain}:${en}`,
            en,
            zh,
            domain,
            entry.path,
            meta.gameVersion,
            inputOnly ? { inputOnly: true } : {},
          )
      }
    } else {
      for (const stat of entry.data.entries) {
        if (isStatPlaceholder(stat.en, stat.text)) continue
        terms.push(statTerm(stat, entry.path, meta.gameVersion, { inputOnly }))
      }
    }
  }
  async function addItems(locale) {
    const snapshot = await read(`data/l10n/static-names.${locale}.json`)
    const active = new Map(staticNames(snapshot.data, locale))
    sources.push({
      path: snapshot.path,
      sha256: snapshot.sha256,
      tier: 'primary',
      source: snapshot.data._meta.sources,
      version: 'unknown',
    })
    const tw = locale === 'zh-TW'
    const insert = (en, zh, path) =>
      add(
        `${tw ? 'input:zh-TW:' : ''}item:${en}`,
        en,
        zh,
        'item',
        path,
        'unknown',
        tw ? { inputOnly: true } : {},
      )
    for (const [en, zh] of active) insert(en, zh, snapshot.path)
  }
  await addItems('zh-CN')
  const ui = await read('data/l10n/coe-beta/ui.zh-CN.json')
  sources.push({
    path: ui.path,
    sha256: ui.sha256,
    tier: 'manual',
    source: ui.data._meta.source,
    version: ui.data._meta.gameVersion,
  })
  for (const [en, zh] of Object.entries(ui.data.entries))
    add(`ui:${en}`, en, zh, 'ui', ui.path, ui.data._meta.gameVersion)
  if (includeTaiwan) {
    const tw = await read('data/l10n/coe-beta/ui.zh-TW.json')
    const localized = tw.data.entries
    if (
      tw.data._meta.tier !== 'manual' ||
      Object.keys(localized).length !== Object.keys(ui.data.entries).length
    )
      throw Error('台服界面词条不完整')
    sources.push({
      path: tw.path,
      sha256: tw.sha256,
      tier: 'manual',
      source: tw.data._meta.source,
      version: tw.data._meta.gameVersion,
    })
    for (const en of Object.keys(ui.data.entries)) {
      if (!localized[en]?.trim()) throw Error(`缺少台服界面词条 ${en}`)
      add(`input:zh-TW:ui:${en}`, en, localized[en], 'ui', tw.path, tw.data._meta.gameVersion, {
        inputOnly: true,
      })
    }
    await addItems('zh-TW')
  }
  const result = { schemaVersion: 1, locale: 'zh-CN', terms, originals, sources, allowGray }
  await mkdir(path.dirname(output), { recursive: true })
  await writeFile(output, `${JSON.stringify(result)}\n`)
  return result
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const result = await buildDictionary(
    root,
    path.join(root, 'apps/poe2-extension/dist/assets/dictionary.json'),
    { allowGray: grayEnabled() },
  )
  console.log(`扩展词典：${result.terms.length} 条，${result.sources.length} 项来源`)
}
