import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { createLexicon } from '../../../packages/l10n-core/src/index'
import { createGameLexicon } from '../../../packages/l10n-core/src/stats'
import { buildDictionary } from '../scripts/build-dictionary.mjs'
import { prepareImport } from '../src/adapters/coe-beta/import'
import { realmTerms } from '../src/content/locale'

const roots = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map((p) => rm(p, { recursive: true, force: true })))
})

it('CoE 按旧英文名兼容材料，国服图像冲突不借用台服或历史译名', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'coe-static-'))
  roots.push(dir)
  const { terms } = await buildDictionary(
    path.resolve(import.meta.dirname, '../../..'),
    path.join(dir, 'dictionary.json'),
    { includeTaiwan: true },
  )
  const cn = createLexicon(terms)
  expect(terms.filter((t) => t.domain === 'stat' && /\bDNT\b/.test(t.zh))).toEqual([])
  const tw = createLexicon(realmTerms(terms, 'zh-TW'))
  for (const [old, next, simplified, traditional] of [
    ['Crimson Copper', 'Sanguar Resin', '赤红之铜', '腥紅銅錠'],
    ['Crimson Leather', 'Sanguar Thread', '赤红之革', '腥紅皮革'],
    ['Crimson Silver', 'Sanguar Oil', '赤红之银', '腥紅銀錠'],
  ]) {
    expect(cn.translate(old, 'item')).toBe(simplified)
    expect(tw.translate(old, 'item')).toBe(traditional)
    expect(cn.translate(next, 'item')).toBeNull()
    expect(tw.translate(next, 'item')).toBe(traditional)
    expect(tw.search(traditional, 'item').map((x) => x.term.en)).toEqual(
      expect.arrayContaining([old, next]),
    )
  }
})
async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'coe-dict-test-'))
  roots.push(root)
  const put = async (p, data) => {
    await mkdir(path.dirname(path.join(root, p)), { recursive: true })
    await writeFile(path.join(root, p), JSON.stringify(data))
  }
  const meta = { tier: 'primary', source: 'synthetic', gameVersion: 'test' }
  const statMeta = (locale) => ({
    ...meta,
    projection: 'source-placeholders',
    decisions: [],
    sources: ['en', locale].map((locale) => ({ locale, sha256: 'a'.repeat(64) })),
  })
  await put('data/l10n/stat-decisions.json', {
    _meta: { source: 'synthetic', updatedAt: 'test' },
    entries: { 'zh-CN': [], 'zh-TW': [] },
  })
  await put('data/l10n/coe-beta/display-stats.zh-CN.json', {
    _meta: { tier: 'manual', purpose: 'display-only', source: 'synthetic', updatedAt: 'test' },
    entries: [],
  })
  await put('data/l10n/coe-beta/stat-variants.zh-CN.json', {
    _meta: { source: 'synthetic', updatedAt: 'test', gameVersion: 'test' },
    entries: [],
  })
  await put('data/dict/zh-CN/items.json', {
    _meta: { ...meta, tier: 'gray' },
    bases: { 'Runed Focus': '符文法器' },
    uniques: {},
  })
  await put('data/l10n/coe-beta/tablets.zh-CN.json', {
    _meta: { ...meta, tier: 'gray', gameVersion: 'unknown' },
    bases: { 'Expedition Tablet': '先祖秘藏石板' },
    uniques: {},
  })
  await put('data/l10n/stats/zh-CN.json', {
    _meta: statMeta('zh-CN'),
    entries: [{ id: 'res', en: '#% to Lightning Resistance', text: '闪电抗性 #%' }],
  })
  await put('data/dict/zh-TW/items.json', {
    _meta: { ...meta, tier: 'gray' },
    bases: { 'Runed Focus': '臺服自造法器' },
    uniques: {},
  })
  await put('data/l10n/stats/zh-TW.json', {
    _meta: statMeta('zh-TW'),
    entries: [{ id: 'res', en: '#% to Lightning Resistance', text: '#%閃電抗性' }],
  })
  await put('data/l10n/static-names.zh-CN.json', {
    _meta: { ...statMeta('zh-CN'), gameVersion: 'unknown', locale: 'zh-CN', count: 1 },
    entries: [['Exalted Orb', '崇高石']],
  })
  await put('data/l10n/coe-beta/legacy-static.json', {
    _meta: {
      tier: 'primary',
      gameVersion: 'unknown',
      sources: ['en', 'zh-CN', 'zh-TW'].map((locale) => ({ locale, sha256: 'b'.repeat(64) })),
    },
    entries: { 'zh-CN': { 'Old Rune': '旧符文', 'Exalted Orb': '过期名称' }, 'zh-TW': {} },
  })
  await put('data/l10n/coe-beta/ui.zh-CN.json', {
    _meta: { ...meta, tier: 'manual' },
    entries: { 'Import an item': '导入装备' },
  })
  await put('data/l10n/coe-beta/affix-names.zh-CN.json', {
    _meta: { ...meta, tier: 'manual' },
    entries: [],
  })
  await put('data/l10n/aliases.zh-CN.json', { entries: [] })
  return root
}
it('构建实际可显示和检索的资源并保留独立来源哈希', async () => {
  const root = await fixture()
  const output = path.join(root, 'out/dictionary.json')
  await buildDictionary(root, output)
  const data = JSON.parse(await readFile(output, 'utf8'))
  const lex = createLexicon(data.terms)
  expect(lex.translate('Runed Focus')).toBe('符文法器')
  expect(lex.translate('Expedition Tablet')).toBe('先祖秘藏石板')
  expect(lex.translate('+18% to Lightning Resistance')).toBe('闪电抗性 +18%')
  expect(lex.translate('Exalted Orb')).toBe('崇高石')
  expect(lex.translate('Old Rune')).toBe('旧符文')
  expect(data.terms.find((x) => x.en === 'Exalted Orb').source).toBe(
    'data/l10n/static-names.zh-CN.json',
  )
  expect(lex.translate('Import an item')).toBe('导入装备')
  expect(data.sources.every((x) => /^[a-f0-9]{64}$/.test(x.sha256))).toBe(true)
  expect(data.terms.find((x) => x.en === 'Exalted Orb').version).toBe('unknown')
})
it('历史名缺少英文来源或目标语译文时拒绝打包', async () => {
  const root = await fixture()
  const file = path.join(root, 'data/l10n/coe-beta/legacy-static.json')
  const output = path.join(root, 'out/dictionary.json')
  const original = JSON.parse(await readFile(file, 'utf8'))
  for (const mutate of [
    (d) => {
      d._meta.tier = 'gray'
    },
    (d) => {
      d._meta.sources[0].sha256 = 'invalid'
    },
    (d) => {
      d._meta.sources.shift()
    },
    (d) => {
      d.entries['zh-CN']['Old Rune'] = 'Old Rune'
    },
  ]) {
    const bad = structuredClone(original)
    mutate(bad)
    await writeFile(file, JSON.stringify(bad))
    await expect(buildDictionary(root, output)).rejects.toThrow('历史名称')
  }
})
it('关闭 gray 后覆盖旧产物且保留 primary/manual', async () => {
  const root = await fixture()
  const output = path.join(root, 'out/dictionary.json')
  await buildDictionary(root, output)
  await buildDictionary(root, output, { allowGray: false })
  const data = JSON.parse(await readFile(output, 'utf8'))
  const lex = createLexicon(data.terms)
  expect(lex.translate('Runed Focus')).toBeNull()
  expect(lex.translate('Expedition Tablet')).toBeNull()
  expect(lex.translate('Import an item')).toBe('导入装备')
  expect(lex.translate('+18% to Lightning Resistance')).toBe('闪电抗性 +18%')
  expect(data.sources.some((x) => x.tier === 'gray')).toBe(false)
  expect(data.terms.some((x) => x.inputOnly && x.domain === 'base')).toBe(false)
  expect(data.terms.some((x) => x.inputOnly && x.domain === 'stat')).toBe(true)
})
it('独立台服词典用于混合装备输入，页面仍显示国服译名并可追溯来源', async () => {
  const root = await fixture()
  const data = await buildDictionary(root, path.join(root, 'out/dictionary.json'))
  const text = `物品種類: 法器
稀有度: 魔法
臺服自造法器
--------
物品等級: 80
--------
{ 後綴屬性 "自造" (等階：1) }
+18(16-20)%閃電抗性`
  const result = prepareImport(text, data.terms)
  expect(result.ready).toBe(true)
  expect(result.english).toContain('Runed Focus')
  expect(result.english).toContain('+18(16-20)% to Lightning Resistance')
  expect(data.sources.filter((s) => s.path.includes('zh-TW'))).toHaveLength(2)
  const lex = createLexicon(data.terms)
  expect(lex.translate('+18% to Lightning Resistance')).toBe('闪电抗性 +18%')
  expect(lex.translate('Runed Focus')).toBe('符文法器')
  expect(lex.search('臺服', 'base')).toEqual([])
})
it('真实入库词典可加载，保留同一来源 ID 的不同文本形式', async () => {
  const outputRoot = await fixture()
  const root = path.resolve(import.meta.dirname, '../../..')
  const data = await buildDictionary(root, path.join(outputRoot, 'real.json'))
  const lex = createLexicon(data.terms)
  expect(lex.translate('12% increased Gold found in this Area')).toBe(
    '在此区域中可找到的金币数量提高 12%',
  )
  expect(lex.translate('12% increased Gold found in Map')).toBe('地图内找到的金币数量提高 12%')
})

