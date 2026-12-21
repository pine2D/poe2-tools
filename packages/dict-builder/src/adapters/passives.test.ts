import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildPassivesDict, parsePoe2dbTree, parseRepoePassives } from './passives'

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
    new Map(),
    new Map([
      ['Two', '二'],
      ['Three', '三'],
      ['Four', '四'],
    ]),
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
  const r = buildPassivesDict(input, source, meta, [], new Map(), new Map([['First', '标题']]))
  expect(r.dict.entries).toEqual({
    a: { en: 'First', text: '标题' },
    d: { en: 'First', text: '已有' },
  })
  expect(r.audit.fromList).toBe(1)
})
