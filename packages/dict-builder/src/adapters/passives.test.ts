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
