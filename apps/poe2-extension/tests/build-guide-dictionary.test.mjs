// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createMatcher, prepareBlock } from '@poe2-tools/guide-core'
import { describe, expect, it, onTestFinished } from 'vitest'
import { buildGuideDictionary } from '../scripts/build-guide-dictionary.mjs'
import { validateGuideDictionary } from '../scripts/check.mjs'
import { grayEnabled } from '../scripts/gray.mjs'
import { guideStaticName, staticNames } from '../scripts/static-names.mjs'

it.each(['zh-CN', 'zh-TW'])(
  '当前 %s 正式静态表有完整镶嵌名和 42 个分级宝石，通名不猜配',
  async (locale) => {
    const file = path.resolve(import.meta.dirname, `../../../data/l10n/static-names.${locale}.json`)
    const snapshot = JSON.parse(await readFile(file, 'utf8'))
    const runes = new Set(snapshot.runes)
    const entries = staticNames(snapshot, locale).filter(([en]) => guideStaticName(en, runes))
    expect(runes.size).toBe(146)
    expect(entries.filter(([en]) => runes.has(en))).toHaveLength(146)
    expect(guideStaticName('Unrelated Rune', runes)).toBe(false)
    const uncut = entries.filter(([en]) => en.startsWith('Uncut '))
    expect(uncut).toHaveLength(42)
    const names = new Map(entries)
    expect(names.get("Tzamoto's Soul Core of Ferocity")).toBe(
      locale === 'zh-CN' ? '提扎墨脱的狂暴灵核' : '薩摩特的狂暴靈魂核心',
    )
    expect(names.get('Bear Idol')).toBe(locale === 'zh-CN' ? '巨熊雕像' : '巨熊魔偶')
    expect(names.get('Passion of Aldur')).toBe(locale === 'zh-CN' ? '奥杜尔之热情' : '阿德爾的熱情')
    expect(entries.length - uncut.length).toBe(222)
    expect(guideStaticName('Sanguar Oil')).toBe(false)
    for (const [en, zh] of uncut) expect(zh.match(/\d+/g)).toEqual(en.match(/\d+/g))
    expect(guideStaticName('Uncut Skill Gem')).toBe(false)
    expect(() => staticNames(snapshot, locale === 'zh-CN' ? 'zh-TW' : 'zh-CN')).toThrow('静态名称')
  },
)

