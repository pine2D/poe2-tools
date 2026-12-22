import { describe, expect, it } from 'vitest'
import { buildDictIndex } from '../dict/index'
import type { DictBundle } from '../dict/types'
import { miniIndex } from '../testing/miniDict'
import { translateModLine, translateNameLine } from './lines'

describe('translateModLine', () => {
  it('整数回填', () => {
    expect(translateModLine('+175 to maximum Life', miniIndex)).toEqual({
      statId: 'explicit.stat_life',
      text: '+175 最大生命',
    })
  })
  it('小数与区间', () => {
    expect(translateModLine('+4.4% to Critical Hit Chance', miniIndex)?.text).toBe('+4.4% 暴击率')
    expect(translateModLine('Adds 2 to 4 Physical Damage to Attacks', miniIndex)?.text).toBe(
      '攻击附加 2 - 4 物理伤害',
    )
  })
  it('负号沿用到译文', () => {
    expect(translateModLine('-10% to Fire Resistance', miniIndex)?.text).toBe('-10% 火焰抗性')
    expect(translateModLine('-7 to Level of all Fire Spell Skills', miniIndex)?.text).toBe(
      '所有火焰法术技能等级 -7',
    )
  })
  it('大小写不敏感', () => {
    expect(translateModLine('149% Increased Spell Damage', miniIndex)?.text).toBe(
      '法术伤害提高 149%',
    )
  })
  it('固定条件必须逐字对应，只允许原模板中的占位符变化', () => {
    expect(translateModLine('3% increased Attack Speed per 20 Dexterity', miniIndex)?.text).toBe(
      '每 20 点敏捷使攻击速度提高 3%',
    )
    expect(translateModLine('3% increased Attack Speed per 99 Dexterity', miniIndex)).toBeNull()
    expect(
      translateModLine('3% increased Attack Speed per (10-30) Dexterity', miniIndex),
    ).toBeNull()
    const index = buildDictIndex({
      locale: 'zh-CN',
      stats: {
        _meta: {
          source: 'test',
          tier: 'primary',
          gameVersion: 'test',
          fetchedAt: 'test',
          count: 3,
        },
        entries: [
          { id: 'fixed', en: 'At 4, Test 0.5 every 4', text: '固定 4 和 0.5 和 4' },
          { id: 'order', en: 'Test # and # per 10', text: '固定 10，乙 # 甲 #', order: [1, 0] },
          { id: 'other', en: 'Test # and # per 20', text: '固定 20，甲 # 乙 #' },
        ],
      },
    })
    expect(translateModLine('At 4, Test 0.5 every 4', index)?.text).toBe('固定 4 和 0.5 和 4')
    expect(translateModLine('At 4, Test 8 every 4', index)).toBeNull()
    expect(translateModLine('Test 5 and 9 per 10', index)?.text).toBe('固定 10，乙 9 甲 5')
    expect(translateModLine('Test 5 and 9 per 20', index)?.text).toBe('固定 20，甲 5 乙 9')
    expect(translateModLine('Test 5 and 9 per 11', index)).toBeNull()
  })
  it('未收录返回 null', () => {
    expect(translateModLine('Grenade Skills have +1 Cooldown Use', miniIndex)).toBeNull()
  })
  it('符号嵌在模板中间，且不是源行首字符时不误判为前导符号', () => {
    expect(
      translateModLine('Minions have +15% to all Elemental Resistances', miniIndex)?.text,
    ).toBe('召唤物所有元素抗性 +15%')
    expect(translateModLine('Grenade Skills have -20% to Cooldown', miniIndex)?.text).toBe(
      '手榴弹技能冷却时间 -20%',
    )
  })
  it('作者漏写正号：源行没有符号时不剥掉译文模板里已有的符号', () => {
    expect(translateModLine('25% to Fire Resistance', miniIndex)?.text).toBe('+25% 火焰抗性')
  })
  it('order：译文占位符按声明顺序取源行数字', () => {
    expect(translateModLine('Recover 25% of Life over 3 seconds', miniIndex)?.text).toBe(
      '在 3 秒内回复 25% 生命',
    )
  })
  it('order 非恒等时，前导符号落到接收源行首个数字的占位符上（而非模板第一个 #）', () => {
    const bundle: DictBundle = {
      locale: 'zh-CN',
      stats: {
        _meta: {
          source: 'test',
          tier: 'manual',
          gameVersion: '0.0.0',
          fetchedAt: '2026-09-07',
          count: 1,
        },
        entries: [
          {
            id: 'x',
            en: '+# maximum Rage in the past # seconds',
            text: '过去 # 秒内怒火上限 +#',
            order: [1, 0],
          },
        ],
      },
    }
    const index = buildDictIndex(bundle)
    expect(translateModLine('+30 maximum Rage in the past 4 seconds', index)?.text).toBe(
      '过去 4 秒内怒火上限 +30',
    )
    expect(translateModLine('-30 maximum Rage in the past 4 seconds', index)?.text).toBe(
      '过去 4 秒内怒火上限 -30',
    )
  })
  it('order 长度与数字个数不一致时 fail-closed 返回 null', () => {
    const bundle: DictBundle = {
      locale: 'zh-CN',
      stats: {
        _meta: {
          source: 'test',
          tier: 'manual',
          gameVersion: '0.0.0',
          fetchedAt: '2026-09-07',
          count: 1,
        },
        entries: [
          { id: 'test.bad_order', en: 'Recover #% of Life', text: '回复 #% 生命', order: [0, 0] },
        ],
      },
    }
    const index = buildDictIndex(bundle)
    expect(translateModLine('Recover 25% of Life', index)).toBeNull()
  })
})

