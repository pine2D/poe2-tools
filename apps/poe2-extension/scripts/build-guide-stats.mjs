import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { guideStatEntries, statTerm, validateStatSource } from './stat-source.mjs'

const RULE_VERSION = 'guide-stats-v1'
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

export async function buildGuideStats(root, output, locale = 'zh-CN') {
  const source = `data/l10n/stats/${locale}.json`
  const bytes = await readFile(path.join(root, source))
  const data = JSON.parse(bytes.toString())
  validateStatSource(data, locale)
  const terms = guideStatEntries(data.entries).map((stat) =>
    statTerm(stat, source, data._meta.gameVersion),
  )
  const sources = [
    {
      path: source,
      sha256: sha(bytes),
      tier: data._meta.tier,
      source: data._meta.source,
      version: data._meta.gameVersion,
      snapshots: data._meta.sources,
    },
  ]
  const hash = sha(
    JSON.stringify({ ruleVersion: RULE_VERSION, terms, snapshots: data._meta.sources }),
  ).slice(0, 16)
  const result = {
    schemaVersion: 1,
    locale,
    purpose: 'guide-stat',
    ruleVersion: RULE_VERSION,
    hash,
    terms,
    sources,
  }
  await mkdir(path.dirname(output), { recursive: true })
  await writeFile(output, `${JSON.stringify(result)}\n`)
  return result
}
