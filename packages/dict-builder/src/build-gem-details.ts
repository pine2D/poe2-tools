import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import reviews from '../../../data/dict/_overrides/gem-details.json' with { type: 'json' }
import { joinGemDetails, parseGemDetails } from './adapters/gemDetails'
import { fetchCached } from './cache'
import {
  CACHE_DIR,
  LOCALES,
  POE2DB_LANG,
  POE2DB_MIN_INTERVAL_MS,
  type Poe2dbLang,
  poe2dbEnabled,
  poe2dbListUrl,
  REPO_ROOT,
  USER_AGENT,
} from './config'
import { sha256, writeJson } from './util/json'

if (!poe2dbEnabled()) throw Error('PoE2DB 数据源已关闭')
const read = async (path: string) => JSON.parse(await readFile(join(REPO_ROOT, path), 'utf8'))
const versions = await read('data/dict/_overrides/versions.json')
const today = new Date().toISOString().slice(0, 10)
async function list(lang: Poe2dbLang) {
  const url = poe2dbListUrl(lang, 'Gem')
  const { body, meta } = await fetchCached(`poe2db-list-${lang}-Gem`, url, {
    cacheDir: CACHE_DIR,
    today,
    offline: process.argv.includes('--offline'),
    ua: USER_AGENT,
    ext: 'html',
    minIntervalMs: POE2DB_MIN_INTERVAL_MS,
  })
  if (meta.url !== url || sha256(body) !== meta.sha256) throw Error('宝石缓存来源不匹配')
  return {
    cards: parseGemDetails(body),
    source: { url, sha256: meta.sha256, fetchedAt: meta.fetchedAt },
  }
}
const en = await list('us')
const outputs = []
for (const locale of LOCALES) {
  const gems = await read(`data/dict/${locale}/gems.json`)
  const local = await list(POE2DB_LANG[locale])
  const gameVersion = gems._meta.gameVersion
  if (
    gameVersion !== versions.en ||
    gameVersion !== versions[locale] ||
    [en, local].some((l) => l.source.fetchedAt.slice(0, 10) !== gems._meta.fetchedAt.slice(0, 10))
  )
    throw Error('请先核对同版本、同日的宝石名称快照')
  const entries = joinGemDetails(
    en.cards,
    local.cards,
    Object.values(gems.entries),
    reviews._meta.gameVersion === gameVersion ? reviews.entries[locale] : undefined,
  )
  if (entries.length < gems._meta.count * 0.5) throw Error('宝石说明匹配不足，请检查网页结构及版本')
  const _meta = {
    tier: 'gray',
    gameVersion,
    locale,
    sources: [en.source, local.source],
    count: entries.length,
  }
  outputs.push({ locale, data: { _meta, entries } })
}
for (const { locale, data } of outputs) {
  await writeJson(join(REPO_ROOT, `data/l10n/guide/gem-details.${locale}.json`), data)
  console.log(locale, data.entries.length)
}
