import type { StatEntry } from '@poe2-tools/build-core'
import { createGameLexicon } from '@poe2-tools/l10n-core'
import { guideStatEntries } from './stat-signature.mjs'

// 按攻略实际投影回放，不套用仅 CoE 页面使用的 preferred 裁决。
function matcher(entries: readonly StatEntry[]) {
  return createGameLexicon(
    guideStatEntries(entries).map(({ id, en, text, order }, i) => ({
      id: `${id}:${i}`,
      sourceId: id,
      domain: 'stat',
      en,
      zh: text,
      source: 'trade2',
      version: 'unknown',
      ...(order ? { order } : {}),
    })),
  )
}

export function statSamples(tables: readonly (readonly StatEntry[])[]) {
  const samples = new Set<string>()
  for (const table of tables)
    for (const entry of table) {
      // 不同占位符用不同数字，才能看出重排错误。原有字面数字一律保留。
      let n = 17
      samples.add(entry.en.replaceAll('#', () => String(n++)))
    }
  return [...samples]
}

export function compareStatCoverage(
  previous: readonly StatEntry[],
  next: readonly StatEntry[],
  samples: readonly string[],
) {
  const before = matcher(previous)
  const after = matcher(next)
  const added: string[] = [],
    addedWithLatinWords: string[] = [],
    lost: string[] = [],
    changed: string[] = []
  for (const sample of samples) {
    const a = before.resolveStat(sample)
    const b = after.resolveStat(sample)
    if (a.status !== 'translated') {
      if (b.status === 'translated') {
        added.push(sample)
        // 只作复核提示，专名和上游未译词均保留原文。
        if (/[A-Za-z]{2}/.test(b.text ?? '')) addedWithLatinWords.push(sample)
      }
    } else if (b.status !== 'translated') lost.push(sample)
    else if (a.text !== b.text) changed.push(sample)
  }
  return { added, addedWithLatinWords, lost, changed }
}
