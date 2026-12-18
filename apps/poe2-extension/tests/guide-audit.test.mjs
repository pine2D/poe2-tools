// @vitest-environment node

import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { compareTables, load } from '../scripts/guide-audit.mjs'

it.each(['zh-CN', 'zh-TW'])('%s 分开核对扩展原始模板与 .build 词缀', (locale) => {
  const { tables } = load(locale)
  const read = (path) =>
    JSON.parse(readFileSync(new URL(`../../../data/${path}.json`, import.meta.url), 'utf8'))
  const guide = read(`l10n/stats/${locale}`)
  const current = read(`l10n/static-names.${locale}`)
  expect(Object.keys(tables['coe-static'])).toHaveLength(current.entries.length)
  expect(Object.keys(tables['static-names'])).toHaveLength(264)
  expect(tables['static-names']['Passion of Aldur']).toEqual(
    current.entries.find(([en]) => en === 'Passion of Aldur'),
  )
  expect(tables['coe-static']['Sanguar Oil']).toEqual(
    current.entries.find(([en]) => en === 'Sanguar Oil'),
  )
  expect(Object.keys(tables.stats)).toHaveLength(read(`dict/${locale}/stats`).entries.length)
  expect(Object.keys(tables['guide-stats'])).toHaveLength(guide.entries.length)
  for (const { id, en, text } of guide.entries) {
    expect(tables['guide-stats'][`${id}|${en}`]).toEqual([en, text])
  }
})

it('上游有中文前缀的 DNT 占位也计入未译，正常的英文专名不受影响', () => {
  const data = {
    a: ['Allocates Perpetual Motion', '配置 DNT-UNUSED Placeholder Notable'],
    b: ['Grants a Skill', '賦予技能 DNT Poison Coating'],
    c: ['Grants a Skill', '賦予技能 Poison Coating'],
  }
  expect(compareTables(data, {}, {}).untranslated).toEqual(['a', 'b'])
})

it('按身份区分增删、改名、改译、原文占位与双服缺口', () => {
  const prev = { a: ['old', '旧'], b: ['B', '乙'], c: ['C', '丙'] }
  const cn = { a: ['new', '新'], c: ['C', '改'], d: ['D', 'D'] }
  const tw = { a: ['new', '新'], e: ['E', '戊'] }
  expect(compareTables(cn, prev, tw)).toMatchObject({
    added: ['d'],
    removed: ['b'],
    renamed: ['a'],
    retranslated: ['c'],
    untranslated: ['d'],
    missing: ['e'],
  })
})
