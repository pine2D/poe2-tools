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

it('两服任务人物各自对齐，称号和简称只给人物标记使用', () => {
  for (const locale of ['zh-CN', 'zh-TW']) {
    const npc = table(`l10n/guide/npc-names.${locale}.json`)
    const names = new Map(npc.entries)
    const manual = new Map(table(`l10n/guide/reader-names.${locale}.json`).entries)
    expect(names.size).toBe(npc._meta.count)
    expect(names.get('Zarka')).toBe(locale === 'zh-CN' ? '扎卡' : '札卡')
    expect(manual.get('npc:Alva')).toBe(locale === 'zh-CN' ? '阿尔瓦' : '艾瓦')
    for (const name of ['Una', 'Renly', 'Finn', 'The Hooded One', 'Doryani', 'Servi', 'Oswald'])
      expect(names.get(name), name).toMatch(/[一-龥]/)
    expect(JSON.stringify(npc.entries)).not.toMatch(/DNT|UNUSED/)
  }
})

it('台服宝石说明保留新版的触发条件和限制', () => {
  const details: [string, string][] = table('l10n/guide/gem-details.zh-TW.json').entries
  const conditions: [string, number, RegExp][] = [
    ['Returning Projectiles cannot be copied', 2, /迴旋中的投射物無法被複製/],
    ['Non-Returning Projectiles', 1, /未在迴旋/],
    ['shortly after you Block a Hit', 1, /格擋.*短時間內.*鬆開/],
    ['you or your Meta Minions', 3, /你或你的主要召喚物/],
    ['prolong the Skill use', 1, /延長.*更大.*更多次/],
    ['subsequent Attacks you use or Trigger', 1, /使用或觸發/],
    ['ride into battle on the Liberator', 1, /撞上障礙物時引爆/],
  ]
  for (const [part, count, expected] of conditions) {
    const matches = details.filter(([body]) => body.includes(part))
    expect(matches, part).toHaveLength(count)
    for (const [, text] of matches) expect(text).toMatch(expected)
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
  const tw = table('dict/zh-TW/gems.json').entries
  expect(tw.SupportGemInterludeThree.text).toBe('痕跡強度 III')
  expect(tw.SkillGemCloakOfDarkness.text).toBe('影蔽防護')
  expect(tw.SkillGemShroud.text).toBe('暗影斗篷')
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
