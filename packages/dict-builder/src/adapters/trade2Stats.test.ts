import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildStatsDict, parseTrade2Stats } from './trade2Stats'

const fixtures = fileURLToPath(new URL('../../fixtures/', import.meta.url))
const en = parseTrade2Stats(JSON.parse(readFileSync(`${fixtures}trade2-stats-en.json`, 'utf8')))
const zh = parseTrade2Stats(JSON.parse(readFileSync(`${fixtures}trade2-stats-zh-CN.json`, 'utf8')))
const meta = { source: 'trade2', gameVersion: '0.5', fetchedAt: '2026-09-07T00:00:00Z' }

describe('parseTrade2Stats', () => {
  it('拒绝不合法形态并指出位置', () => {
    expect(() =>
      parseTrade2Stats({ result: [{ id: 'x', label: 'x', entries: [{ id: 1 }] }] }),
    ).toThrow('result[0].entries[0].id')
    expect(() => parseTrade2Stats({})).toThrow('result')
  })
})

describe('buildStatsDict', () => {
  it('同一 ID 两侧任一侧有不同原句就整组留英文，顺序和数量不能消歧', () => {
    const make = (...texts: string[]) => ({
      result: [
        {
          id: 'explicit',
          label: 'test',
          entries: texts.map((text) => ({ id: 'shared', text, type: 'explicit' })),
        },
      ],
    })
    const input = {
      en: make('A #'),
      target: make('甲 #', '乙 #'),
      locale: 'zh-TW' as const,
      orderOverrides: {},
      meta,
    }
    for (const pair of [
      input,
      { ...input, target: make('乙 #', '甲 #') },
      { ...input, en: make('A #', 'B #') },
      { ...input, en: make('A #', 'B #'), target: make('甲 #') },
    ]) {
      for (const preservePlaceholders of [true, false]) {
        const result = buildStatsDict({ ...pair, preservePlaceholders })
        expect(result.dict.entries).toEqual([])
        expect(result.audit.ambiguousIds).toEqual(['shared'])
      }
    }
    expect(buildStatsDict({ ...input, target: make('甲 #', '甲 #') }).dict.entries).toEqual([
      { id: 'shared', en: 'A #', text: '甲 #' },
    ])
  })

  it('没有 ID 的同文模板不能在移除冲突后自动选中另一个 ID', () => {
    const response = (texts: string[]) => ({
      result: [
        {
          id: 'explicit',
          label: 'test',
          entries: texts.map((text, i) => ({
            id: i === 0 ? 'other' : 'repeated',
            text,
            type: 'explicit',
          })),
        },
      ],
    })
    const result = buildStatsDict({
      en: response(['A #', 'A #', 'B #']),
      target: response(['丙 #', '甲 #', '乙 #']),
      locale: 'zh-TW',
      orderOverrides: {},
      meta,
    })
    expect(result.dict.entries).toEqual([])
    expect(result.audit.ambiguousTemplates).toEqual(['a #', 'b #'])
  })

  it('网站不把带中文前缀的上游占位当译文，原始投影仍可审计', () => {
    const response = (text: string) => ({
      result: [
        {
          id: 'explicit',
          label: 'Group',
          entries: [{ id: 'explicit.stat_1', type: 'explicit', text }],
        },
      ],
    })
    const input = {
      en: response('Allocates Clear Mind'),
      target: response('配置 DNT-UNUSED Placeholder Notable'),
      locale: 'zh-CN' as const,
      orderOverrides: {},
      meta,
    }
    expect(buildStatsDict(input).dict.entries).toHaveLength(0)
    expect(buildStatsDict({ ...input, preservePlaceholders: true }).dict.entries).toHaveLength(1)
    expect(buildStatsDict({ ...input, target: response('配置 清明') }).dict.entries).toHaveLength(1)
  })

  it('展示投影只将源 # 当变量，固定条件和原变量顺序不泛化', () => {
    const { dict, audit } = buildStatsDict({
      en,
      target: zh,
      locale: 'zh-CN',
      orderOverrides: { 'explicit.stat_recover': [1, 0] },
      meta,
      preservePlaceholders: true,
    })
    expect(dict.entries.find((entry) => entry.id === 'explicit.stat_literal')).toEqual({
      id: 'explicit.stat_literal',
      en: 'Recover #% of Life every 4 seconds',
      text: '每 4 秒回复 #% 生命',
    })
    expect(dict.entries.find((entry) => entry.id === 'explicit.stat_recover')?.order).toEqual([
      1, 0,
    ])
    expect(audit.literalNumber).toBe(1)
  })

  const { dict, audit } = buildStatsDict({
    en,
    target: zh,
    locale: 'zh-CN',
    // 未消歧的变体不能通过占位顺序表恢复。
    orderOverrides: {
      'explicit.stat_recover': [1, 0],
      'explicit.stat_strongbox#1': [0],
      'explicit.stat_nope': [0],
    },
    meta,
  })

  it('按 id 对齐、剥离后缀，同键同译文的跨组重复只留一条，pseudo 组整组跳过，多行词条折成单行', () => {
    expect(dict.entries).toEqual([
      { id: 'explicit.stat_life', en: '+# to maximum Life', text: '+# 最大生命' },
      { id: 'explicit.stat_armour_local', en: '#% increased Armour', text: '护甲提高 #%' },
      {
        id: 'explicit.stat_recover',
        en: 'Recover #% of Life over # seconds',
        text: '在 # 秒内回复 #% 生命',
        order: [1, 0],
      },
      {
        id: 'explicit.stat_literal',
        en: 'Recover #% of Life every 4 seconds',
        text: '每 4 秒回复 #% 生命',
      },
    ])
    expect(dict._meta).toEqual({ ...meta, tier: 'primary', count: 4 })
  })

  it('审计计数', () => {
    expect(audit).toEqual({
      enIds: 8,
      targetIds: 7,
      joined: 4,
      missingInTarget: 1,
      groupMismatch: 0,
      placeholderMismatch: ['explicit.stat_charm_slot#0'],
      duplicateIds: 1,
      ambiguousIds: ['explicit.stat_strongbox'],
      ambiguousTemplates: [
        'area contains an additional strongbox',
        'map contains # additional strongboxes',
      ],
      multiPlaceholder: 1,
      multiPlaceholderIds: [
        {
          key: 'explicit.stat_recover#0',
          en: 'Recover #% of Life over # seconds',
          text: '在 # 秒内回复 #% 生命',
        },
      ],
      orderApplied: 1,
      residualSuffix: [],
      mergedSameText: 1,
      excludedEntries: 1,
      literalNumber: 1,
      literalNumberIds: [
        {
          key: 'explicit.stat_literal#0',
          en: 'Recover #% of Life every 4 seconds',
          text: '每 4 秒回复 #% 生命',
        },
      ],
      untranslatedSameAsEn: 0,
      untranslatedDemoted: 0,
      unusedOrderKeys: ['explicit.stat_strongbox#1', 'explicit.stat_nope'],
    })
  })
})

