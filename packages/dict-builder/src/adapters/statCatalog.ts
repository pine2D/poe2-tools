import { isStatPlaceholder } from '../stat-signature.mjs'
import { buildStatsDict, type StatsBuildInput } from './trade2Stats'

export interface StatSnapshot {
  locale: string
  url: string
  sha256: string
  fetchedAt: string
  gameVersion: string
}

export const statKey = (text: string): string =>
  text
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/^\+(?=#)/, '')

/** 与构筑词典共用官方模板；只有源模板的 # 可以变化。 */
export function buildStatCatalog(
  input: Pick<StatsBuildInput, 'en' | 'target' | 'locale' | 'orderOverrides'> & {
    sources: StatSnapshot[]
  },
) {
  if (
    input.sources.length !== 2 ||
    !['en', input.locale].every((locale) => input.sources.some((s) => s.locale === locale)) ||
    input.sources.some(
      (s) =>
        !/^https:\/\//.test(s.url) ||
        !/^[a-f0-9]{64}$/.test(s.sha256) ||
        !s.fetchedAt ||
        !s.gameVersion,
    )
  )
    throw new Error('词缀需要完整的英文及目标语言独立快照')
  const fetchedAt =
    input.sources
      .map((s) => s.fetchedAt)
      .sort()
      .at(-1) ?? ''
  const { dict, audit } = buildStatsDict({
    ...input,
    preservePlaceholders: true,
    meta: { source: 'trade2', gameVersion: 'unknown', fetchedAt },
  })
  const entries = dict.entries
  const groups = new Map<string, typeof entries>()
  for (const entry of entries) {
    if (isStatPlaceholder(entry.en, entry.text)) continue
    const key = statKey(entry.en)
    groups.set(key, [...(groups.get(key) ?? []), entry])
  }
  const unresolved = [...groups]
    .filter(([, group]) => {
      const translations = group.filter((e) => e.text !== e.en)
      return new Set(translations.map((e) => e.text)).size > 1
    })
    .map(([en, group]) => ({ en, sourceIds: group.map((e) => e.id) }))
  return {
    _meta: {
      ...dict._meta,
      schemaVersion: 1,
      projection: 'source-placeholders',
      locale: input.locale,
      sources: input.sources,
      normalization:
        'fold whitespace; strip trade suffix; merge equal template/translation; preserve literal numbers',
    },
    entries,
    audit: {
      joined: audit.joined,
      missingInTarget: audit.missingInTarget,
      groupMismatch: audit.groupMismatch,
      ambiguousIds: audit.ambiguousIds,
      ambiguousTemplates: audit.ambiguousTemplates,
      placeholderMismatch: audit.placeholderMismatch,
      multiPlaceholder: audit.multiPlaceholderIds,
      untranslated: entries.filter((e) => e.en === e.text).map((e) => e.id),
      unresolved,
    },
  }
}
