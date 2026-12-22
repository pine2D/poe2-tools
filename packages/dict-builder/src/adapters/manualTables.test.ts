import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseOverrideTable, parseStatOrder, parseVersions, toNamesTable } from './manualTables'

const overrides = fileURLToPath(new URL('../../../../data/dict/_overrides/', import.meta.url))
const read = (file: string): unknown => JSON.parse(readFileSync(`${overrides}${file}`, 'utf8'))

describe('parseOverrideTable', () => {
  it('入库的三张手工表都能解析且行数正确', () => {
    expect(
      Object.keys(parseOverrideTable('ascendancies', read('ascendancies.json')).entries),
    ).toHaveLength(27)
    expect(Object.keys(parseOverrideTable('classes', read('classes.json')).entries)).toHaveLength(
      10,
    )
    expect(
      Object.keys(parseOverrideTable('inventories', read('inventories.json')).entries),
    ).toHaveLength(14)
  })
  it('升华表每行的 class 都在职业表里', () => {
    const asc = parseOverrideTable('ascendancies', read('ascendancies.json'))
    const classes = parseOverrideTable('classes', read('classes.json'))
    for (const row of Object.values(asc.entries)) {
      expect(classes.entries[row.class ?? '']).toBeDefined()
    }
  })
  it('英文身份表拒绝附带中文译名', () => {
    expect(() =>
      parseOverrideTable('x', {
        _meta: { note: '', updatedAt: '' },
        entries: { A: { en: 'a', 'zh-CN': 'b' } },
      }),
    ).toThrow('未核实的游戏译名')
    expect(() => parseOverrideTable('x', { entries: {} })).toThrow('x._meta')
  })
})

describe('toNamesTable', () => {
  it('只按英文身份显示', () => {
    const table = parseOverrideTable('ascendancies', read('ascendancies.json'))
    const zhCN = toNamesTable(table, '_overrides/ascendancies.json', '0.5')
    expect(zhCN.entries.Sorceress3).toBe('Disciple of Varashta')
    expect(zhCN._meta).toEqual({
      source: '_overrides/ascendancies.json',
      tier: 'manual',
      gameVersion: '0.5',
      fetchedAt: '2026-12-22',
      count: 27,
    })
  })
})

describe('versions 与 stat-order', () => {
  it('parseVersions 忽略 _meta 并要求字符串', () => {
    expect(parseVersions(read('versions.json'))).toEqual({
      en: '1.0',
      'zh-CN': '1.0',
      'zh-TW': '1.0',
    })
    expect(() => parseVersions({ 'zh-CN': 1 })).toThrow('zh-CN')
  })
  it('parseStatOrder 按 locale 分节并校验数字数组', () => {
    expect(parseStatOrder(read('stat-order.json'))).toEqual({ 'zh-CN': {}, 'zh-TW': {} })
    expect(parseStatOrder({ entries: { 'zh-CN': { 'a.b#0': [1, 0] } } })).toEqual({
      'zh-CN': { 'a.b#0': [1, 0] },
      'zh-TW': {},
    })
    expect(() => parseStatOrder({ entries: { 'zh-TW': { 'a.b': ['x'] } } })).toThrow('zh-TW.a.b')
  })
})