describe('buildStatsDict：同键未翻译条目降位', () => {
  const en = parseTrade2Stats({
    result: [
      {
        id: 'explicit',
        label: 'Explicit',
        entries: [
          { id: 'opt.value', text: 'Eldritch Battery', type: 'explicit' },
          { id: 'keystone.real', text: 'Eldritch Battery', type: 'explicit' },
          { id: 'lonely.same', text: 'Only English', type: 'explicit' },
        ],
      },
    ],
  })
  const zh = parseTrade2Stats({
    result: [
      {
        id: 'explicit',
        label: '固定',
        entries: [
          { id: 'opt.value', text: 'Eldritch Battery', type: 'explicit' },
          { id: 'keystone.real', text: '异能魔力', type: 'explicit' },
          { id: 'lonely.same', text: 'Only English', type: 'explicit' },
        ],
      },
    ],
  })

  it('未翻译条目排到有译文的同键条目之后；没有同键译文的未翻译条目原地不动', () => {
    const { dict, audit } = buildStatsDict({
      en,
      target: zh,
      locale: 'zh-CN',
      orderOverrides: {},
      meta,
    })
    expect(dict.entries.map((e) => e.id)).toEqual(['keystone.real', 'lonely.same', 'opt.value'])
    expect(audit.untranslatedDemoted).toBe(1)
    expect(audit.untranslatedSameAsEn).toBe(2)
  })
})
