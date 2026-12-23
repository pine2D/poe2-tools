import { normalizeNumbers, templateKey } from '../text/numbers'
import type { DictBundle, Locale, NamedEntry, StatEntry } from './types'

export interface DictIndex {
  locale: Locale
  statsByKey: Map<string, StatEntry[]>
  bases: Map<string, string>
  uniques: Map<string, string>
  gemOriginals: Map<string, string>
  passiveOriginals: Map<string, string>
  gems: Map<string, NamedEntry>
  grantedGems: Map<string, NamedEntry>
  passives: Map<string, NamedEntry>
  ascendancies: Map<string, string>
  inventories: Map<string, string>
  classes: Map<string, string>
}

function toMap<T>(record: Record<string, T> | undefined): Map<string, T> {
  return new Map(Object.entries(record ?? {}))
}

export function buildDictIndex(bundle: DictBundle): DictIndex {
  const statsByKey = new Map<string, StatEntry[]>()
  for (const entry of bundle.stats?.entries ?? []) {
    const key = templateKey(normalizeNumbers(entry.en).template)
    const candidates = statsByKey.get(key) ?? []
    candidates.push(entry)
    statsByKey.set(key, candidates)
  }
  return {
    locale: bundle.locale,
    statsByKey,
    bases: toMap(bundle.items?.bases),
    uniques: toMap(bundle.items?.uniques),
    gemOriginals: toMap(bundle.gems?.originals),
    passiveOriginals: toMap(bundle.passives?.originals),
    gems: toMap(bundle.gems?.entries),
    grantedGems: toMap(bundle.locale === 'zh-TW' ? bundle.grantedGems?.entries : undefined),
    passives: toMap(bundle.passives?.entries),
    ascendancies: toMap(bundle.ascendancies?.entries),
    inventories: toMap(bundle.inventories?.entries),
    classes: toMap(bundle.classes?.entries),
  }
}
