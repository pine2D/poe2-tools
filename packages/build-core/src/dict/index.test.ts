import { describe, expect, it } from 'vitest'
import { miniBundle, miniIndex } from '../testing/miniDict'
import { translateModLine } from '../translate/lines'
import { buildDictIndex } from './index'

describe('buildDictIndex', () => {
  it('stats 用 templateKey 建索引，缺少身份且译文冲突时不选第一条', () => {
    const index = buildDictIndex({
      locale: 'zh-CN',
      stats: {
        _meta: {
          source: 'test',
          tier: 'primary',
          gameVersion: '0',
          fetchedAt: '2026-09-07',
          count: 2,
        },
        entries: [
          { id: 'explicit.stat_1', en: '+# to maximum Life', text: '+# 最大生命' },
          { id: 'fractured.stat_1', en: '+# to maximum Life', text: '+# 最大生命（分裂）' },
        ],
      },
    })
    expect(index.statsByKey.get('# to maximum life')).toHaveLength(2)
    expect(translateModLine('+15 to maximum Life', index)).toBeNull()
  })

  it('缺失的词典表得到空 Map', () => {
    const index = buildDictIndex({ locale: 'zh-TW' })
    expect(index.locale).toBe('zh-TW')
    expect(index.statsByKey.size).toBe(0)
    expect(index.bases.size).toBe(0)
    expect(index.gems.size).toBe(0)
    expect(index.inventories.size).toBe(0)
    expect(index.classes.size).toBe(0)
  })

  it('微型词典各表都建了索引', () => {
    expect(miniIndex.bases.get('Pyrophyte Staff')).toBe(miniBundle.items?.bases['Pyrophyte Staff'])
    expect(miniIndex.uniques.get('Surefooted Sigil')).toBeDefined()
    expect(miniIndex.gems.get('SkillGemFlameblast')?.en).toBe('Flameblast')
    expect(miniIndex.passives.get('strength16')?.text).toBeDefined()
    expect(miniIndex.ascendancies.get('Sorceress3')).toBeDefined()
    expect(miniIndex.inventories.get('Weapon1')).toBeDefined()
    expect(miniIndex.classes.get('Sorceress')).toBe('魔巫')
    expect(miniIndex.ascendancies.get('Sorceress3')).toBe('瓦拉煞的门徒')
  })
})
