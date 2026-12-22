import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { parsePassiveNodes } from './adapters/passives'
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

it('国服补齐 1.0 重要天赋，网站发布的词缀没有占位文本', () => {
  const nodes = table('dict/zh-CN/passives.json').entries
  for (const id of [
    'duelist30',
    'duelist33',
    'duelist36',
    'duelist39',
    'mana_leech19',
    'warcries49',
  ])
    expect(nodes[id]?.text, id).toMatch(/[一-龥]/)
  for (const locale of ['zh-CN', 'zh-TW'])
    expect(JSON.stringify(table(`dict/${locale}/stats.json`).entries)).not.toMatch(
      /\bDNT\b|UNUSED Placeholder/,
    )
  expect(table('dict/zh-TW/gems.json').entries.SupportGemInterludeThree.text).not.toBe(
    '痕跡強度 II',
  )
})

it('国服节点补名在构建后仍按 ID 区分，重复小天赋保留英文全名', () => {
  const { entries, _meta } = table('dict/zh-CN/passives.json')
  const snapshot = parsePassiveNodes(
    table('dict/_overrides/passive-nodes.zh-CN.json'),
    _meta.gameVersion,
  )
  expect(snapshot.size).toBe(69)
  for (const { id, en, text } of snapshot.values()) expect(entries[id], id).toEqual({ en, text })
  expect(entries.AscendancyHuntress2Small8).toEqual({ en: 'Spirit', text: '精魂' })
  expect(entries.AscendancyMercenary1Small1).toEqual({ en: 'Spirit', text: '精神' })
  expect(entries.AscendancyHuntress3Small5.text).toBe('生命回复速度')
  expect(entries.AscendancyMonk3Small8.text).toBe('额外混沌伤害')
  for (const id of ['shadow_stealth42', 'shadow_impale24'])
    expect(entries[id]).toEqual({ en: 'Shade Duration', text: '幽影持续时间' })
  expect(entries.armour43.en).toBe('Armour and  Applies to Lightning Damage')
  expect(entries.oracle_flat_lightning1).toEqual({
    en: 'Attack Added Lighting Damage',
    text: '攻击附加闪电伤害',
  })
})

it('普通天赋沿用同名同效果的升华译名，标题与效果有出入时保留标题含义', () => {
  const { entries } = table('dict/zh-CN/passives.json')
  expect(entries.slaying4?.en).toBe('Life and Mana on Kill')
  expect(entries.slaying4).toEqual(entries.AscendancyShadow1Small2_)
  expect(entries.projectiles49).toEqual({
    en: 'Physical Damage and Ailment Chance',
    text: '物理伤害和异常状态几率',
  })
  // placeholder2 是有名称和效果的有效节点，不能只凭 ID 判断为占位。
  expect(entries.placeholder2).toEqual({
    en: 'Spell and Attack Damage',
    text: '法术伤害和攻击伤害',
  })
  expect(entries.Sprint7.text).toBe('疾跑时的闪避值和移动速度')
  expect(entries.life_costs5.text).toBe('法术魔力消耗转为生命消耗')
  expect(entries.life_costs7.text).toBe('消耗生命的法术伤害')
})
