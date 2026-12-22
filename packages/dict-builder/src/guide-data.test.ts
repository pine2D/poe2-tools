import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  buildDictIndex,
  describeBuild,
  parseDictBundle,
  translateBuild,
} from '@poe2-tools/build-core'
import { expect, it } from 'vitest'
import { REPO_ROOT } from './config'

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

it('发布词缀不含占位', () => {
  for (const locale of ['zh-CN', 'zh-TW'])
    expect(JSON.stringify(table(`dict/${locale}/stats.json`).entries)).not.toMatch(
      /\bDNT\b|UNUSED Placeholder/,
    )
})
it('配置词缀只用于整句。天赋没有独立官方标题时只保留英文索引', () => {
  for (const locale of ['zh-CN', 'zh-TW']) {
    const data = table(`dict/${locale}/passives.json`)
    expect(data.entries).toEqual({})
    expect(data.originals.strength16).toBe('Attribute')
    expect(Object.keys(data.originals)).toHaveLength(5421)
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
  const result = parseDictBundle(raw, locale)
  if (!result.ok) throw Error(result.error)
  const index = buildDictIndex(result.bundle)
  const example = {
    name: 'Example',
    ascendancy: 'Sorceress3',
    passives: ['strength16'],
    skills: ['SkillGemAnchorDrop'],
    inventory_slots: [{ inventory_id: 'Charm1', additional_text: '1. 20% increased Charges' }],
  }
  const model = describeBuild(example, index)
  expect(model.passives).toEqual([{ id: 'strength16', en: 'Attribute', text: null }])
  expect(model.skills[0]).toMatchObject({ en: 'Anchor Drop', text: null })
  expect(model.slots[0]?.label).toBe('Charm')
  expect(model.ascendancy?.text).toBe('Disciple of Varashta')
  expect(translateBuild(example, index).build).toEqual(example)
  for (const name of ['classes', 'ascendancies', 'inventories'])
    expect(
      Object.values(raw[name].entries).every((v) => typeof v === 'string' && !/[一-龥]/.test(v)),
    ).toBe(true)
  const meta = table(`${dir}meta.json`)
  for (const lang of ['en', locale]) {
    const source = meta.sources.find((s: { name: string }) => s.name === `trade2-${lang}-items`)
    expect(source.url).toMatch(/\/api\/trade2\/data\/items$/)
    expect(source.sha256).toMatch(/^[0-9a-f]{64}$/)
  }
})