async function fixture({ terms } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'guide-dict-'))
  const write = async (file, value) => {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true })
    await writeFile(path.join(root, file), JSON.stringify(value))
  }
  await write('data/l10n/static-names.zh-CN.json', {
    _meta: {
      tier: 'primary',
      gameVersion: 'unknown',
      locale: 'zh-CN',
      count: 5,
      sources: ['en', 'zh-CN'].map((locale) => ({ locale, sha256: 'a'.repeat(64) })),
    },
    runes: ['Test Rune'],
    entries: [
      ['Test Rune', '测试符文'],
      ['Uncut Skill Gem (Level 1)', '未切割的技能宝石（等级 1）'],
      ['Unrelated', '无关项'],
      ['Spirit', '精魂'],
      ['Waystone', '引路石'],
    ],
  })
  for (const name of ['quest-names', 'keyword-names', 'npc-names'])
    await write(`data/l10n/guide/${name}.zh-CN.json`, {
      _meta: { locale: 'zh-CN', tier: 'gray', gameVersion: '0.5.5', count: 1 },
      entries: [['Quest', '任务']],
    })
  await write('data/l10n/guide/reader-names.zh-CN.json', {
    _meta: { locale: 'zh-CN', tier: 'gray', gameVersion: '0.5.5', count: 1 },
    entries: [['quest:Medallion', '浮雕纹饰']],
  })
  await write('data/l10n/guide/gem-details.zh-CN.json', {
    _meta: { locale: 'zh-CN', tier: 'gray', gameVersion: '0.5.5', count: 1 },
    entries: [['Hit.', '击中。']],
  })
  await write('data/dict/zh-CN/gems.json', {
    _meta: { tier: 'gray', gameVersion: '0.5.5' },
    entries: {
      SkillGemContagion: { en: 'Contagion', text: '瘟疫' },
      SkillGemX: { en: 'Same', text: 'Same' },
      SupportGemWrong: { en: 'Remnant Potency III', text: '痕跡強度 II' },
      SupportGemCorrect: { en: 'Minion Splash II', text: '召喚物擴散II' },
    },
  })
  await write('data/dict/zh-CN/passives.json', {
    _meta: { tier: 'gray', gameVersion: '0.5.5' },
    entries: {
      A: { en: 'Spirit', text: '精神' },
      B: { en: 'Spirit', text: '精魂' },
      C: { en: 'SIX', text: '六' },
      D: { en: 'Wiki', text: '[[x]]' },
      E: { en: ' Padded ', text: ' 留白 ' },
      F: { en: 'contagion', text: '瘟疫' },
      G: { en: 'Deadeye', text: '锐眼' }, // 与升华同名同译的天赋节点（真实数据里每个升华都有一个）
    },
  })
  await write('data/dict/zh-CN/items.json', {
    _meta: { tier: 'gray', gameVersion: '0.5.5' },
    bases: { 'Amethyst Charm': '紫晶咒符' },
    uniques: { 'Ab Aeterno': '无始之时' },
  })
  await write('data/dict/_overrides/ascendancies.json', {
    _meta: {},
    entries: { Ranger1: { en: 'Deadeye', class: 'Ranger', 'zh-CN': '锐眼', 'zh-TW': '銳眼' } },
  })
  await write('data/dict/_overrides/classes.json', {
    _meta: {},
    entries: { Ranger: { en: 'Ranger', 'zh-CN': '游侠', 'zh-TW': '遊俠' } },
  })
  await write(
    'data/l10n/guide/terms.zh-CN.json',
    terms ?? {
      _meta: { tier: 'manual', locale: 'zh-CN', gameVersion: '0.5.5' },
      entries: [{ id: 'kw:spirit', en: 'Spirit', zh: '精魂', kind: 'keyword' }],
    },
  )
  await write('data/l10n/guide/abbreviations.zh-CN.json', {
    _meta: { tier: 'manual', locale: 'zh-CN', gameVersion: '0.5.5' },
    entries: [{ en: 'ES', note: 'Energy Shield，能量护盾' }],
  })
  return root
}

