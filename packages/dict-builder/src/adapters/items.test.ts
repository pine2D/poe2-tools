import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildItemsDict, parseTrade2Items } from './items'

const fixtures = fileURLToPath(new URL('../../fixtures/', import.meta.url))
const read = (file: string): string => readFileSync(`${fixtures}${file}`, 'utf8')
const names = parseTrade2Items(JSON.parse(read('trade2-items-en-mini.json')))
const meta = { source: 'test', gameVersion: '0.5', fetchedAt: '2026-09-07T00:00:00Z' }

describe('parseTrade2Items', () => {
  it('基底取装备类分组的 type（含传奇条目的基底），传奇取 flags.unique 条目的 name，排序去重', () => {
    expect(names).toEqual({
      bases: [
        'Commander Gauntlets',
        'Cryptic Crown',
        'Dousing Charm',
        'Iron Ring',
        'Missing Helm',
        'Runeforged Cryptic Crown',
        'Silver Charm',
        'Slim Mace',
      ],
      uniques: ["Beira's Anguish", 'Lost Unique', 'Mjölner', 'The Fall of the Axe'],
    })
  })
  it('拒绝不合法形态并指出位置', () => {
    expect(() => parseTrade2Items({})).toThrow('result')
    expect(() => parseTrade2Items({ result: [{ id: 'armour', entries: [{}] }] })).toThrow(
      'result[0].entries[0].type',
    )
  })
})

it('所有英文基底与传奇保留为原文，不作跨语种推断', () => {
  const { dict, audit } = buildItemsDict(names, meta)
  expect(dict.bases).toEqual({})
  expect(dict.uniques).toEqual({})
  expect(dict.originals).toEqual(names)
  expect(audit).toEqual({ bases: 8, uniques: 4 })
  expect(() => buildItemsDict({ ...names, uniques: [] }, meta)).toThrow('缺少')
})
