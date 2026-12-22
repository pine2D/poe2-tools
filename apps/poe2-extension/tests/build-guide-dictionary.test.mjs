// @vitest-environment node
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildGuideDictionary } from '../scripts/build-guide-dictionary.mjs'
import { validateGuideDictionary } from '../scripts/check.mjs'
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
      count: 3,
      sources: ['en', 'zh-CN'].map((locale) => ({ locale, sha256: 'a'.repeat(64) })),
    },
    runes: ['Test Rune'],
    entries: [
      ['Test Rune', '测试符文'],
      ['Uncut Skill Gem (Level 1)', '未切割的技能宝石（等级 1）'],
      ['Unrelated', '无关项'],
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
    expect(ids).toContain('asc:Ranger1') // 同名同译的升华与天赋来源均保留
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
    ).toEqual(['kw:spirit=精魂', 'passive:A=精神', 'passive:B=精魂'])
    expect(dict.entries.find((e) => e.id === 'kw:spirit')).toMatchObject({
      kind: 'keyword',
      tier: 'manual',
    })
    expect(dict.entries.find((e) => e.id === 'asc:Ranger1')).toMatchObject({
      en: 'Deadeye',
      zh: '锐眼',
      tier: 'manual',
    })
    expect(dict.entries.find((e) => e.id === 'class:Ranger')).toMatchObject({ zh: '游侠' })
    expect(dict.entries.find((e) => e.id === 'base:Amethyst Charm')).toMatchObject({
      kind: 'base',
      tier: 'gray',
    })
    expect(dict.abbreviations).toEqual([{ en: 'ES', note: 'Energy Shield，能量护盾' }])
    expect(dict.sources.every((s) => /^[0-9a-f]{64}$/.test(s.sha256))).toBe(true)
  })

  it('--no-gray 跳过 gray 表但保留手工与升华', async () => {
    const root = await fixture()
    const out = path.join(root, 'out/g.json')
    await buildGuideDictionary(root, out, { allowGray: false })
    const dict = JSON.parse(await readFile(out, 'utf8'))
    expect(dict.allowGray).toBe(false)
    expect(dict.entries.some((e) => e.tier === 'gray')).toBe(false)
    expect(dict.entries.map((e) => e.id).sort()).toEqual([
      'asc:Ranger1',
      'class:Ranger',
      'kw:spirit',
    ])
  })

  it('exclude 名单去掉同名（忽略大小写）的非手工条目，手工条目保留', async () => {
    const root = await fixture({
      terms: {
        _meta: { tier: 'manual', locale: 'zh-CN', gameVersion: '0.5.5' },
        exclude: ['spirit', 'Contagion'],
        entries: [{ id: 'kw:spirit', en: 'Spirit', zh: '精魂', kind: 'keyword' }],
      },
    })
    const base = await buildGuideDictionary(await fixture(), path.join(root, 'base.json'))
    const out = path.join(root, 'out/g.json')
    const result = await buildGuideDictionary(root, out)
    const dict = JSON.parse(await readFile(out, 'utf8'))
    const ids = dict.entries.map((e) => e.id)
    expect(ids).not.toContain('passive:A')
    expect(ids).not.toContain('passive:B')
    expect(ids).not.toContain('gem:SkillGemContagion')
    expect(ids).toContain('kw:spirit')
    expect(ids).toContain('base:Amethyst Charm')
    expect(result.excluded).toBe(4)
    expect(dict).not.toHaveProperty('excluded')
    expect(dict.hash).not.toBe(base.hash)
  })

  it('exclude 不是字符串数组时报错', async () => {
    const root = await fixture({
      terms: {
        _meta: { tier: 'manual', locale: 'zh-CN', gameVersion: '0.5.5' },
        exclude: 'Spirit',
        entries: [],
      },
    })
    await expect(buildGuideDictionary(root, path.join(root, 'g.json'))).rejects.toThrow('排除名单')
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

it('详情独立于术语表，可关闭灰区源，拒绝跨版本混用', async () => {
  const root = await fixture()
  const out = path.join(root, 'out.json')
  const file = path.join(root, 'data/l10n/guide/gem-details.zh-CN.json')
  const data = {
    _meta: { locale: 'zh-CN', tier: 'gray', gameVersion: '0.5.5', count: 1 },
    entries: [['Spin quickly.', '快速旋转。']],
  }
  await writeFile(file, JSON.stringify(data))
  const dict = await buildGuideDictionary(root, out)
  expect(dict.readerNames).toEqual([
    ['quest:Medallion', '浮雕纹饰'],
    ['quest:Quest', '任务'],
    ['tooltip:Quest', '任务'],
    ['npc:Quest', '任务'],
  ])
  expect((await buildGuideDictionary(root, out, { allowGray: false })).readerNames).toEqual([])
  expect(dict.details).toEqual([
    ['Test Rune', '测试符文'],
    ['Uncut Skill Gem (Level 1)', '未切割的技能宝石（等级 1）'],
    ...data.entries,
  ])
  expect(dict.entries.some((e) => e.en === 'Spin quickly.')).toBe(false)
  expect((await buildGuideDictionary(root, out, { allowGray: false })).details).toEqual([
    ['Test Rune', '测试符文'],
    ['Uncut Skill Gem (Level 1)', '未切割的技能宝石（等级 1）'],
  ])
  data._meta.gameVersion = '0.5.6'
  await writeFile(file, JSON.stringify(data))
  await expect(buildGuideDictionary(root, out)).rejects.toThrow('宝石说明')
})

it('手工表标错游戏版本时阻止打包', async () => {
  const root = await fixture({
    terms: { _meta: { tier: 'manual', gameVersion: '0.4' }, entries: [] },
  })
  await expect(buildGuideDictionary(root, path.join(root, 'out.json'))).rejects.toThrow('版本')
})
