import { expect, it } from 'vitest'
import { sha256 } from '../util/json'
import { joinGemDetails, parseGemDetails } from './gemDetails'

const card = (slug: string, name: string, body: string) =>
  `<div class="flex-grow-1 ms-2"><div><a class="gemitem" href="/us/${slug}">${name}</a></div><div class="default">Attack, Area</div><div>Tier: 7</div>${body}</div></div></div>`
it('按标识和本服名称对齐，去除等阶及链接，保留实体和数值', () => {
  const en = parseGemDetails(card('A', 'Spin', '<span>Spin</span> &amp; hit 3 times.'))
  const zh = parseGemDetails(card('A', '旋转', '<span>旋转</span>并击中 3 次。'))
  expect(joinGemDetails(en, zh, [{ en: 'Spin', text: '旋转' }])).toContainEqual([
    'Spin & hit 3 times.',
    '旋转并击中 3 次。',
  ])
  expect(joinGemDetails(en, zh, [{ en: 'Spin', text: '旋轉' }])).toEqual([])
  expect(
    joinGemDetails(en, parseGemDetails(card('A', '旋转', '击中 2 次。')), [
      { en: 'Spin', text: '旋转' },
    ]),
  ).toEqual([])
})
it('同句异译只保留名称和整句组成的键，不能直接命中裸句', () => {
  const en = parseGemDetails(card('A', 'A', 'Hit twice.') + card('B', 'B', 'Hit twice.'))
  const zh = parseGemDetails(card('A', '甲', '攻击两次。') + card('B', '乙', '击中两次。'))
  expect(
    joinGemDetails(en, zh, [
      { en: 'A', text: '甲' },
      { en: 'B', text: '乙' },
    ]),
  ).toEqual([
    ['A\nHit twice.', '攻击两次。'],
    ['B\nHit twice.', '击中两次。'],
  ])
})
it('同名同句仍有异译时不收录，数值不符也不能借名称通过', () => {
  const en = parseGemDetails(
    card('A', 'Gem', 'Hit 2 times.') +
      card('B', 'Gem', 'Hit 2 times.') +
      card('C', 'Other', 'Hit 2 times.'),
  )
  const zh = parseGemDetails(
    card('A', '甲', '攻击 2 次。') +
      card('B', '甲', '击中 2 次。') +
      card('C', '乙', '攻击 3 次。'),
  )
  expect(
    joinGemDetails(en, zh, [
      { en: 'Gem', text: '甲' },
      { en: 'Other', text: '乙' },
    ]),
  ).toEqual([])
})
it('同名技能按图标区分，复核过的数量表达绑定双方原句、标题和图标', () => {
  const variant = (icon: string, body: string) =>
    `<img alt="${icon}" /></a></div>${card('Parry', 'Parry', body)}`
  const en = parseGemDetails(
    variant('shield', 'Use a Frenzy Charge.') + variant('sword', 'Parry with a sword.'),
  )
  const zh = parseGemDetails(
    variant('sword', '用剑招架。') + variant('shield', '使用 1 个狂怒球。'),
  )
  const names = [{ en: 'Parry', text: 'Parry' }]
  const id = JSON.stringify(['Parry', 'shield'])
  const digest = sha256(
    JSON.stringify([id, 'Parry', 'Use a Frenzy Charge.', 'Parry', '使用 1 个狂怒球。']),
  )
  const reviews = { Parry: { sha256: digest, quantities: true } }
  expect(joinGemDetails(en, zh, names)).toEqual([['Parry with a sword.', '用剑招架。']])
  expect(joinGemDetails(en, zh, names, { Parry: { sha256: digest, title: 'Parry' } })).toEqual([
    ['Parry with a sword.', '用剑招架。'],
  ])
  expect(joinGemDetails(en, zh, names, reviews)).toContainEqual([
    'Use a Frenzy Charge.',
    '使用 1 个狂怒球。',
  ])
  expect(
    joinGemDetails(en, parseGemDetails(variant('shield', '使用 2 个狂怒球。')), names, reviews),
  ).toEqual([])
  expect(
    joinGemDetails(
      parseGemDetails(variant('shield', 'Use two Frenzy Charges.')),
      zh,
      names,
      reviews,
    ),
  ).toEqual([])
})

it('修复说明的残缺标记必须和本服词典标题及原始卡片同时吻合', () => {
  const en = parseGemDetails(card('A', 'Crater', 'Strike.'))
  const zh = parseGemDetails(card('A', '舊標題', '[Strike|打擊。'))
  const sha = sha256(
    JSON.stringify([JSON.stringify(['A', null]), 'Crater', 'Strike.', '舊標題', '[Strike|打擊。']),
  )
  const reviews = { Crater: { sha256: sha, title: '新標題', replace: ['[Strike|', ''] } }
  expect(joinGemDetails(en, zh, [{ en: 'Crater', text: '新標題' }], reviews)).toEqual([
    ['Strike.', '打擊。'],
  ])
  expect(joinGemDetails(en, zh, [{ en: 'Crater', text: '其他' }], reviews)).toEqual([])
  expect(
    joinGemDetails(en, zh, [{ en: 'Crater', text: '新標題' }], {
      Crater: { sha256: sha, title: '新標題' },
    }),
  ).toEqual([])
})

it('未闭合的游戏关键词不进入详情表', () => {
  const en = parseGemDetails(card('Ice', 'Ice', 'Fire a projectile.'))
  const zh = parseGemDetails(card('Ice', '冰', '发射 Projectile|投射物。'))
  expect(joinGemDetails(en, zh, [{ en: 'Ice', text: '冰' }])).toEqual([])
})
