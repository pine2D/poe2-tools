import { readFileSync } from 'node:fs'
import type { Term } from '@poe2-tools/l10n-core'
import { expect, it } from 'vitest'
import { prepareImport } from '../src/adapters/coe-beta/import'

const ui = JSON.parse(readFileSync('data/l10n/coe-beta/ui.zh-CN.json', 'utf8')).entries as Record<
  string,
  string
>
const terms: Term[] = [
  { id: 'base', en: 'Test Base', zh: '测试基底', domain: 'base', source: 'test', version: 'test' },
  ...Object.entries(ui).map(([en, zh]) => ({
    id: en,
    en,
    zh,
    domain: 'ui' as const,
    source: 'test',
    version: 'test',
  })),
]
const source = (category: string, field = '') =>
  `物品类别: ${category}\n稀有度: 普通\n测试基底\n--------\n物品等级: 86${field ? `\n--------\n${field}` : ''}`
it.each(['盾牌', '箭袋', '弩', '单手锤', '双手锤', '节杖', '长矛', '连枷', '项链'])(
  '没有类别原文依据时保留输入 %s，不从界面反推',
  (zh) => {
    const result = prepareImport(source(zh), terms)
    expect(result.ready).toBe(false)
    expect(result.english).toContain(`Item Class: ${zh}`)
  },
)
it.each([
  ['护甲: 123 (augmented)', 'Armour: 123 (augmented)'],
  ['闪避值：234', 'Evasion Rating: 234'],
  ['Block chance: 25%', 'Block chance: 25%'],
  ['Quality (Life Modifiers): +20%', 'Quality (Life Modifiers): +20%'],
])('面板字段原值转换 %s', (raw, english) => {
  const result = prepareImport(source('胸甲', raw), terms)
  expect(result.issues).toEqual([])
  expect(result.english).toContain(english)
  expect(result.original).toBe(source('胸甲', raw))
})
it('全角类别及稀有度冒号可解析，原文仍保持原样', () => {
  const original = source('胸甲').replace('类别:', '类别：').replace('稀有度:', '稀有度：')
  expect(prepareImport(original, terms).ready).toBe(true)
  expect(prepareImport(original, terms).original).toBe(original)
})
it('未知、损坏属性及催化描述符不猜译', () => {
  for (const raw of ['未知面板: 123', '护甲: 123 rubbish', '品质（未知词缀）: +20%'])
    expect(prepareImport(source('胸甲', raw), terms).ready).toBe(false)
})
it('CoE 自有界面的类别和属性文案不能反查成游戏字段', () => {
  const menus: Term[] = [
    { id: 'class', en: 'Quivers', zh: '测试类别', domain: 'ui', source: 'test', version: 'test' },
    {
      id: 'prop',
      en: 'Block chance',
      zh: '测试属性',
      domain: 'ui',
      source: 'test',
      version: 'test',
    },
  ]
  const data = [...terms, ...menus]
  expect(prepareImport(source('测试类别'), data).ready).toBe(false)
  expect(prepareImport(source('胸甲', '测试属性: 25%'), data).ready).toBe(false)
  expect(prepareImport(source('胸甲', '格挡几率: 25%'), data).ready).toBe(false)
})
it('两服混合输入时，同形类别不由标题单独消歧', () => {
  const input = source('法杖').replace('物品类别', '物品種類')
  const result = prepareImport(input, terms)
  expect(result.english).toContain('Item Class: 法杖')
  expect(result.ready).toBe(false)
  expect(result.issues.some((issue) => issue.kind === 'ambiguous')).toBe(true)
})
