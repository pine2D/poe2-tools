import { describe, expect, it } from 'vitest'
import type { BuildFile } from '../format/types'
import { miniIndex } from '../testing/miniDict'
import { classCodeOf, describeBuild, gemKey } from './describe'

describe('gemKey', () => {
  it('两种前缀都取末段', () => {
    expect(gemKey('Metadata/Items/Gems/SkillGemFlameblast')).toBe('SkillGemFlameblast')
    expect(gemKey('Metadata/Items/Gem/SupportGemConsideredCasting')).toBe(
      'SupportGemConsideredCasting',
    )
    expect(gemKey('NoSlash')).toBe('NoSlash')
  })
})

describe('classCodeOf', () => {
  it('升华代号取字母前缀', () => {
    expect(classCodeOf('Sorceress3')).toBe('Sorceress')
    expect(classCodeOf('Witch3b')).toBe('Witch')
    expect(classCodeOf('Mercenary1')).toBe('Mercenary')
  })
  it('不符合形态时原样返回', () => {
    expect(classCodeOf('weird')).toBe('weird')
    expect(classCodeOf('')).toBe('')
  })
})

describe('describeBuild', () => {
  const build: BuildFile = {
    name: 'S',
    ascendancy: 'Sorceress3',
    passives: ['strength16', { id: 'unknown_node' }],
    skills: [
      {
        id: 'Metadata/Items/Gems/SkillGemFlameblast',
        support_skills: [
          'Metadata/Items/Gem/SupportGemConsideredCasting',
          { id: 'Metadata/Items/Gems/SupportGemNope' },
        ],
      },
      'Metadata/Items/Gems/SkillGemFirestorm',
    ],
    inventory_slots: [
      { inventory_id: 'Weapon1', additional_text: 'x' },
      { inventory_id: 'Belt1', unique_name: 'Surefooted Sigil' },
      { inventory_id: 'Charm1', slot_x: 2 },
      { inventory_id: 'Unknown9' },
    ],
  }

  it('升华、宝石、天赋、槽位', () => {
    const model = describeBuild(build, miniIndex)
    expect(model.ascendancy).toEqual({
      code: 'Sorceress3',
      text: '瓦拉煞的门徒',
      classCode: 'Sorceress',
      classText: '魔巫',
    })
    expect(model.skills).toEqual([
      {
        id: 'Metadata/Items/Gems/SkillGemFlameblast',
        en: 'Flameblast',
        text: '烈焰冲击',
        supports: [
          {
            id: 'Metadata/Items/Gem/SupportGemConsideredCasting',
            en: 'Considered Casting',
            text: '深思施法',
          },
          { id: 'Metadata/Items/Gems/SupportGemNope', en: null, text: null },
        ],
      },
      {
        id: 'Metadata/Items/Gems/SkillGemFirestorm',
        en: 'Firestorm',
        text: '火焰风暴',
        supports: [],
      },
    ])
    expect(model.passives).toEqual([
      { id: 'strength16', en: 'Strength', text: '力量' },
      { id: 'unknown_node', en: null, text: null },
    ])
    expect(model.slots).toEqual([
      {
        rawIndex: 0,
        inventoryId: 'Weapon1',
        label: '主手',
        slotX: 0,
        uniqueName: null,
        uniqueText: null,
        additionalText: 'x',
      },
      {
        rawIndex: 1,
        inventoryId: 'Belt1',
        label: '腰带',
        slotX: 0,
        uniqueName: 'Surefooted Sigil',
        uniqueText: '稳步印记',
        additionalText: null,
      },
      {
        rawIndex: 2,
        inventoryId: 'Charm1',
        label: 'Charm',
        slotX: 2,
        uniqueName: null,
        uniqueText: null,
        additionalText: null,
      },
      {
        rawIndex: 3,
        inventoryId: 'Unknown9',
        label: null,
        slotX: 0,
        uniqueName: null,
        uniqueText: null,
        additionalText: null,
      },
    ])
  })

  it('字段缺失时给空数组与 null', () => {
    expect(describeBuild({ name: 'empty' }, miniIndex)).toEqual({
      ascendancy: null,
      skills: [],
      passives: [],
      slots: [],
    })
  })

  it('字段形态畸形时不崩溃（与 translateBuild 对称）', () => {
    const odd = {
      skills: 'nope',
      passives: [null, {}],
      inventory_slots: [3, null],
    } as unknown as BuildFile
    expect(() => describeBuild(odd, miniIndex)).not.toThrow()
    expect(describeBuild(odd, miniIndex).slots).toEqual([])
  })

  it('槽位 rawIndex 是 inventory_slots 的原始下标（非对象元素被过滤但不占位）', () => {
    // 畸形元素故意不合类型，与文件里其他畸形输入用例同样写法
    const mixed = {
      name: 'mixed',
      inventory_slots: [3, { inventory_id: 'Ring1' }, null, { inventory_id: 'Ring2' }],
    } as unknown as BuildFile
    expect(describeBuild(mixed, miniIndex).slots.map((s) => [s.rawIndex, s.inventoryId])).toEqual([
      [1, 'Ring1'],
      [3, 'Ring2'],
    ])
  })
})