describe('buildGuideDictionary', () => {
  it('天赋只用完整同译的标题，同名异译与部分占位的组均保留英文', async () => {
    const root = await fixture()
    onTestFinished(() => rm(root, { recursive: true, force: true }))
    const file = 'data/dict/zh-CN/passives.json'
    const passives = {
      _meta: { tier: 'gray', gameVersion: '0.5.5' },
      entries: {
        a: { en: 'Twin', text: '甲' },
        b: { en: 'Twin', text: '乙' },
        c: { en: 'Twin ', text: '乙' },
        d: { en: 'Mixed', text: '丙' },
        f: { en: 'Clear', text: '丁' },
      },
      originals: { e: 'Mixed' },
    }
    await writeFile(path.join(root, file), JSON.stringify(passives))
    const dict = await buildGuideDictionary(root, path.join(root, 'out.json'))
    expect(dict.entries.filter((e) => e.kind === 'passive')).toMatchObject([
      { en: 'Clear', zh: '丁', provenance: { path: file } },
    ])
    expect(dict.originalNames).toEqual(expect.arrayContaining(['Twin', 'Mixed']))
  })

  it('合并各表、过滤脏数据、保留歧义、写入哈希与来源', async () => {
    const root = await fixture()
    const out = path.join(root, 'out/guide-dictionary.json')
    await buildGuideDictionary(root, out)
    const dict = JSON.parse(await readFile(out, 'utf8'))
    expect(dict.schemaVersion).toBe(1)
    expect(dict.locale).toBe('zh-CN')
    expect(dict.hash).toMatch(/^[0-9a-f]{16}$/)
    const ids = dict.entries.map((e) => e.id)
    expect(ids).toContain('gem:SkillGemContagion')
    expect(ids).not.toContain('gem:SkillGemX') // zh === en
    expect(ids).not.toContain('gem:SupportGemWrong') // 完整名称也不能采用错阶译名
    expect(ids).toContain('gem:SupportGemCorrect')
    expect(ids).not.toContain('passive:C') // 全大写
    expect(ids).not.toContain('passive:D') // wiki 标记
    expect(ids).toContain('passive:F') // 名称相同但来源身份不同，不丢弃
    expect(ids).not.toContain('asc:Ranger1')
    expect(ids).not.toContain('class:Ranger')
    expect(ids).toContain('passive:G')
    expect(dict.entries.find((e) => e.id === 'passive:E')).toMatchObject({
      en: 'Padded',
      zh: '留白',
    })
    expect(
      dict.entries
        .filter((e) => e.en === 'Spirit')
        .map((e) => `${e.id}=${e.zh}`)
        .sort(),
    ).toEqual(['kw:spirit=精魂'])
    expect(dict.originalNames).toContain('Spirit')
    expect(dict.entries.find((e) => e.id === 'kw:spirit')).toMatchObject({
      kind: 'keyword',
      tier: 'manual',
    })
    expect(dict.entries.find((e) => e.id === 'base:Amethyst Charm')).toMatchObject({
      kind: 'base',
      tier: 'gray',
    })
    expect(dict.abbreviations).toEqual([{ en: 'ES', note: 'Energy Shield，能量护盾' }])
    expect(dict.sources.every((s) => /^[0-9a-f]{64}$/.test(s.sha256))).toBe(true)
  })

  it('--no-gray 跳过灰区来源，也不引入手工升华', async () => {
    const root = await fixture()
    const out = path.join(root, 'out/g.json')
    await buildGuideDictionary(root, out, { allowGray: false })
    const dict = JSON.parse(await readFile(out, 'utf8'))
    expect(dict.allowGray).toBe(false)
    expect(dict.entries.some((e) => e.tier === 'gray')).toBe(false)
    expect(dict.entries.map((e) => e.id).sort()).toEqual(['kw:spirit'])
  })

  it('相同输入两次构建结果逐字节相同', async () => {
    const root = await fixture()
    await buildGuideDictionary(root, path.join(root, 'a.json'))
    await buildGuideDictionary(root, path.join(root, 'b.json'))
    expect(await readFile(path.join(root, 'a.json'), 'utf8')).toBe(
      await readFile(path.join(root, 'b.json'), 'utf8'),
    )
  })
})

it('人工匹配例外随构建保留并改变词典哈希；无效例外被拒绝', async () => {
  const entry = { id: 'kw:waystone', en: 'Waystone', zh: '引路石', kind: 'keyword' }
  const build = async (change) => {
    const root = await fixture({
      terms: {
        _meta: { tier: 'manual', locale: 'zh-CN', gameVersion: '0.5.5' },
        entries: [{ ...entry, ...change }],
      },
    })
    const out = path.join(root, 'out/g.json')
    await buildGuideDictionary(root, out)
    return JSON.parse(await readFile(out, 'utf8'))
  }
  const before = await build({})
  const after = await build({ matchWithoutContext: true })
  expect(after.entries.find((e) => e.id === entry.id).matchWithoutContext).toBe(true)
  expect(after.hash).not.toBe(before.hash)
  expect(() => validateGuideDictionary(after)).not.toThrow()
  for (const change of [
    { matchWithoutContext: 'true' },
    { matchWithoutContext: true, kind: 'jargon' },
  ]) {
    await expect(build(change)).rejects.toThrow('匹配例外')
  }
  const invalid = { ...after, entries: [{ ...entry, tier: 'gray', matchWithoutContext: true }] }
  expect(() => validateGuideDictionary(invalid)).toThrow('匹配例外')
})

it('每个正文名称可追溯到独立来源身份，来源更新使身份摘要变化', async () => {
  const root = await fixture()
  const before = await buildGuideDictionary(root, path.join(root, 'a.json'))
  const gem = before.entries.find((e) => e.id === 'gem:SkillGemContagion')
  expect(gem.provenance).toMatchObject({
    path: 'data/dict/zh-CN/gems.json',
    sourceId: 'SkillGemContagion',
    locale: 'zh-CN',
    purpose: 'guide-name',
    version: '0.5.5',
  })
  expect(gem.provenance.sha256).toMatch(/^[0-9a-f]{64}$/)
  const file = path.join(root, 'data/dict/zh-CN/gems.json')
  const data = JSON.parse(await readFile(file, 'utf8'))
  data._meta.fetchedAt = '2026-12-15'
  await writeFile(file, JSON.stringify(data))
  const after = await buildGuideDictionary(root, path.join(root, 'b.json'))
  expect(after.hash).not.toBe(before.hash)
  expect(after.entries.find((e) => e.id === gem.id).provenance.sha256).not.toBe(
    gem.provenance.sha256,
  )
})

