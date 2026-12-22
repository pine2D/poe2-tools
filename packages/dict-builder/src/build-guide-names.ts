// 仅在更新版本时运行。离线缓存以游戏版本区分，避免拿旧资源给新版补名。
import { join } from 'node:path'
import { alignNames, parseNames } from './adapters/guideNames'
import { fetchCached } from './cache'
import {
  CACHE_DIR,
  OVERRIDES_DIR,
  POE2DB_MIN_INTERVAL_MS,
  poe2dbEnabled,
  REPO_ROOT,
  USER_AGENT,
} from './config'
import { readJson, sha256, writeJson } from './util/json'

if (!poe2dbEnabled()) throw Error('已关闭 PoE2DB，跳过名称采集')
const versions = (await readJson(join(OVERRIDES_DIR, 'versions.json'))) as Record<string, string>
const gameVersion = versions.en
if (!gameVersion || versions['zh-CN'] !== gameVersion || versions['zh-TW'] !== gameVersion)
  throw Error('三服游戏版本不一致')
const outputs = new Map<
  string,
  {
    entries: [string, string][]
    _meta: {
      count: number
      tier: string
      locale: string
      gameVersion: string
      sources: { url: string; sha256: string }[]
    }
  }
>()
for (const group of ['passive', 'quest', 'npc', 'keyword'] as const) {
  const pages =
    group === 'passive'
      ? ['Keystone', 'Notable']
      : group === 'keyword'
        ? ['Keywords']
        : ['Quest', 'Act_1', 'Act_2', 'Act_3', 'Act_4', 'Act_5', 'Act_6']
  async function collect(lang: string) {
    const names: ReturnType<typeof parseNames> = new Map()
    const sources = []
    for (const page of pages) {
      if (group === 'npc' && page === 'Quest') continue
      const url = `https://poe2db.tw/${lang}/${page}`
      const { body, meta } = await fetchCached(`guide-${gameVersion}-${lang}-${page}`, url, {
        cacheDir: CACHE_DIR,
        offline: process.argv.includes('--offline'),
        today: new Date().toISOString().slice(0, 10),
        ua: USER_AGENT,
        ext: 'html',
        minIntervalMs: POE2DB_MIN_INTERVAL_MS,
      })
      const pageNames = parseNames(body, group, lang)
      if (meta.url !== url || meta.sha256 !== sha256(body) || pageNames.size < 10)
        throw Error(`名称列表异常 ${url}`)
      sources.push({ url, sha256: meta.sha256 })
      for (const [key, values] of pageNames) {
        const prior = names.get(key)
        if (prior) for (const value of values) prior.add(value)
        else names.set(key, values)
      }
    }
    return { names, sources }
  }
  const us = await collect('us')
  const cn = await collect('cn')
  const tw = group === 'passive' ? null : await collect('tw')
  const byLocale = [cn, ...(tw ? [tw] : [])].map((target) => ({
    target,
    names: new Map(alignNames(us.names, target.names)),
  }))
  for (const { target, names } of byLocale) {
    const entries = [...names].filter(([name]) => byLocale.every((item) => item.names.has(name)))
    const locale = target === cn ? 'zh-CN' : 'zh-TW'
    const file =
      group === 'passive'
        ? join(OVERRIDES_DIR, 'passive-list.zh-CN.json')
        : join(REPO_ROOT, `data/l10n/guide/${group}-names.${locale}.json`)
    const _meta = {
      tier: 'gray',
      locale,
      gameVersion,
      count: entries.length,
      sources: [...us.sources, ...target.sources],
    }
    outputs.set(file, { _meta, entries })
  }
}
for (const [file, result] of outputs) {
  if (result.entries.length < 10) throw Error(`可用名称过少 ${file}`)
}
for (const [file, result] of outputs) {
  console.log(file, result.entries.length)
  await writeJson(file, result)
}