describe('translateModLine：只收录有原文的方向', () => {
  it('没有原文模板时保留 reduced，大小写不影响判断', () => {
    for (const word of ['reduced', 'Reduced'])
      expect(translateModLine(`25% ${word} Spell Damage`, miniIndex)).toBeNull()
  })
  it('词典自带 reduced 形式的条目走原键，不做对调', () => {
    const bundle: DictBundle = {
      locale: 'zh-CN',
      stats: {
        _meta: {
          source: 't',
          tier: 'primary',
          gameVersion: '0',
          fetchedAt: '2026-09-09',
          count: 2,
        },
        entries: [
          {
            id: 'explicit.stat_cost_inc',
            en: '#% increased Mana Cost of Skills',
            text: '技能魔力消耗提高 #%',
          },
          {
            id: 'explicit.stat_cost_red',
            en: '#% reduced Mana Cost of Skills',
            text: '技能魔力消耗降低 #%',
          },
        ],
      },
    }
    expect(translateModLine('10% reduced Mana Cost of Skills', buildDictIndex(bundle))).toEqual({
      statId: 'explicit.stat_cost_red',
      text: '技能魔力消耗降低 10%',
    })
  })
})

describe('translateNameLine', () => {
  it('基底名', () => {
    expect(translateNameLine('Pyrophyte Staff', miniIndex)).toBe('炎种长杖')
    expect(translateNameLine('  Ruby Ring ', miniIndex)).toBe('红宝石戒指')
  })
  it('传奇名', () => {
    expect(translateNameLine('Surefooted Sigil', miniIndex)).toBe('稳步印记')
  })
  it('未收录返回 null', () => {
    expect(translateNameLine('Stat Priority', miniIndex)).toBeNull()
    expect(translateNameLine('', miniIndex)).toBeNull()
  })
})

it('1.0 同一交易 ID 改成 maximum Charges，不据此生成旧备注的译文', () => {
  const changed = {
    id: 'explicit.stat_1366840608',
    en: '#% increased maximum Charges',
    text: '能量球上限提高 #%',
  }
  const index = { ...miniIndex, statsByKey: new Map([['#% increased maximum charges', [changed]]]) }
  expect(translateModLine('20% increased Charges', index)).toBeNull()
  expect(translateModLine('20% increased maximum Charges', index)?.text).toBe('能量球上限提高 20%')
})
