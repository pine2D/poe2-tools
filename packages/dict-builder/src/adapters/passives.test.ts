import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  buildPassivesDict,
  parsePassiveTitles,
  parsePoe2dbTree,
  parseRepoePassives,
} from './passives'

const fixtures = fileURLToPath(new URL('../../fixtures/', import.meta.url))
const repoe = parseRepoePassives(
  JSON.parse(readFileSync(`${fixtures}repoe-default-mini.json`, 'utf8')),
)
const tree = parsePoe2dbTree(
  JSON.parse(readFileSync(`${fixtures}poe2db-tree-cn-mini.json`, 'utf8')),
)
const meta = { source: 'repoe+poe2db', gameVersion: '0.5', fetchedAt: '2026-09-07T00:00:00Z' }

describe('parse', () => {
  it('repoe 缺 passives 或条目缺 id/name 时抛错', () => {
    expect(() => parseRepoePassives({})).toThrow('passives')
    expect(() => parseRepoePassives({ passives: { '1': { id: 'x' } } })).toThrow('passives.1.name')
  })
  it('poe2db 树缺 nodes 时抛错；节点字段可缺省', () => {
    expect(() => parsePoe2dbTree({})).toThrow('nodes')
    expect(parsePoe2dbTree({ nodes: { root: {} } }).nodes.root).toEqual({})
  })
})

it('树内中文不能单独确认，保留英文并区分身份不符和占位', () => {
  const { dict, audit } = buildPassivesDict(repoe, tree, meta)
  expect(dict.entries).toEqual({})
  expect(dict.originals).toEqual({ strength16: 'Attribute', dexterity30_: 'Attribute' })
  expect(audit).toEqual({
    repoeNodes: 6,
    joined: 0,
    untranslated: 2,
    missingInTree: 1,
    idMismatch: 1,
    emptyName: 1,
    duplicateId: 0,
    dntSkipped: 1,
  })
})

it('树上的同名节点各自保留完整英文，不从相同描述或链接取名', () => {
  const passives = { 1: { id: 'a', name: 'One ' }, 2: { id: 'b', name: 'One' } }
  const { dict } = buildPassivesDict(
    { passives },
    { nodes: { ...passives, 2: { id: 'b', name: '一' } } },
    meta,
  )
  expect(dict).toMatchObject({ entries: {}, originals: { a: 'One ', b: 'One' } })
})

const source = {
  _meta: {
    locale: 'zh-CN',
    gameVersion: '0.5',
    tier: 'gray',
    url: 'https://example.org/tree',
    fetchedAt: meta.fetchedAt,
    sha256: 'a'.repeat(64),
  },
  entries: {
    6015: ['strength16', 'Attribute', '[Link|甲] '],
    49657: ['dexterity30_', 'Attribute', '乙'],
  },
}

it('按数字编号、ID 和英文全名读取同服标题，只展开链接显示文字', () => {
  const titles = parsePassiveTitles(source, 'zh-CN', meta.gameVersion)
  const { dict, audit } = buildPassivesDict(repoe, tree, meta, titles)
  expect(dict.entries).toEqual({
    strength16: { en: 'Attribute', text: '甲' },
    dexterity30_: { en: 'Attribute', text: '乙' },
  })
  expect(dict.originals).toEqual({})
  expect(dict._meta).toMatchObject({ tier: 'gray', count: 2 })
  expect(audit.joined).toBe(2)
  expect(audit.untranslated).toBe(0)
  expect(() => parsePassiveTitles(source, 'zh-TW', '0.5')).toThrow()
  expect(() => parsePassiveTitles(source, 'zh-CN', '1.0')).toThrow()
})

it('缺失、占位和身份不符的节点不会借用同名译文', () => {
  for (const row of [
    ['strength16', 'Attribute', '占位'],
    ['strength16', 'Attribute', '[DNT] 甲'],
    ['strength16', 'Attribute', 'Attribute'],
    ['strength16', 'Other', '甲'],
    ['other', 'Attribute', '甲'],
  ]) {
    const entries = { ...source.entries, 6015: row, 123: source.entries[6015] }
    const titles = parsePassiveTitles({ ...source, entries }, 'zh-CN', '0.5')
    const { dict, audit } = buildPassivesDict(repoe, tree, meta, titles)
    expect(dict.originals).toEqual({ strength16: 'Attribute' })
    expect(dict.entries).toEqual({ dexterity30_: { en: 'Attribute', text: '乙' } })
    expect(audit).toMatchObject({ joined: 1, untranslated: 1 })
  }
})
