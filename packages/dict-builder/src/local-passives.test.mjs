import {
  buildDictIndex,
  describeBuild,
  parseDictBundle,
  serializeBuildFile,
  translateBuild,
} from '@poe2-tools/build-core'
import { expect, it } from 'vitest'
import { projectPassives } from './local-passives.mjs'

const base = {
  _meta: { gameVersion: '1.0' },
  entries: {},
  originals: { a: 'Twin', b: 'Twin', c: 'Missing', d: 'Marker' },
}
const sample = {
  locale: 'zh-CN',
  source: { page: 'https://example.org/', fetchedAt: '2026-12-22' },
  reference: { tag: '1.0.0' },
  nodes: ['甲', '乙', '占位', '[Example|丙] '].map((name, hash) => {
    const [id, gggName] = Object.entries(base.originals)[hash]
    return { hash, id, name, gggName, webEnglish: gggName, gggSection: 'nodes', status: '有标题' }
  }),
  skillOverrides: [{ id: 'c', name: '不可借用' }],
}

it('构筑只用对应节点的标题，同名不串用，原文和替换天赋不回填占位', () => {
  const passives = projectPassives(base, sample, 'zh-CN')
  expect(passives._meta.count).toBe(3)
  expect(passives.originals).toEqual({ c: 'Missing' })
  const result = parseDictBundle({ locale: 'zh-CN', passives })
  expect(result.ok).toBe(true)
  const build = { passives: ['a', { id: 'b' }, 'c', 'd'] }
  const index = buildDictIndex(result.bundle)
  const preview = describeBuild(build, index)
  expect(preview.passives.map((p) => p.text)).toEqual(['甲', '乙', null, '丙'])
  expect(preview.passives[2].en).toBe('Missing')
  expect(JSON.parse(serializeBuildFile(translateBuild(build, index).build))).toEqual(build)
  expect(build.passives).toEqual(['a', { id: 'b' }, 'c', 'd'])
})

it('不跨服或跨版本，拒绝重复编号、重复 ID、英名不符和替换天赋混入主树', () => {
  const project = (patch) => projectPassives(base, { ...sample, ...patch }, 'zh-CN')
  expect(() => project({ locale: 'zh-TW' })).toThrow()
  expect(() => project({ reference: { tag: '1.1.0' } })).toThrow()
  for (const change of [
    { hash: 1 },
    { id: 'b' },
    { webEnglish: 'Other' },
    { gggSection: 'skillOverrides' },
  ])
    expect(() =>
      project({ nodes: [{ ...sample.nodes[0], ...change }, ...sample.nodes.slice(1)] }),
    ).toThrow()
})
