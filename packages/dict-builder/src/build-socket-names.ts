import { join } from 'node:path'
import { buildCraftNames } from './adapters/craftNames'
import { fetchCached } from './cache'
import { CACHE_DIR, LOCALES, REPO_ROOT, type Trade2Realm, trade2Url, USER_AGENT } from './config'
import { sha256, writeJson } from './util/json'

async function load(locale: Trade2Realm) {
  const url = trade2Url(locale, 'static')
  const { body, meta } = await fetchCached(`trade2-${locale}-static`, url, {
    cacheDir: CACHE_DIR,
    today: new Date().toISOString().slice(0, 10),
    offline: process.argv.includes('--offline'),
    ua: USER_AGENT,
    minIntervalMs: 1500,
  })
  if (url !== meta.url || meta.sha256 !== sha256(body)) throw Error('交易站名称缓存不匹配')
  return {
    data: JSON.parse(body),
    source: { locale, url, sha256: meta.sha256, fetchedAt: meta.fetchedAt },
  }
}
const en = await load('en')
const cn = await load('zh-CN')
const tw = await load('zh-TW')
const { localizedNames, runes, audit } = buildCraftNames(
  { en: en.data, 'zh-CN': cn.data, 'zh-TW': tw.data },
  { isolateImageConflicts: true },
)
const outputs = LOCALES.map((locale) => {
  const entries = Object.entries(localizedNames[locale]).filter(([, text]) =>
    /[\u3400-\u9fff]/.test(text),
  )
  if (!entries.length) throw Error(`${locale} 未找到静态名称`)
  const _meta = {
    tier: 'primary',
    locale,
    gameVersion: 'unknown',
    sources: [en.source, locale === 'zh-CN' ? cn.source : tw.source],
    count: entries.length,
  }
  const runeNames = entries.map(([en]) => en).filter((en) => runes[locale].has(en))
  if (!runeNames.length) throw Error(`${locale} 未找到官方 Runes 分组的译名`)
  return { _meta, entries, runes: runeNames, audit: audit[locale] }
})
for (const output of outputs) {
  const { locale, count } = output._meta
  await writeJson(join(REPO_ROOT, `data/l10n/static-names.${locale}.json`), output)
  console.log(
    locale,
    count,
    '静态名称，缺项',
    output.audit.missing.length,
    '图片冲突',
    output.audit.imageConflicts ?? [],
  )
}