it('真实扩展数据保留固定条件、来源快照和显式裁决，显示与导入拒绝错误条件', async () => {
  const outputRoot = await fixture()
  const root = path.resolve(import.meta.dirname, '../../..')
  const data = await buildDictionary(root, path.join(outputRoot, 'raw.json'))
  expect(
    data.sources.some((s) => s.path === 'data/l10n/stats/zh-CN.json' && s.snapshots?.length === 2),
  ).toBe(true)
  expect(data.terms.some((t) => t.sourceId === 'explicit.stat_1416406066' && t.preferred)).toBe(
    true,
  )
  const lex = createGameLexicon(data.terms)
  const source = 'Create a Fragment of Divinity in your Presence every 4 seconds'
  expect(lex.translate(source, 'stat')).toBe('在你的在场范围内，每 4 秒创造一个神圣碎片')
  expect(lex.translate(source.replace('4', '999'), 'stat')).toBeNull()
  expect(lex.resolveStat('在你的在场范围内，每 999 秒创造一个神圣碎片', 'toEnglish').status).toBe(
    'unmatched',
  )
  expect(lex.translate('20% increased Spirit', 'stat')).toBe('精魂提高 20%')
})

it('原始词缀中的全部特殊分类与渎灵名称用于菜单显示和中文检索', async () => {
  const outputRoot = await fixture()
  const data = await buildDictionary(
    path.resolve(import.meta.dirname, '../../..'),
    path.join(outputRoot, 'labels.json'),
  )
  const lex = createGameLexicon(data.terms)
  for (const [en, zh] of [
    ['Marksman', '神射手'],
    ['Decay', '腐蚀'],
    ['Chronomancy', '塑时术师'],
    ['Soul', '灵魂'],
    ['Berserking', '盛怒'],
    ['Destruction', '毁灭'],
    ['Ulaman', '乌拉曼'],
    ['Amanamu', '阿曼娜姆'],
    ['Kurgal', '古加尔'],
  ]) {
    expect(lex.translate(en, 'ui')).toBe(zh)
    expect(lex.search(zh, 'ui').some((c) => c.term.en === en)).toBe(true)
  }
  expect(lex.translate('Prefix modifier "Rotund"', 'ui')).toBe('前缀属性 "丰腴的"')
})

it('实际四条人工持续伤害展示翻译独立登记，不能流入导入词典', async () => {
  const root = path.resolve(import.meta.dirname, '../../..')
  const out = await mkdtemp(path.join(tmpdir(), 'display-stats-'))
  roots.push(out)
  const dict = await buildDictionary(root, path.join(out, 'dictionary.json'))
  const terms = dict.terms.filter((t) => t.displayOnly)
  expect(terms).toHaveLength(4)
  const lex = createGameLexicon(terms)
  for (const t of terms) {
    expect(t.sourceId).toBeUndefined()
    expect(lex.translate(t.en, 'stat')).toBe(t.zh)
    expect(lex.resolveStat(t.zh.replace('#', '12'), 'toEnglish').status).toBe('unmatched')
  }
})
