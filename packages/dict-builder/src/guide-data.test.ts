import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  buildDictIndex,
  describeBuild,
  parseDictBundle,
  type StatEntry,
  templateKey,
  translateBuild,
} from '@poe2-tools/build-core'
import { expect, it } from 'vitest'
import { REPO_ROOT } from './config'
import { isStatPlaceholder } from './stat-signature.mjs'

function table(file: string) {
  return JSON.parse(readFileSync(resolve(REPO_ROOT, 'data', file), 'utf8'))
}

it('两服攻略地名包含第五、六章，且记录双语来源', () => {
  for (const locale of ['zh-CN', 'zh-TW']) {
    const data = table(`l10n/guide/quest-names.${locale}.json`)
    const names = new Map(data.entries)
    for (const area of [
      'Oriath Harbour',
      'Slums of Theopolis',
      'Corrupted Expanse',
      'Domain of the Beast',
    ])
      expect(names.get(area)).toMatch(/[一-龥]/)
    for (const act of ['Act_5', 'Act_6'])
      expect(
        data._meta.sources.filter((s: { url: string }) => s.url.endsWith(`/${act}`)),
      ).toHaveLength(2)
  }
})

it('人物候选快照的链接去重并排除占位', () => {
  for (const locale of ['zh-CN', 'zh-TW']) {
    const npc = table(`l10n/guide/npc-names.${locale}.json`)
    const names = new Map(npc.entries)
    expect(names.size).toBe(npc._meta.count)
    for (const name of ['Una', 'Renly', 'Finn', 'The Hooded One', 'Doryani', 'Servi', 'Oswald'])
      expect(names.get(name), name).toMatch(/[一-龥]/)
    expect(JSON.stringify(npc.entries)).not.toMatch(/DNT|UNUSED/)
  }
})

