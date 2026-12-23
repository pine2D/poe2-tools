import { expect, it } from 'vitest'
import { alignNames, parseNames } from './guideNames'

it('人物只认本站当前语种的 NPC 链接，不能把其他类别、异服或社区正文带进来', () => {
  const a = (href: string, label: string) => `<a class="NPCs" href="${href}">${label}</a>`
  const us = parseNames(a('/us/Una', 'Una') + a('/us/Ange', 'Ange'), 'npc', 'us')
  const cn = parseNames(
    a('/cn/Una', '乌娜') +
      a('/tw/Una', '異服') +
      a('//other/Una', '外站') +
      '<a class="Quest" href="/cn/Ange">任务名</a>' +
      '<h4 data-tabname="Community Wiki">Wiki</h4>' +
      a('/cn/Ange', '非列表'),
    'npc',
    'cn',
  )
  expect(alignNames(us, cn)).toEqual([['Una', '乌娜']])
  expect(parseNames(a('/us/Una', 'Una')).size).toBe(0)
})

it('以类别和链接标识匹配，跳过异类、冲突译名、占位和未翻译名称', () => {
  const en = parseNames(
    '<a class="Quest" href="A">Wolf</a><a class="Quest" href="B">Wolf</a><a class="NPCs" href="C">Mary</a><a class="Quest" href="D">A&amp;B</a><a class="Quest" href="E">New</a>',
  )
  const cn = parseNames(
    '<a class="Quest" href="B">狼王</a><a class="Quest" href="A">狼</a><a class="Quest" href="C">玛丽</a><a href="D" class="Quest">任务</a><a class="Quest" href="E">New</a>',
  )
  expect(alignNames(en, cn)).toEqual([['A&B', '任务']])
})
it('章节页使用游戏区域表，忽略后附社区百科的异译，表内冲突仍然跳过', () => {
  const link = (name: string) => `<a class="WorldAreas" href="Harbour">${name}</a>`
  const en = parseNames(link('Harbour'))
  const cn = parseNames(
    link('港口') +
      '<h4 class="card-header" data-tabname="Community Wiki">Community Wiki</h4>' +
      link('港湾'),
  )
  expect(alignNames(en, cn)).toEqual([['Harbour', '港口']])
  expect(alignNames(en, parseNames(link('港口') + link('港湾')))).toEqual([])
})

it('候选名称按页面原文解码，保留未知实体', () => {
  const names = parseNames(
    '<a class="NPCs" href="/us/Una">A&amp;B&#246;&#xe9;&quot;&unknown;</a>',
    'npc',
    'us',
  )
  expect([...names.values()].map((v) => [...v])).toEqual([['A&Böé"&unknown;']])
})
