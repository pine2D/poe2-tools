import { templateKey } from '../text/numbers'
import type { DictBundle, Locale, NamedEntry, StatEntry } from './types'

export interface DictIndex {
  locale: Locale
  statsByKey: Map<string, StatEntry>
  ambiguousStatKeys: Set<string>
  bases: Map<string, string>
  uniques: Map<string, string>
  gems: Map<string, NamedEntry>
  passives: Map<string, NamedEntry>
  ascendancies: Map<string, string>
  inventories: Map<string, string>
  classes: Map<string, string>
}

function toMap<T>(record: Record<string, T> | undefined): Map<string, T> {
  return new Map(Object.entries(record ?? {}))
}

export function buildDictIndex(bundle: DictBundle): DictIndex {
  const statsByKey = new Map<string, StatEntry>()
  const ambiguousStatKeys = new Set<string>()
  for (const entry of bundle.stats?.entries ?? []) {
    const key = templateKey(entry.en)
    // 1.0 两种 Has 译名已由双服词典明确裁决，复数范围同样使用带数量单位的词条。
    if (
      key === 'has # charm slot' &&
      entry.id === 'explicit.stat_2582079000' &&
      statsByKey.get(key)?.id === 'explicit.stat_1416292992'
    )
      continue
    if (statsByKey.has(key)) ambiguousStatKeys.add(key)
    else statsByKey.set(key, entry)
  }
  return {
    locale: bundle.locale,
    statsByKey,
    ambiguousStatKeys,
    bases: toMap(bundle.items?.bases),
    uniques: toMap(bundle.items?.uniques),
    gems: toMap(bundle.gems?.entries),
    passives: toMap(bundle.passives?.entries),
    ascendancies: toMap(bundle.ascendancies?.entries),
    inventories: toMap(bundle.inventories?.entries),
    classes: toMap(bundle.classes?.entries),
  }
}