it('构筑和扩展的词缀来自同批响应，剔除占位后逐项一致，冲突模板不回流', () => {
  for (const locale of ['zh-CN', 'zh-TW']) {
    const meta = table(`dict/${locale}/meta.json`)
    const stats = table(`dict/${locale}/stats.json`)
    const catalog = table(`l10n/stats/${locale}.json`)
    for (const { locale: realm, url, sha256, fetchedAt } of catalog._meta.sources)
      expect(meta.sources).toContainEqual(
        expect.objectContaining({ name: `trade2-${realm}-stats`, url, sha256, fetchedAt }),
      )
    expect(catalog.audit.ambiguousIds).toEqual(meta.audit.stats.ambiguousIds)
    expect(catalog.audit.ambiguousTemplates).toEqual(meta.audit.stats.ambiguousTemplates)
    const blocked = new Set(catalog.audit.ambiguousTemplates)
    expect(catalog.entries.filter((e: StatEntry) => blocked.has(templateKey(e.en)))).toEqual([])
    expect(stats.entries).toEqual(
      catalog.entries.filter((e: StatEntry) => !isStatPlaceholder(e.en, e.text)),
    )
    expect(JSON.stringify(stats.entries)).not.toMatch(/\bDNT\b|UNUSED Placeholder/)
  }
})
it('两服天赋只收录本服主树标题，缺译保留英文，配置词缀只用于整句', () => {
  for (const locale of ['zh-CN', 'zh-TW']) {
    const data = table(`dict/${locale}/passives.json`)
    const meta = table(`dict/${locale}/meta.json`)
    const nodes = table(`dict/_sources/passives.${locale}.json`).entries
    const ids = Object.values(nodes as Record<string, [string, string, string | null]>).map(
      ([id]) => id,
    )
    const total = meta.audit.passives.exact + meta.audit.passives.formatted
    expect(Object.keys(data.entries)).toHaveLength(total)
    expect(new Set([...Object.keys(data.entries), ...Object.keys(data.originals)])).toEqual(
      new Set(ids),
    )
    expect(Object.keys(data.originals)).toHaveLength(ids.length - total)
    expect(data._meta.count).toBe(total)
    expect(meta.counts.passives).toBe(total)
    expect(meta.audit.passives).toMatchObject({ joined: total, untranslated: ids.length - total })
    expect(JSON.stringify(data.entries)).not.toMatch(/占位|佔位|\[DNT/)
    expect(meta.sources).toContainEqual(
      expect.objectContaining({ name: `passive-titles-${locale}` }),
    )
    expect(
      table(`dict/${locale}/stats.json`).entries.some((e: { en: string }) =>
        e.en.startsWith('Allocates '),
      ),
    ).toBe(true)
  }
})

it.each(['zh-CN', 'zh-TW'] as const)('%s 真实构筑预览和导出保留缺译原文及游戏 ID', (locale) => {
  const dir = `dict/${locale}/`
  const raw = Object.fromEntries(
    ['items', 'gems', 'stats', 'passives', 'ascendancies', 'classes', 'inventories'].map((k) => [
      k,
      table(`${dir + k}.json`),
    ]),
  )
  if (locale === 'zh-TW') raw.grantedGems = table(`${dir}grantedGems.json`)
  const result = parseDictBundle(raw, locale)
  if (!result.ok) throw Error(result.error)
  const index = buildDictIndex(result.bundle)
  const example = {
    name: 'Example',
    ascendancy: 'Sorceress3',
    passives: ['strength16', 'area_of_effect1', 'AscendancyMonk1Small4', 'duelist22'],
    skills: ['SkillGemAnchorDrop', 'SkillGemFireball'],
    inventory_slots: [{ inventory_id: 'Charm1', additional_text: '1. 20% increased Charges' }],
  }
  const model = describeBuild(example, index)
  expect(model.passives.map((p) => p.text)).toEqual(
    locale === 'zh-CN'
      ? ['属性', '效果范围', '效果区域', null]
      : ['能力', '影響範圍', '範圍效果', '存在範圍內有埋藏之刃時的傷害'],
  )
  expect(model.passives[3]?.en).toBe('Damage while Buried Blade in Presence')
  expect(model.skills[0]).toMatchObject({ en: 'Anchor Drop', text: null })
  expect(model.skills[1]).toMatchObject({ en: 'Fireball', text: null })
  expect(model.slots[0]?.label).toBe('Charm')
  expect(model.ascendancy?.text).toBe('Disciple of Varashta')
  expect(translateBuild(example, index).build).toEqual(example)
  for (const name of ['classes', 'ascendancies', 'inventories'])
    expect(
      Object.values(raw[name].entries).every((v) => typeof v === 'string' && !/[一-龥]/.test(v)),
    ).toBe(true)
  const meta = table(`${dir}meta.json`)
  const itemSources = meta.sources.filter((s: { name: string }) => s.name.endsWith('-items'))
  expect(itemSources).toMatchObject([
    {
      name: 'trade2-en-items',
      url: expect.stringMatching(/\/api\/trade2\/data\/items$/),
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    },
  ])
  expect(raw.items.bases).toEqual({})
  expect(raw.items.uniques).toEqual({})
  expect(raw.gems.entries).toEqual({})
  // 对照台服主树 7979 的直接授予和 15622 的 effect 53147。普通同名宝石没有授权配对。
  const grants = {
    name: 'Grant',
    description: 'Leylines',
    passives: ['AscendancyHuntress1Notable6'],
    skills: [
      'Metadata/Items/Gem/SkillGemAscendancyInfuseWeapon',
      { id: 'Metadata/Items/Gem/SkillGemAscendancyLeylines', additional_text: 'Elemental Surge' },
      'Metadata/Items/Gems/SkillGemLeylines',
      'SkillGemAscendancyLeylines',
      'Metadata/Items/Gems/SkillGemAscendancyLeylines',
    ],
  }
  const view = describeBuild(grants, index)
  expect(view.skills.map((s) => s.en)).toEqual(['Elemental Surge', ...Array(4).fill('Leylines')])
  expect(view.skills.map((s) => s.text)).toEqual(
    locale === 'zh-TW' ? ['元素波動', '地脈', null, null, null] : Array(5).fill(null),
  )
  expect(translateBuild(grants, index).build).toEqual(grants)
  if (locale === 'zh-TW') {
    expect(view.passives[0]?.text).toBe('元素湧動')
    expect(meta.audit.passives).toMatchObject({ grantRows: 92, grantedGems: 90 })
    expect(Object.keys(raw.grantedGems.entries)).toHaveLength(90)
    expect(parseDictBundle({ grantedGems: raw.grantedGems }, 'zh-CN').ok).toBe(false)
    const off = buildDictIndex({ locale, gems: raw.gems })
    expect(describeBuild(grants, off).skills.map((s) => s.text)).toEqual(Array(5).fill(null))
  } else expect(index.grantedGems.size).toBe(0)
  const original = {
    name: 'Example',
    inventory_slots: [
      {
        inventory_id: 'Ring1',
        unique_name: 'Windripper',
        additional_text: 'Sapphire Ring\nWindripper\nFireball',
      },
    ],
  }
  expect(translateBuild(original, index).build).toEqual(original)
})

it('同一台服 ID 有两种官方原句时，构筑备注保留英文', () => {
  const raw = { stats: table('dict/zh-TW/stats.json') }
  const parsed = parseDictBundle(raw, 'zh-TW')
  if (!parsed.ok) throw Error(parsed.error)
  const input = {
    name: 'Example',
    inventory_slots: [
      {
        inventory_id: 'Charm1',
        additional_text:
          '1. 10% increased Quantity of Items dropped by Map Bosses\n2. Map has 1 additional random Modifier\n3. 20% increased Gold found in this Area',
      },
    ],
  }
  const out = translateBuild(input, buildDictIndex(parsed.bundle))
  expect(out.build).toEqual(input)
  expect(out.report.modCandidates).toBe(3)
})
