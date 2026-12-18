import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createGameLexicon, type GameLexicon, type Term } from '@poe2-tools/l10n-core'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { buildDictionary } from '../scripts/build-dictionary.mjs'
import corpus from './fixtures/stat-corpus.json'

let folder: string
let terms: Term[]
let lexicon: GameLexicon
const root = path.resolve(import.meta.dirname, '../../..')
beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'coe-stat-coverage-'))
  terms = (await buildDictionary(root, path.join(folder, 'dictionary.json'))).terms
  lexicon = createGameLexicon(terms)
})
afterAll(async () => {
  if (folder) await rm(folder, { recursive: true, force: true })
})

it('扩展词缀来源与旧 .build 投影分离，并保留三服快照和裁决', async () => {
  for (const locale of ['zh-CN', 'zh-TW']) {
    const catalog = JSON.parse(
      await readFile(path.join(root, `data/l10n/stats/${locale}.json`), 'utf8'),
    )
    expect(catalog._meta.projection).toBe('source-placeholders')
    expect(catalog.audit.retained).toEqual(['explicit.stat_175767143'])
    expect(catalog._meta.retained).toEqual({
      source: '_overrides/recovery-stat.json',
      ids: catalog.audit.retained,
    })
    expect(catalog.entries).toHaveLength(catalog.audit.joined + catalog.audit.retained.length)
    expect(catalog._meta.count).toBe(catalog.entries.length)
    // 从原始快照逐项核对排除范围，不能把正常词缀的丢失藏在总数里。
    const projected = new Set(
      terms
        .filter((t) => t.domain === 'stat' && t.source === `data/l10n/stats/${locale}.json`)
        .map((t) => JSON.stringify([t.sourceId, t.en])),
    )
    const excluded = catalog.entries.filter(
      (e: { id: string; en: string }) => !projected.has(JSON.stringify([e.id, e.en])),
    )
    expect(excluded.map((e: { id: string }) => e.id).sort()).toEqual([
      ...(locale === 'zh-CN'
        ? [
            'enchant.stat_2954116742|15435',
            'enchant.stat_2954116742|32979',
            'enchant.stat_2954116742|53237',
            'enchant.stat_2954116742|53600',
          ]
        : []),
      'explicit.stat_3614871769',
      'sanctum.sanctum_effect_16773',
      'skill.poison_coating',
    ])
    for (const e of excluded) expect(e.en === 'Has UNUSED' || /\bDNT\b/.test(e.text)).toBe(true)
    expect(catalog._meta.sources.map((s: { locale: string }) => s.locale)).toEqual(['en', locale])
    expect(
      catalog._meta.sources.every(
        (s: { sha256: string; fetchedAt: string }) =>
          /^[a-f0-9]{64}$/.test(s.sha256) && !!s.fetchedAt,
      ),
    ).toBe(true)
    expect({
      joined: catalog.audit.joined,
      missingInTarget: catalog.audit.missingInTarget,
      groupMismatch: catalog.audit.groupMismatch,
      placeholderMismatch: catalog.audit.placeholderMismatch,
      untranslated: catalog.audit.untranslated.length,
      unresolved: catalog.audit.unresolved.length,
    }).toEqual(
      locale === 'zh-CN'
        ? {
            joined: 4491,
            missingInTarget: 730,
            groupMismatch: 0,
            placeholderMismatch: [],
            untranslated: 2,
            unresolved: 0,
          }
        : {
            joined: 4506,
            missingInTarget: 2453,
            groupMismatch: 0,
            placeholderMismatch: [],
            untranslated: 7,
            unresolved: 7,
          },
    )
  }
})

it('简体有效模板均能生成译文，固定条件不会被当成同一模板的变量', () => {
  const source = terms.filter(
    (term) => term.domain === 'stat' && !term.inputOnly && !term.displayOnly,
  )
  // 简中排除六条 DNT 和一条 Has UNUSED，保留两条既有兼容词条。
  expect(source).toHaveLength(4494 - 7)
  const missing: unknown[] = []
  const overmatched: string[] = []
  for (const term of source) {
    const result = lexicon.resolveStat(term.en)
    if (term.en === term.zh) {
      expect(term.sourceId).toBe('explicit.stat_2321178454')
      expect(result.status).toBe('source-untranslated')
    } else if (result.status !== 'translated') missing.push({ en: term.en, status: result.status })
    const changed = term.en.replace(/\d+(?:\.\d+)?/, (number) => String(Number(number) + 913))
    if (
      changed !== term.en &&
      lexicon.resolveStat(changed).candidates.some((c) => c.term.id === term.id)
    )
      overmatched.push(term.en)
  }
  expect(missing).toEqual([])
  expect(overmatched).toEqual([])
}, 120_000)

it('所有简繁原模板的正确反向候选仍在，歧义不能静默变成错误的唯一译文', () => {
  const source = terms.filter((term) => term.domain === 'stat' && !term.displayOnly)
  expect(source).toHaveLength(9001 - 7 - 3)
  const failures: unknown[] = []
  const values = [13, 29, 47, 61, 83, 97, 113, 131]
  for (const term of source) {
    let index = 0
    const english = term.en.replace(/#/g, () => String(values[index++]))
    index = 0
    const chinese = term.zh.replace(/#/g, () => {
      const i = term.order?.[index] ?? index
      index++
      return String(values[i])
    })
    const expected =
      term.sourceId === 'rune.stat_226999623'
        ? english.replace(' for 13 second on ', ' for 13 seconds on ')
        : english
    const result = lexicon.resolveStat(chinese, 'toEnglish')
    if (
      !result.candidates.some((c) => c.text.toLowerCase() === expected.toLowerCase()) ||
      (result.text !== null && result.text.toLowerCase() !== expected.toLowerCase())
    )
      failures.push({ en: expected, zh: chinese, status: result.status, actual: result.text })
  }
  expect(failures).toEqual([])
}, 120_000)

it('人工展示词条独立计数，不混入官方源模板与反向覆盖分母', () => {
  const display = terms.filter((term) => term.domain === 'stat' && term.displayOnly)
  expect(display).toHaveLength(4)
  for (const term of display) {
    expect(term.inputOnly).not.toBe(true)
    expect(term.sourceId).toBeUndefined()
    expect(lexicon.resolveStat(term.en).text).toBe(term.zh)
    expect(lexicon.resolveStat(term.zh, 'toEnglish').candidates).toEqual([])
  }
})

it.each(corpus.cases)('冻结句式：$kind', ({ en, zh }) => {
  expect(lexicon.translate(en, 'stat')).toBe(zh)
  if (zh !== null && !zh.includes('#')) {
    const result = lexicon.resolveStat(zh, 'toEnglish')
    expect(result.candidates.some((c) => c.text.toLowerCase() === en.toLowerCase())).toBe(true)
  }
})
