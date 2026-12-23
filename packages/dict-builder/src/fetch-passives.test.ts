import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import {
  buildPassivesDict,
  readPassives,
  referenceUrl,
  WEB_TREE,
  WEGAME,
} from './adapters/passives'
import { collectPassives, compactSnapshot, compareTitles } from './fetch-passives'

it('从动态入口生成双服主树候选，离线重放核对响应和 GGG 文件身份', async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'dict-tree-'))
  try {
    const id = 'Metadata/Items/Gem/Example'
    const awarded = (name: string) => {
      const item = {
        baseType: name,
        typeLine: name,
        realm: 'poe2',
        frameTypeId: 'Gem',
        support: false,
        gemSkill: 'https://web.poecdn.com/gen/image/test.png',
      }
      return {
        grantedSkill: item,
        variantEffects: [{ effect: 9, grantedSkill: item }, { effect: 12 }],
      }
    }
    const nodes = {
      1: { id: 'a', skill: 1, name: 'Shared', ...awarded('Example') },
      2: { id: 'b', skill: 2, name: 'Shared' },
    }
    const ggg = JSON.stringify({
      tree: 'Default',
      nodes,
      skillOverrides: { 3: { id: 'c', skill: 3, name: 'Excluded', ...awarded('Other') } },
    })
    const blob = createHash('sha1')
      .update(`blob ${Buffer.byteLength(ggg)}\0${ggg}`)
      .digest('hex')
    const base = 'https://wegame.gtimg.com/g.1-r.ab/helper/poe2/assets/'
    const site = (data: unknown) =>
      JSON.stringify({ context: { data: { tree: 'Default', nodes: data } } })
    const resources = new Map([
      [referenceUrl('1.0.0', blob, '1.0'), ggg],
      [WEB_TREE.en, site(nodes)],
      [
        WEB_TREE['zh-TW'],
        site({ 1: { ...nodes[1], name: '甲', ...awarded('丙') }, 2: { ...nodes[2], name: '乙' } }),
      ],
      [WEGAME, `<script type="module" src="${base}index-aaaa.js"></script>`],
      [`${base}index-aaaa.js`, 'import("./passive-tree-bbbb.js")'],
      [`${base}passive-tree-bbbb.js`, 'import "./index.vue_vue_type_style_index_0_lang-cccc.js"'],
      [`${base}index.vue_vue_type_style_index_0_lang-cccc.js`, 'import("./tree-dddd.js")'],
      [
        `${base}tree-dddd.js`,
        'const t={1:{id:"a",skill:1,name:"甲",grantedSkill:"Metadata/Items/Gem/Example",variantEffects:[{effect:12},{effect:9,grantedSkill:"Metadata/Items/Gem/Example"}]}};export{t as nodes}',
      ],
    ])
    const load = (offline: boolean, id = blob) =>
      collectPassives('1.0', '1.0.0', id, {
        cacheDir,
        today: '2026-12-23',
        ua: 'test',
        offline,
        fetchImpl: async (url) => {
          if (offline) throw Error('离线不应访问网络')
          const body = resources.get(url)
          if (!body) throw Error(`未知测试请求 ${url}`)
          return { ok: true, status: 200, text: async () => body, headers: { get: () => null } }
        },
      })
    const first = await load(false)
    expect(await load(true)).toEqual(first)
    const cn = first.snapshots['zh-CN'],
      tw = first.snapshots['zh-TW']
    expect(buildPassivesDict(cn).dict.originals).toEqual({ b: 'Shared' })
    expect(compareTitles(cn, cn).incomplete).toEqual(['shared'])
    expect(compareTitles(tw, tw).ambiguous).toEqual(['shared'])
    expect(cn.grants).toBeUndefined()
    expect(tw.grants?.idSource.sha256).toBe(cn._meta.sha256)
    const rows = [
      ['1', null, id, 'Example', '丙'],
      ['1', 9, id, 'Example', '丙'],
    ]
    expect(tw.grants?.rows).toEqual(rows)
    expect(compareTitles(cn, tw).grantChanges).toEqual({ added: rows, removed: [] })
    expect(compareTitles(tw, cn).grantChanges).toEqual({ added: [], removed: rows })
    expect(compareTitles(tw, tw).grantChanges).toEqual({ added: [], removed: [] })
    await writeFile(join(cacheDir, 'passives.json'), JSON.stringify(first.manifest))
    const snapshot = join(cacheDir, 'passives.zh-TW.json')
    await writeFile(snapshot, compactSnapshot(tw))
    const approved = await readPassives(cacheDir, 'zh-TW', '1.0')
    expect(approved.grants?.entries).toEqual({ [id]: { en: 'Example', text: '丙' } })
    expect(approved.audit).toMatchObject({ grantRows: 2, grantedGems: 1 })
    await writeFile(snapshot, compactSnapshot(tw).replace('"丙"', '"丁"'))
    await expect(readPassives(cacheDir, 'zh-TW', '1.0')).rejects.toThrow('核准清单')
    await expect(load(true, '1'.repeat(40))).rejects.toThrow('blob')
    const file = join(cacheDir, 'zh-TW-2026-12-23.json')
    await writeFile(file, `${await readFile(file, 'utf8')} `)
    await expect(load(true)).rejects.toThrow('缓存')
  } finally {
    await rm(cacheDir, { recursive: true, force: true })
  }
})