it('只打包本服静态名称，旧说明与未核实的人物表不参与', async () => {
  const root = await fixture()
  const out = path.join(root, 'out.json')
  const file = path.join(root, 'data/l10n/guide/gem-details.zh-CN.json')
  const data = {
    _meta: { locale: 'zh-CN', tier: 'gray', gameVersion: '0.5.5', count: 1 },
    entries: [['Spin quickly.', '快速旋转。']],
  }
  await writeFile(file, JSON.stringify(data))
  const dict = await buildGuideDictionary(root, out)
  expect(dict.readerNames).toEqual([])
  expect(dict.details).toEqual([
    ['Test Rune', '测试符文'],
    ['Uncut Skill Gem (Level 1)', '未切割的技能宝石（等级 1）'],
  ])
  expect(dict.entries.some((e) => e.en === 'Spin quickly.')).toBe(false)
  expect((await buildGuideDictionary(root, out, { allowGray: false })).details).toEqual([
    ['Test Rune', '测试符文'],
    ['Uncut Skill Gem (Level 1)', '未切割的技能宝石（等级 1）'],
  ])
})

it('手工表标错游戏版本时阻止打包', async () => {
  const root = await fixture({
    terms: { _meta: { tier: 'manual', gameVersion: '0.4' }, entries: [] },
  })
  await expect(buildGuideDictionary(root, path.join(root, 'out.json'))).rejects.toThrow('版本')
})

it('手工表不能覆盖官方用语或自行补名', async () => {
  for (const en of ['Test Rune', 'Unknown Rune']) {
    const root = await fixture({
      terms: {
        _meta: { tier: 'manual', locale: 'zh-CN', gameVersion: '0.5.5' },
        entries: [{ id: 'kw:bad', en, zh: '自拟', kind: 'keyword' }],
      },
    })
    await expect(buildGuideDictionary(root, path.join(root, 'g.json'))).rejects.toThrow('官方')
  }
})

it.each(['zh-CN', 'zh-TW'])('正式 %s 攻略保留三类原名，关闭灰区仍能保护正文', async (locale) => {
  const root = path.resolve(import.meta.dirname, '../../..')
  const dir = await mkdtemp(path.join(tmpdir(), 'guide-originals-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  for (const allowGray of [true, false]) {
    const dict = await buildGuideDictionary(root, path.join(dir, 'out.json'), { locale, allowGray })
    expect(dict.entries.some((t) => ['gem', 'base', 'unique'].includes(t.kind))).toBe(false)
    expect(dict.entries.some((t) => t.kind === 'passive')).toBe(allowGray)
    const matcher = createMatcher(dict)
    const names = ['Fireball', 'Crystal Focus', 'Windripper', 'Elemental Surge', 'Leylines']
    for (const name of names) {
      expect(dict.originalNames).toContain(name)
      const text = 'Use ' + name + '.'
      const prepared = prepareBlock(
        { id: 'p', kind: 'paragraph', text, entities: [[4, text.length - 1]] },
        matcher,
      )
      expect(prepared.tokens).toEqual([name])
      expect(prepared.terms).toEqual([])
      expect(prepared.protectedText).toBe('Use ⟦0⟧.')
    }
  }
})

it('完整构建和单独打包均按灰区总开关执行，关闭 PoE2DB 仍保留天赋', () => {
  expect(grayEnabled([], { DICT_ENABLE_POE2DB: '0' })).toBe(true)
  expect(grayEnabled([], { DICT_ENABLE_GRAY: '0' })).toBe(false)
  expect(grayEnabled([], { DICT_ENABLE_GRAY: 'false' })).toBe(false)
  expect(grayEnabled(['--no-gray'], {})).toBe(false)
})
