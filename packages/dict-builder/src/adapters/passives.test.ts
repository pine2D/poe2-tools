import { describe, expect, it } from 'vitest'
import {
  officialNodes,
  parseWeGame,
  projectGrants,
  projectTitles,
  resourceFile,
} from './passiveSources'
import { buildPassivesDict, identityDigest, snapshotDigest } from './passives'

const base = { 1: { id: 'a', skill: 1, name: 'One' }, 2: { id: 'b', skill: 2, name: 'One' } }
const local = { 1: { id: 'a', skill: 1, name: ' [x|甲] ' }, 2: { id: 'b', skill: 2, name: '占位' } }
const meta = {
  tier: 'gray' as const,
  gameVersion: '1.0',
  locale: 'zh-CN' as const,
  url: 'https://wegame.gtimg.com/g.12-r.345/helper/poe2/assets/tree-test.js',
  fetchedAt: '2026-12-22T00:00:00Z',
  sha256: 'a'.repeat(64),
  clientPatch: null,
}

describe('主树来源', () => {
  it('只读取静态导出，排除替换区，拒绝表达式及重复编号', () => {
    const src = 'const a={1:{id:"a",skill:1,name:"甲"}},b={};export{a as nodes,b as skillOverrides}'
    expect(parseWeGame(src)).toMatchObject({ 1: { id: 'a', skill: 1, name: '甲' } })
    expect(() => parseWeGame(src.replace('"甲"', 'run()'))).toThrow()
    expect(() => parseWeGame(src.replace('export', 'a[1].name="乙";export'))).toThrow()
    expect(() => parseWeGame(src.replace('b={}', 'b=update(a)'))).toThrow()
    expect(() => parseWeGame(src.replace('1:{', '1:{},1:{'))).toThrow()
    expect(() => parseWeGame('const a={};export{a as skillOverrides}')).toThrow()
  })
  it('动态入口只能指向指定目录中的单一脚本', () => {
    expect(resourceFile('import("./tree-name_2.js")', 'tree')).toBe('tree-name_2.js')
    expect(() => resourceFile('import("https://untrusted.test/tree-name.js")', 'tree')).toThrow()
    expect(() => resourceFile('import("./tree-a.js");import("./tree-b.js")', 'tree')).toThrow()
  })
  it('不接收编号不一致的主树或英文官网异名', () => {
    const source = { tree: 'Default', nodes: base }
    expect(() => officialNodes(source, { ...base, 1: { ...base[1], name: 'Other' } })).toThrow()
    expect(() =>
      officialNodes({ ...source, nodes: { ...base, 1: { ...base[1], skill: 3 } } }, base),
    ).toThrow()
    expect(() =>
      officialNodes({ ...source, nodes: { ...base, 2: { ...base[2], id: 'a' } } }, base),
    ).toThrow()
  })
  it('占位、缺项、对象不符都保留英文身份，树外节点不参与', () => {
    const ref = officialNodes({ tree: 'Default', nodes: base }, base)
    for (const other of [
      { 2: local[2] },
      {},
      { 2: { ...local[2], id: 'different', name: '乙' } },
    ]) {
      const s = projectTitles(
        ref,
        { 1: local[1], 3: { skill: 3, id: 'c', name: '丙' }, ...other },
        meta,
      )
      const { dict } = buildPassivesDict(s)
      expect(dict.entries).toEqual({ a: { en: 'One', text: '甲' } })
      expect(dict.originals).toEqual({ b: 'One' })
      expect(identityDigest(s.entries)).toBe(
        identityDigest(projectTitles(ref, local, meta).entries),
      )
      const refFile = { ...meta, tag: '1.0.0', blob: 'c'.repeat(40) }
      expect(
        snapshotDigest({ ...s, entries: { ...s.entries, 1: ['a', 'One', '其他'] } }, refFile, meta),
      ).not.toBe(snapshotDigest(s, refFile, meta))
    }
  })
})

describe('天赋授予的宝石', () => {
  const id = 'Metadata/Items/Gem/Test'
  const gem = (baseType: string, icon = 'one') => ({
    baseType,
    typeLine: baseType,
    frameTypeId: 'Gem',
    realm: 'poe2',
    support: false,
    gemSkill: `https://web.poecdn.com/gen/image/${icon}.png`,
  })
  const node = { id: 'a', skill: 1, name: 'One' }
  const ref = officialNodes({ tree: 'Default', nodes: base }, base)
  const en = { 1: { ...node, variantEffects: [{ effect: 55, grantedSkill: gem('Name') }] } }
  const ids = parseWeGame(
    'const a={1:{id:"a",skill:1,variantEffects:[{effect:44},{effect:55,grantedSkill:"Metadata/Items/Gem/Test"}]}};export{a as nodes}',
  )
  const tw = { ...node, name: '甲', variantEffects: [{ effect: 55, grantedSkill: gem('乙') }] }
  it('依据 effect 对齐乱序分支，不借同节点标题或其他分支', () => {
    const collect = (n: typeof tw) => projectGrants(ref, en, en, ids, { 1: n })
    expect(collect(tw)).toEqual([['1', 55, id, 'Name', '乙']])
    for (const change of [
      { id: 'x' },
      { variantEffects: [] },
      { variantEffects: [{ effect: 44, grantedSkill: gem('乙') }] },
      { variantEffects: [{ effect: 55, grantedSkill: gem('乙', 'two') }] },
      { variantEffects: [{ effect: 55, grantedSkill: { ...gem('乙'), typeLine: '丙' } }] },
    ]) {
      expect(() => collect({ ...tw, ...change })).toThrow()
    }
    expect(() =>
      collect({ ...tw, variantEffects: [...tw.variantEffects, ...tw.variantEffects] }),
    ).toThrow()
  })
  it('同 ID 冲突、占位或标记不完整时整个 ID 无译名，拒绝跨服或短 ID', () => {
    const snapshot = projectTitles(ref, local, { ...meta, locale: 'zh-TW' })
    for (const text of ['丙', '[DNT]乙', '[x|乙]', '占位', 'Name']) {
      snapshot.grants = {
        idSource: meta,
        rows: [
          ['1', null, id, 'Name', '乙'],
          ['2', null, id, 'Name', text],
        ],
      }
      expect(buildPassivesDict(snapshot).grants?.entries).toEqual({})
    }
    expect(() => buildPassivesDict({ ...snapshot, _meta: meta })).toThrow()
    snapshot.grants = { idSource: meta, rows: [['1', null, 'Test', 'Name', '乙']] }
    expect(() => buildPassivesDict(snapshot)).toThrow()
  })
})
