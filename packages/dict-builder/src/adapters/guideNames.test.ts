import { expect, it } from 'vitest'
import { alignNames, parseNames } from './guideNames'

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
