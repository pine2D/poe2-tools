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

it('生命回复采用当前交易站的固定值，停用旧变量和旧措辞', () => {
  const en = (n: string) =>
    `Every 4 seconds, Recover 4 Life for every ${n} Life Recovery per second from Regeneration`
  expect(lexicon.resolveStat(en('17')).text).toBeNull()
  expect(
    lexicon.resolveStat('每隔 4 秒，恢复中每有 17 点每秒生命回复，为你回复 4 点生命', 'toEnglish')
      .text,
  ).toBeNull()
  const fixed = '每 4 秒，生命再生每秒每恢复 0.5 点生命，就恢复 4 点生命'
  expect(lexicon.resolveStat(en('0.5')).text).toBe(fixed)
  expect(lexicon.resolveStat(fixed, 'toEnglish').text).toBe(en('0.5'))
  expect(lexicon.resolveStat(fixed.replace('0.5', '17'), 'toEnglish').text).toBeNull()
})

it('扩展词缀保留三服来源快照并标出同文冲突', async () => {
  for (const locale of ['zh-CN', 'zh-TW']) {
    const catalog = JSON.parse(
      await readFile(path.join(root, `data/l10n/stats/${locale}.json`), 'utf8'),
    )
    // 同一 ID 出现了不同原句，即使另一个 ID 有同文，也不能按出现位置选译名。
    const blocked = new Set<string>(catalog.audit.ambiguousIds)
    expect(catalog.entries.some((e: { id: string }) => blocked.has(e.id))).toBe(false)
    if (locale === 'zh-TW') {
      expect(blocked.has('explicit.stat_3119172063')).toBe(true)
      expect(blocked.has('explicit.stat_588512487')).toBe(true)
    }
    expect(catalog._meta.projection).toBe('source-placeholders')
    expect(catalog._meta.retained).toBeUndefined()
    expect(catalog.entries).toHaveLength(catalog.audit.joined)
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
      ambiguousIds: catalog.audit.ambiguousIds.length,
      missingInTarget: catalog.audit.missingInTarget,
      groupMismatch: catalog.audit.groupMismatch,
      placeholderMismatch: catalog.audit.placeholderMismatch,
      untranslated: catalog.audit.untranslated.length,
      unresolved: catalog.audit.unresolved.length,
    }).toEqual(
      locale === 'zh-CN'
        ? {
            joined: 4431,
            ambiguousIds: 76,
            missingInTarget: 700,
            groupMismatch: 0,
            placeholderMismatch: [],
            untranslated: 1,
            unresolved: 4,
          }
        : {
            joined: 4429,
            ambiguousIds: 80,
            missingInTarget: 2409,
            groupMismatch: 0,
            placeholderMismatch: [],
            untranslated: 7,
            unresolved: 6,
          },
    )
  }
})

it('逐项核对简体原模板，歧义只保留候选，固定条件不能变化', () => {
  const source = terms.filter(
    (term) => term.domain === 'stat' && !term.inputOnly && !term.displayOnly,
  )
  // 去掉三条占位。
  expect(source).toHaveLength(4431 - 3)
  const ambiguous = new Set<string>()
  const missing: unknown[] = []
  const overmatched: string[] = []
  for (const term of source) {
    const result = lexicon.resolveStat(term.en)
    if (result.status === 'ambiguous') {
      expect(result.text).toBeNull()
      ambiguous.add(term.en)
    } else if (result.status !== 'translated') missing.push({ en: term.en, status: result.status })
    const changed = term.en.replace(/\d+(?:\.\d+)?/, (number) => String(Number(number) + 913))
    if (
      changed !== term.en &&
      lexicon.resolveStat(changed).candidates.some((c) => c.term.id === term.id)
    )
      overmatched.push(term.en)
  }
  expect(ambiguous).toEqual(
    new Set([
      '# to all Attributes',
      '#% increased Spirit',
      'Has # Charm Slot',
      '#% increased Armour, Evasion and Energy Shield',
    ]),
  )
  expect(missing).toEqual([])
  expect(overmatched).toEqual([])
}, 120_000)

it('所有简繁原模板的正确反向候选仍在，歧义不能静默变成错误的唯一译文', () => {
  const source = terms.filter((term) => term.domain === 'stat' && !term.displayOnly)
  expect(source).toHaveLength(4431 + 4429 - 3 - 3)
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

it('不混入手写展示句或无来源的变体', () => {
  expect(
    terms.filter((term) => term.domain === 'stat' && (term.displayOnly || !term.sourceId)),
  ).toEqual([])
})

it.each(corpus.cases)('冻结句式：$kind', ({ en, zh }) => {
  expect(lexicon.translate(en, 'stat')).toBe(zh)
  if (zh !== null && !zh.includes('#')) {
    const result = lexicon.resolveStat(zh, 'toEnglish')
    expect(result.candidates.some((c) => c.text.toLowerCase() === en.toLowerCase())).toBe(true)
  }
})
