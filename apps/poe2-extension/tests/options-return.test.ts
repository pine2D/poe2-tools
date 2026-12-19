import { expect, it } from 'vitest'
import { originIntent, routeOf } from '../src/sites/routes'

it.each([
  ['', 'general'],
  ['#general', 'general'],
  ['#trigger', 'general'],
  ['#service', 'service'],
  ['#guide', 'service'],
  ['#native', 'sites'],
  ['#add', 'sites'],
  ['#sites', 'sites'],
  ['#data', 'data'],
  ['#about', 'about'],
  ['#invalid', 'general'],
])('设置入口 %s 解析为 %s', (hash, section) => {
  expect(routeOf(hash)).toBe(section)
})
it('保留草稿原始返回目标，任务回跳不替换来源', () => {
  expect(originIntent({ dirty: true, returning: false })).toBe('preserve')
  expect(originIntent({ dirty: false, returning: true })).toBe('preserve')
  expect(originIntent({ dirty: false, returning: false })).toBe('replace')
})
