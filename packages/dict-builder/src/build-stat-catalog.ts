// 扩展专用词缀快照。网络仍只经 cache.ts；不更新旧 .build、天赋、宝石和制作目录。
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { templateKey } from '@poe2-tools/build-core'
import { buildStatCatalog, type StatSnapshot } from './adapters/statCatalog'
import { parseTrade2Stats } from './adapters/trade2Stats'
import { fetchCached } from './cache'
import { CACHE_DIR, LOCALES, REPO_ROOT, trade2Url, USER_AGENT } from './config'
import { compareStatCoverage, statSamples } from './stat-replay'
import { sha256 } from './util/json'

export async function buildStatCatalogs(
  options: { root?: string; cacheDir?: string; offline?: boolean; today?: string } = {},
) {
  const root = options.root ?? REPO_ROOT
  const cacheDir = options.cacheDir ?? CACHE_DIR
  const today = options.today ?? new Date().toISOString().slice(0, 10)
  const read = async (path: string) => JSON.parse(await readFile(join(root, path), 'utf8'))
  const order = await read('data/dict/_overrides/stat-order.json')
  const snapshots = new Map<string, StatSnapshot>()
  async function fetchRealm(locale: 'en' | 'zh-CN' | 'zh-TW') {
    const url = trade2Url(locale, 'stats')
    const result = await fetchCached(`trade2-${locale}-stats`, url, {
      cacheDir,
      today,
      offline: options.offline ?? false,
      ua: USER_AGENT,
      minIntervalMs: 1500,
    })
    if (result.meta.url !== url || result.meta.sha256 !== sha256(result.body))
      throw Error(`${locale} 交易站词缀缓存不匹配`)
    snapshots.set(locale, {
      locale,
      url,
      sha256: result.meta.sha256,
      fetchedAt: result.meta.fetchedAt,
      // 静态端点无游戏版本字段；不能把抓取日期或 CoE 的内容版本当作三服版本。
      gameVersion: 'unknown',
    })
    return parseTrade2Stats(JSON.parse(result.body))
  }
  const en = await fetchRealm('en')
  const output = join(root, 'data/l10n/stats')
  await mkdir(output, { recursive: true })
  const plans = []
  for (const locale of LOCALES) {
    const target = await fetchRealm(locale)
    const sources = [snapshots.get('en'), snapshots.get(locale)].filter(
      (s): s is StatSnapshot => s !== undefined,
    )
    const catalog = buildStatCatalog({
      en,
      target,
      locale,
      sources,
      orderOverrides: order.entries[locale],
    })
    const file = join(output, `${locale}.json`)
    const old = await readFile(file, 'utf8').catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return null
      throw err
    })
    const previous = old === null ? [] : (JSON.parse(old).entries as typeof catalog.entries)
    plans.push({ locale, previous, catalog, file })
  }
  // 先比较双服，再落盘。台服检查失败时不能留下半套更新。
  const samples = statSamples(plans.flatMap((p) => [p.previous, p.catalog.entries]))
  const failures = []
  for (const { locale, previous, catalog } of plans) {
    const { added, addedWithLatinWords, lost, changed } = compareStatCoverage(
      previous,
      catalog.entries,
      samples,
    )
    console.log(
      locale,
      catalog.entries.length,
      '条词缀，回放',
      samples.length,
      '条，新增命中',
      added.length,
      '其中译文含连续英文字母',
      addedWithLatinWords.length,
      '改译',
      changed.length,
      '丢失',
      lost.length,
      '未裁决',
      catalog.audit.unresolved.length,
    )
    if (changed.length) console.log('改译样例', changed.slice(0, 5))
    // 旧表里按顺序选中的歧义 ID 必须撤回，其他样本仍受原有回放门禁保护。
    const ambiguous = new Set(catalog.audit.ambiguousTemplates)
    const removed = new Set(statSamples([previous.filter((e) => ambiguous.has(templateKey(e.en)))]))
    const unexpected = lost.filter((sample) => !removed.has(sample))
    if (unexpected.length)
      failures.push(
        `${locale} 漏译 ${unexpected.length} 条，如 ${unexpected.slice(0, 5).join('、')}`,
      )
  }
  if (failures.length) throw Error(`词缀未更新，请核对来源。\n${failures.join('\n')}`)
  for (const { file, catalog } of plans) {
    await writeFile(file, `${JSON.stringify(catalog, null, 2)}\n`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildStatCatalogs({ offline: process.argv.includes('--offline') }).catch((error: unknown) => {
    console.error(error)
    process.exitCode = 1
  })
}
