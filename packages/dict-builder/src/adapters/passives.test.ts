import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  buildPassivesDict,
  parsePassiveNodes,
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

describe('buildPassivesDict', () => {
  const { dict, audit } = buildPassivesDict(repoe, tree, meta)
  it('按 hash 对齐且 id 相同才采纳，空名跳过', () => {
    expect(dict.entries).toEqual({
      strength16: { en: 'Attribute', text: '属性' },
      dexterity30_: { en: 'Attribute', text: '属性' },
    })
    expect(dict._meta).toEqual({ ...meta, tier: 'gray', count: 2 })
  })
  it('审计计数', () => {
    expect(audit).toEqual({
      repoeNodes: 6,
      joined: 2,
      missingInTree: 1,
      idMismatch: 1,
      emptyName: 1,
      duplicateId: 0,
      dntSkipped: 1,
    })
  })
})

it('仅忽略标题首尾空白，编号与字符串身份仍须同时吻合', () => {
  const data = {
    1: { id: 'a', name: 'One ' },
    2: { id: 'b', name: 'Two ' },
    3: { id: 'c', name: 'Three' },
    4: { id: 'd', name: 'Four' },
  }
  const { dict } = buildPassivesDict(
    { passives: data },
    { nodes: { ...data, 2: { id: 'b', name: 'Two' }, 3: { id: 'bad', name: 'Three' } } },
    meta,
    [
      { id: 'explicit.stat_2954116742|1', en: 'Allocates One', text: '配置 一' },
      {
        id: 'explicit.stat_2954116742|4',
        en: 'Allocates Four',
        text: '配置 DNT-UNUSED Placeholder Notable',
      },
    ],
    {
      listed: new Map([
        ['Two', '二'],
        ['Three', '三'],
        ['Four', '四'],
      ]),
    },
  )
  expect(dict.entries).toEqual({
    a: { en: 'One ', text: '一' },
    b: { en: 'Two ', text: '二' },
    d: { en: 'Four', text: '四' },
  })
})

it('国服树返回英文时只接受同编号、同英文的官方配置天赋词缀', () => {
  const source = { passives: { '23': { id: 'test', name: 'Test' } } }
  const english = { nodes: { '23': { id: 'test', name: 'Test' } } }
  const row = { id: 'explicit.stat_2954116742|23', en: 'Allocates Test', text: '配置 测试' }
  expect(buildPassivesDict(source, english, meta, [row]).dict.entries.test?.text).toBe('测试')
  expect(
    buildPassivesDict(source, english, meta, [{ ...row, en: 'Allocates Other' }]).dict.entries.test,
  ).toBeUndefined()
  expect(
    buildPassivesDict(source, english, meta, [{ ...row, id: 'explicit.stat_2954116742|24' }]).dict
      .entries.test,
  ).toBeUndefined()
})

it('列表补名只接受树与英文源同名同身份的节点，保留现有中文', () => {
  const input = {
    passives: {
      1: { id: 'a', name: 'First' },
      2: { id: 'b', name: 'First' },
      3: { id: 'c', name: 'First' },
      4: { id: 'd', name: 'First' },
    },
  }
  const source = {
    nodes: {
      1: { id: 'a', name: 'First' },
      2: { id: 'b', name: 'Other' },
      3: { id: 'wrong', name: 'First' },
      4: { id: 'd', name: '已有' },
    },
  }
  const r = buildPassivesDict(input, source, meta, [], { listed: new Map([['First', '标题']]) })
  expect(r.dict.entries).toEqual({
    a: { en: 'First', text: '标题' },
    d: { en: 'First', text: '已有' },
  })
  expect(r.audit.fromList).toBe(1)
})

const snapshot = {
  _meta: { tier: 'gray', locale: 'zh-CN', gameVersion: '1.0', count: 2 },
  entries: [
    [1, 'a', 'Spirit', '精魂', 'Spirit_Walker'],
    [2, 'b', 'Spirit', '精神', 'Tactician'],
  ],
}

it('同名升华按数字编号、字符串 ID 和全名补译，普通节点仍可用通用译名', () => {
  const input = {
    1: { id: 'a', name: 'Spirit' },
    2: { id: 'b', name: 'Spirit' },
    3: { id: 'c', name: 'Spirit' },
  }
  const nodes = parsePassiveNodes(snapshot, '1.0')
  const r = buildPassivesDict(
    { passives: input },
    { nodes: input },
    { ...meta, gameVersion: '1.0' },
    [],
    {
      nodes,
      manual: new Map([['Spirit', '通用']]),
    },
  )
  expect(r.dict.entries).toEqual({
    a: { en: 'Spirit', text: '精魂' },
    b: { en: 'Spirit', text: '精神' },
    c: { en: 'Spirit', text: '通用' },
  })
  expect(r.audit).toMatchObject({ fromNodes: 2, fromManual: 1 })
  const changed = {
    1: { id: 'other', name: 'Spirit' },
    2: { id: 'b', name: 'Spirit Gain' },
    3: { id: 'a', name: 'Spirit' },
  }
  const stale = buildPassivesDict(
    { passives: changed },
    { nodes: changed },
    { ...meta, gameVersion: '1.0' },
    [],
    { nodes },
  )
  expect(stale.dict.entries).toEqual({})
  expect(stale.audit.untranslated).toBe(3)
})

it('节点补名不能覆盖树内中文和官方配置词缀，也不能用于其他版本', () => {
  const a = { id: 'a', name: 'Spirit' }
  const b = { id: 'b', name: 'Spirit' }
  const r = buildPassivesDict(
    { passives: { 1: a, 2: b } },
    { nodes: { 1: { ...a, name: '树内' }, 2: b } },
    { ...meta, gameVersion: '1.0' },
    [{ id: 'explicit.stat_2954116742|2', en: 'Allocates Spirit', text: '配置 官方' }],
    { nodes: parsePassiveNodes(snapshot, '1.0') },
  )
  expect(r.dict.entries.a?.text).toBe('树内')
  expect(r.dict.entries.b?.text).toBe('官方')
  expect(parsePassiveNodes(snapshot, '1.1').size).toBe(0)
})

it('节点快照拒绝重复身份、占位和跨服数据', () => {
  for (const row of [
    [1, 'b', 'Spirit', '精神', 'Tactician'],
    [2, 'a', 'Spirit', '精神', 'Tactician'],
    [2, 'b', 'Spirit', '占位', 'Tactician'],
  ])
    expect(() =>
      parsePassiveNodes({ ...snapshot, entries: [snapshot.entries[0], row] }, '1.0'),
    ).toThrow()
  expect(() =>
    parsePassiveNodes({ ...snapshot, _meta: { ...snapshot._meta, locale: 'zh-TW' } }, '1.0'),
  ).toThrow()
})
