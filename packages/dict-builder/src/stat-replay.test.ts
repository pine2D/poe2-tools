import { expect, it } from 'vitest'
import { buildStatCatalog } from './adapters/statCatalog'
import { buildStatsDict } from './adapters/trade2Stats'
import { compareStatCoverage } from './stat-replay'

const old = {
  id: 'explicit.stat_175767143',
  en: 'Every 4 seconds, Recover 4 Life for every # Life Recovery per second from Regeneration',
  text: '每隔 4 秒，恢复中每有 # 点每秒生命回复，为你回复 4 点生命',
}
const current = old.en.replace('#', '0.5')
const id = 'explicit.stat_2262081212'
const data = (text: string) => ({
  result: [{ id: 'explicit', label: 'test', entries: [{ type: 'explicit', id, text }] }],
})

it('新旧生命回复译文都有效时，固定 0.5 只用于中文输入，攻略保留可变模板', () => {
  const text = '每 4 秒，生命再生每秒每恢复 0.5 点生命，就恢复 4 点生命'
  const catalog = buildStatCatalog({
    en: data(current),
    target: data(text),
    locale: 'zh-CN',
    orderOverrides: {},
    decisions: [],
    sources: ['en', 'zh-CN'].map((locale) => ({
      locale,
      url: 'https://example.org/stats',
      sha256: 'a'.repeat(64),
      fetchedAt: '2026-12-21',
      gameVersion: 'unknown',
    })),
  })
  expect(
    compareStatCoverage([old], catalog.entries, [current, old.en.replace('#', '17')]),
  ).toMatchObject({ changed: [], lost: [] })
  expect(catalog.entries).toContainEqual({ id, en: current, text, inputOnly: true })
})

it('真实译文被 DNT 占位替换会触发回退检查，补全时计为新增', () => {
  const ok = { id, en: 'Allocates Perpetual Motion', text: '配置永動機' }
  const invalid = { ...ok, text: '配置 DNT-UNUSED Placeholder Notable' }
  expect(compareStatCoverage([ok], [invalid], [ok.en]).lost).toEqual([ok.en])
  expect(compareStatCoverage([invalid], [ok], [ok.en]).added).toEqual([ok.en])
})

it('发现总数上升时被固定数值挤掉的可译输入，新增不能抵消倒退', () => {
  const newer = [
    { id, en: current, text: current },
    { id: 'test', en: 'Gain # Mana', text: '获得 # 魔力' },
  ]
  expect(
    compareStatCoverage([old], newer, [old.en.replace('#', '17'), current, 'Gain 17 Mana']),
  ).toMatchObject({
    added: ['Gain 17 Mana'],
    lost: [old.en.replace('#', '17'), current],
  })
})
it.each(['zh-CN', 'zh-TW'] as const)('保留 %s 的已核对旧模板，固定的两个 4 不能变', (locale) => {
  const target = locale === 'zh-CN' ? { result: [] } : data(current)
  const input = {
    locale,
    en: data(current),
    target,
    winners: {},
    orderOverrides: {},
    meta: { fetchedAt: '2026-12-17', gameVersion: '1.0', source: 'test' },
    preserveLiteralNumbers: true,
  }
  const { dict } = buildStatsDict(input)
  expect(dict.entries.find((e) => e.id === old.id)?.text).toBe(
    locale === 'zh-CN' ? old.text : '每4秒，根據每#每秒回復的生命恢復4生命',
  )
  const r = compareStatCoverage([], dict.entries, [
    current,
    old.en.replace('#', '17'),
    current.replace('4 seconds', '8 seconds'),
    current.replace('4 Life', '8 Life'),
  ])
  expect(r.added).toEqual([current, old.en.replace('#', '17')])
  expect(buildStatsDict({ ...input, en: data('Something else') }).dict.entries).not.toContainEqual(
    expect.objectContaining({ id: old.id }),
  )
})
it('数值次序改变能单独报告', () => {
  const pair = { id: 'pair', en: 'From # to #', text: '从 # 到 #' }
  expect(
    compareStatCoverage([pair], [{ ...pair, order: [1, 0] }], ['From 17 to 18']).changed,
  ).toEqual(['From 17 to 18'])
})

it('新增命中里单列仍含英文单词的官方文本，原样留给反向转换', () => {
  const a = {
    id: 'mixed',
    en: 'Grants Moderate Berserk Affinity',
    text: '賦予Moderate Berserk Affinity',
  }
  const b = { id: 'cn', en: 'Gain # Mana', text: '获得 # 魔力' }
  const result = compareStatCoverage([], [a, b], [a.en, 'Gain 17 Mana'])
  expect(result.added).toEqual([a.en, 'Gain 17 Mana'])
  expect(result.addedWithLatinWords).toEqual([a.en])
})

it('新固定值和旧模板译法不一致时报告歧义，交给维护者核对', () => {
  const fixed = { id, en: current, text: '每 4 秒根据每秒 0.5 生命回复，恢复 4 生命' }
  const variable = old.en.replace('#', '17')
  const result = compareStatCoverage([old], [old, fixed], [current, variable])
  expect(result.lost).toEqual([current])
})
