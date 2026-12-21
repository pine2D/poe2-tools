import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildDictIndex, type DictBundle } from '../../../../../../../packages/build-core/src/index'
import {
  miniBundle,
  miniIndex,
} from '../../../../../../../packages/build-core/src/testing/miniDict'
import type { LoadedDict } from '../../../../shared/dict/loadDict'
import { EXAMPLE_SERIES } from '../../example'
import { buildFieldRows } from '../../preview/fields'
import { type TranslatedFile, translateSource } from '../../translate/runTranslation'
import { StageBoard } from '../StageBoard'
import { groupSeries } from '../stages'
import { buildPaperdollModel, parseLevelInterval } from './model'

const dictCn: LoadedDict = {
  locale: 'zh-CN',
  bundle: miniBundle,
  index: miniIndex,
  info: { gameVersion: '0.0.0', leagueName: null },
  missing: [],
}

const baseItems = miniBundle.items ?? {
  _meta: {
    source: 'testing/miniDict',
    tier: 'manual' as const,
    gameVersion: '0.0.0',
    fetchedAt: '2026-09-07',
    count: 0,
  },
  bases: {},
  uniques: {},
}
const twBundle: DictBundle = {
  ...miniBundle,
  locale: 'zh-TW',
  items: {
    _meta: baseItems._meta,
    bases: {
      ...baseItems.bases,
      'Pyrophyte Staff': '炎種長杖',
      'Ruby Ring': '紅寶石戒指',
      'Iron Crown': '鍛鐵之冠',
    },
    uniques: {
      ...baseItems.uniques,
      'Pillar of the Caged God': '囚神杵',
    },
  },
}

const dictTw: LoadedDict = {
  locale: 'zh-TW',
  bundle: twBundle,
  index: buildDictIndex(twBundle),
  info: { gameVersion: '0.0.0', leagueName: null },
  missing: [],
}

function makeTranslated(
  specs: readonly { id: string; name: string; build: Record<string, unknown> }[],
  dict: LoadedDict = dictCn,
) {
  const files: TranslatedFile[] = specs.map((spec) => {
    const res = translateSource(
      { id: spec.id, name: spec.name, text: JSON.stringify(spec.build) },
      dict,
      { bilingual: false, annotateUniques: true },
    )
    if (!res.ok) throw new Error(res.error)
    return res.file
  })
  const fieldsById = new Map(files.map((file) => [file.id, buildFieldRows(file, false)] as const))
  const seriesList = groupSeries(files)
  const first = seriesList[0]
  if (first === undefined) throw new Error('expected at least one series')
  return { files, fieldsById, seriesList, first }
}

const exampleTranslated = makeTranslated(
  EXAMPLE_SERIES.map((item, i) => ({
    id: `e${i}`,
    name: item.name,
    build: JSON.parse(item.text) as Record<string, unknown>,
  })),
)

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('I 键角色配装槽位盘（M4）', () => {
  it('默认打开角色配装盘：10 槽核心布局、双手副手虚影、沿用柔暗、换装高亮与红绿真 Diff', () => {
    const series = exampleTranslated.seriesList[0]
    if (series === undefined) throw new Error('missing series')
    render(
      <StageBoard
        series={series}
        allSeries={exampleTranslated.seriesList}
        fieldsById={exampleTranslated.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )

    expect((screen.getByRole('radio', { name: '角色配装盘' }) as HTMLInputElement).checked).toBe(
      true,
    )
    const grid = screen.getByRole('group', { name: '角色核心装备槽位' })
    expect(within(grid).getAllByRole('button')).toHaveLength(10)

    // 终局默认选中：主手炎种长杖沿用（is-inherited），副手因双手长杖呈禁用虚影（双手共占）
    const weapon = grid.querySelector('[data-slot-id="Weapon1#0"]') as HTMLButtonElement
    const offhand = grid.querySelector('[data-slot-id="Offhand1#0"]') as HTMLButtonElement
    const belt = grid.querySelector('[data-slot-id="Belt1#0"]') as HTMLButtonElement
    const ring2 = grid.querySelector('[data-slot-id="Ring2#0"]') as HTMLButtonElement
    expect(weapon.className).toContain('is-inherited')
    expect(belt.className).toContain('is-inherited')
    expect(offhand.disabled).toBe(true)
    expect(offhand.textContent).toContain('双手共占')
    expect(ring2.className).toContain('is-upgraded')
    expect(ring2.className).toContain('is-miss')

    // 右侧真 Diff 对比上一阶段（31–60 级 → 终局）：拆下红宝石戒指、新增蓝玉戒指与抗性词缀
    const diff = screen.getByRole('region', { name: '阶段变化对照' })
    expect(diff.textContent).toContain('31–60 级 → 终局')
    expect(diff.querySelector('.is-del')?.textContent).toContain('红宝石戒指')
    expect(diff.querySelector('.is-add')?.textContent).toContain('Sapphire Ring')

    // 同阶段换装快捷切签可切换技能与天赋
    const tabs = screen.getByRole('group', { name: '本阶段换装快捷切签' })
    fireEvent.click(within(tabs).getByRole('button', { name: /技能/ }))
    expect(document.querySelector('.paperdoll__plate-name')?.textContent).toContain('核心技能连法')
    fireEvent.click(within(tabs).getByRole('button', { name: /天赋/ }))
    expect(document.querySelector('.paperdoll__plate-name')?.textContent).toContain('天赋树构成')
    expect(screen.getByRole('region', { name: '阶段变化对照' }).textContent).toContain('力量')
  })

  it('弓类不误判双手占副手；装配真实副手时不显示虚影', () => {
    const bowBuild = makeTranslated([
      {
        id: 'bow',
        name: 'bow.build',
        build: {
          name: '弓箭构筑',
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              additional_text: 'Adherent Bow\n1. +10 to maximum Life',
            },
          ],
        },
      },
    ])
    render(
      <StageBoard
        series={bowBuild.first}
        allSeries={bowBuild.seriesList}
        fieldsById={bowBuild.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    const offhandBow = document.querySelector('[data-slot-id="Offhand1#0"]') as HTMLButtonElement
    expect(offhandBow.disabled).toBe(false)
    expect(offhandBow.textContent).not.toContain('双手共占')
    cleanup()

    // 巨人血脉：双手锤 + 副手同时存在时，副手正常渲染而非虚影
    const giantBuild = makeTranslated([
      {
        id: 'giant',
        name: 'giant.build',
        build: {
          name: '巨人血脉',
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              additional_text: 'Cultist Greathammer\n1. +10 to maximum Life',
            },
            {
              inventory_id: 'Offhand1',
              slot_x: 0,
              additional_text: 'Ruby Ring\n1. +10 to maximum Life',
            },
          ],
        },
      },
    ])
    render(
      <StageBoard
        series={giantBuild.first}
        allSeries={giantBuild.seriesList}
        fieldsById={giantBuild.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    const offhandGiant = document.querySelector('[data-slot-id="Offhand1#0"]') as HTMLButtonElement
    expect(offhandGiant.disabled).toBe(false)
    expect(offhandGiant.textContent).toContain('红宝石戒指')
  })

  it('扩展槽位（Weapon2、Flask1、Charm1）动态渲染、可检视红绿 Diff 且支持顶部待核对一键跳槽', async () => {
    const ext = makeTranslated([
      {
        id: 's1',
        name: 's1.build',
        build: {
          name: '前期 - 扩展测试',
          link: 'https://example.invalid/ext',
          passives: ['strength16'],
          inventory_slots: [
            {
              inventory_id: 'Weapon2',
              slot_x: 0,
              additional_text: 'Pyrophyte Staff\n1. 40% increased Spell Damage',
            },
            {
              inventory_id: 'Flask1',
              slot_x: 0,
              additional_text: 'Ruby Ring\n1. +10 to maximum Life',
            },
          ],
        },
      },
      {
        id: 's2',
        name: 's2.build',
        build: {
          name: '后期 - 扩展测试',
          link: 'https://example.invalid/ext',
          passives: ['strength16', 'strength16'],
          inventory_slots: [
            {
              inventory_id: 'Weapon2',
              slot_x: 0,
              additional_text: 'Pyrophyte Staff\n1. 80% increased Spell Damage',
            },
            {
              inventory_id: 'Flask1',
              slot_x: 1,
              additional_text: 'Ruby Ring\n1. +10 to maximum Life',
            },
            {
              inventory_id: 'Charm1',
              slot_x: 2,
              additional_text: 'Unknown Charm Base\n1. +999 Mystery Power',
            },
          ],
        },
      },
    ])

    const scrollSpy = vi.fn()
    Element.prototype.scrollIntoView = scrollSpy
    // 模拟减动效偏好：脚本发起的 scrollIntoView 必须降级为 instant
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: true,
        media: '(prefers-reduced-motion: reduce)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    )

    try {
      render(
        <StageBoard
          series={ext.first}
          allSeries={ext.seriesList}
          fieldsById={ext.fieldsById}
          locale="zh-CN"
          bilingual={false}
          onSeries={vi.fn()}
          onReview={vi.fn()}
          onOrder={vi.fn()}
        />,
      )

      const extGrid = screen.getByRole('group', { name: '扩展装备槽位' })
      expect(extGrid.querySelector('[data-slot-id="Weapon2#0"]')).not.toBeNull()
      const secondary = extGrid.querySelector<HTMLButtonElement>('[data-slot-id="Offhand2#0"]')
      expect(secondary?.disabled).toBe(true)
      expect(secondary?.textContent).toContain('双手')
      expect(extGrid.querySelector('[data-slot-id="Flask1#0"]')).not.toBeNull()
      expect(extGrid.querySelector('[data-slot-id="Flask1#1"]')).not.toBeNull()
      expect(extGrid.querySelector('[data-slot-id="Charm1#2"]')).not.toBeNull()

      // 选中 Weapon2 看真实红绿 Diff（40% → 80%）
      fireEvent.click(extGrid.querySelector('[data-slot-id="Weapon2#0"]') as HTMLElement)
      const diff = screen.getByRole('region', { name: '阶段变化对照' })
      expect(diff.querySelector('.is-del')?.textContent).toContain('40%')
      expect(diff.querySelector('.is-add')?.textContent).toContain('80%')

      // 点击顶部待核对按钮，直接跳到 Charm1#2 扩展槽，且在减动效下使用 instant 滚动
      const jumpBtn = screen.getByRole('button', { name: /待核对 2 条/ })
      fireEvent.click(jumpBtn)
      await waitFor(() => {
        expect(
          (extGrid.querySelector('[data-slot-id="Charm1#2"]') as HTMLElement).getAttribute(
            'aria-pressed',
          ),
        ).toBe('true')
      })
      await waitFor(() => {
        expect(scrollSpy).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'instant' }))
      })
      expect(screen.getByText(/已定位至/)).toBeDefined()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('单文件多 level_interval 自动分段、支持早段疑点跨段直达且不重复计次', () => {
    expect(parseLevelInterval([{ level_interval: [1, 25] }], 0)).toEqual([1, 25])
    expect(parseLevelInterval([{ level_interval: 16 }], 0)).toEqual([16, 16])
    expect(parseLevelInterval([{ level_interval: [50, 10] }], 0)).toBeNull()

    const single = makeTranslated([
      {
        id: 'lvl',
        name: 'leveling.build',
        build: {
          name: '单文件全等级攻略',
          passives: ['strength16'],
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [1, 25],
              additional_text: 'Pyrophyte Staff\n1. +99 Unknown Early Stat',
            },
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [26, 60],
              additional_text: 'Pyrophyte Staff\n1. 40% increased Spell Damage',
            },
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [61, 100],
              additional_text: 'Pyrophyte Staff\n1. 80% increased Spell Damage',
            },
            {
              inventory_id: 'Ring2',
              slot_x: 0,
              level_interval: [80, 10], // 畸形区间不得丢弃
              additional_text: 'Ruby Ring\n1. +10 to maximum Life',
            },
          ],
        },
      },
    ])

    render(
      <StageBoard
        series={single.first}
        allSeries={single.seriesList}
        fieldsById={single.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )

    expect(screen.getByText('按单文件等级区间分段')).toBeDefined()
    // 只有 1 个逐项核对按钮（与单文件语义一致）
    expect(screen.getAllByRole('button', { name: /^逐项核对 / })).toHaveLength(1)
    // 时间轴呈现全部 3 个等级段
    const timeline = screen.getByRole('region', { name: '阶段时间轴' })
    expect(within(timeline).getByRole('button', { name: /1–25 级/ })).toBeDefined()
    expect(within(timeline).getByRole('button', { name: /26–60 级/ })).toBeDefined()
    expect(within(timeline).getByRole('button', { name: /61–100 级/ })).toBeDefined()

    // 总待核对只计 1 条（来自 1–25 级的主手），点击直接切回 1–25 级并选中主手
    fireEvent.click(screen.getByRole('button', { name: /待核对 1 条/ }))
    expect(
      within(timeline)
        .getByRole('button', { name: /1–25 级/ })
        .getAttribute('aria-pressed'),
    ).toBe('true')
    expect(document.querySelector('.paperdoll__mod.is-miss')?.textContent).toContain(
      'Unknown Early Stat',
    )

    // 畸形区间装备未被丢弃
    expect(document.querySelector('[data-slot-id="Ring2#0"]')?.textContent).toContain('红宝石戒指')

    // 无损切换至全局阶段表：同样保留全部 3 个等级段列，且可从详情跳回配装盘
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    expect(screen.getAllByRole('columnheader')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: /^61–100 级 · 主手/ }))
    fireEvent.click(screen.getByRole('button', { name: '在配装盘查看' }))
    expect((screen.getByRole('radio', { name: '角色配装盘' }) as HTMLInputElement).checked).toBe(
      true,
    )
    expect(
      within(screen.getByRole('region', { name: '阶段时间轴' }))
        .getByRole('button', { name: /61–100 级/ })
        .getAttribute('aria-pressed'),
    ).toBe('true')
  })

  it('5 阶段动态时间轴与全局总览表均按实际阶段数生成，不写死 3 阶段', () => {
    const five = makeTranslated(
      [1, 2, 3, 4, 5].map((n) => ({
        id: `f${n}`,
        name: `stage-${n}.build`,
        build: {
          name: `第 ${n} 章 - 五阶段构筑`,
          link: 'https://example.invalid/five',
          passives: Array.from({ length: n }, () => 'strength16'),
          inventory_slots: [
            {
              inventory_id: 'Ring2',
              slot_x: 0,
              additional_text: `Ruby Ring\n1. +${n * 10} to maximum Life`,
            },
          ],
        },
      })),
    )

    render(
      <StageBoard
        series={five.first}
        allSeries={five.seriesList}
        fieldsById={five.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    const timeline = screen.getByRole('region', { name: '阶段时间轴' })
    expect(within(timeline).getAllByRole('button', { name: /^逐项核对 / })).toHaveLength(5)
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    expect(screen.getAllByRole('columnheader')).toHaveLength(5)
  })

  it('同格重复装备、构筑说明待核对、普通锤纹框（A2）与 zh-TW 精准语言标记（B12）', () => {
    const complex = makeTranslated(
      [
        {
          id: 'dup1',
          name: 'dup1.build',
          build: {
            name: '阶段 1 - 繁体与附加槽',
            link: 'https://example.invalid/tw-dup',
            description: '1. First mystery',
            passives: ['strength16'],
            inventory_slots: [
              {
                inventory_id: 'Helm1',
                slot_x: 0,
                additional_text: 'Iron Crown\n1. +10 to maximum Life',
              },
              {
                inventory_id: 'Ring1',
                slot_x: 0,
                additional_text: 'Ruby Ring\n1. +10 to maximum Life',
              },
              {
                inventory_id: 'Ring1',
                slot_x: 0,
                additional_text: 'Sapphire Ring\n1. +999 Mystery Affix',
              },
            ],
          },
        },
        {
          id: 'dup2',
          name: 'dup2.build',
          build: {
            name: '阶段 2 - 繁体与附加槽',
            link: 'https://example.invalid/tw-dup',
            description: '1. Second mystery',
            passives: ['strength16', 'strength16'],
            inventory_slots: [
              {
                inventory_id: 'Helm1',
                slot_x: 0,
                additional_text: 'Iron Crown\n1. +20 to maximum Life',
              },
              {
                inventory_id: 'Ring1',
                slot_x: 0,
                additional_text: 'Ruby Ring\n1. +10 to maximum Life',
              },
              {
                inventory_id: 'Ring1',
                slot_x: 0,
                additional_text: 'Sapphire Ring\n1. +999 Mystery Affix',
              },
            ],
          },
        },
      ],
      dictTw,
    )

    render(
      <StageBoard
        series={complex.first}
        allSeries={complex.seriesList}
        fieldsById={complex.fieldsById}
        locale="zh-TW"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )

    // B12：外层配装盘界面词保持简体中文，不挂 lang="zh-TW"
    expect(document.querySelector('.paperdoll')?.getAttribute('lang')).toBeNull()
    // 选中头盔：普通基底使用普通锤纹框（不借用稀有框），台服下栏位名与译名均使用台服繁体并标 lang="zh-TW"
    fireEvent.click(document.querySelector('[data-slot-id="Helm1#0"]') as HTMLButtonElement)
    const card = document.querySelector('.paperdoll__card') as HTMLElement
    expect(card.className).toContain('pt-relic')
    expect(card.className).not.toContain('pt-relic--rare')
    expect(card.className).not.toContain('pt-relic--unique')
    const heading = document.querySelector('.paperdoll__plate-name') as HTMLElement
    const spans = heading.querySelectorAll('span')
    expect(spans[0]?.textContent).toBe('頭盔')
    expect(spans[0]?.getAttribute('lang')).toBe('zh-TW')
    expect(spans[2]?.textContent).toBe('鍛鐵之冠')
    expect(spans[2]?.getAttribute('lang')).toBe('zh-TW')

    // 同格第二件保留在扩展槽区，切换全局阶段表也能完整呈现（B6）
    const dupSlot = document.querySelector('[data-slot-id="Ring1#0#dup2"]') as HTMLButtonElement
    expect(dupSlot).not.toBeNull()
    expect(dupSlot.textContent).toContain('Sapphire Ring')
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    expect(screen.getAllByText('Sapphire Ring').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('radio', { name: '角色配装盘' }))

    // B12：切到构筑说明，红绿 Diff 中未收录的英文行必须标 lang="en"，不能错误继承 zh-TW
    fireEvent.click(document.querySelector('[data-slot-id="description"]') as HTMLButtonElement)
    const diffAddSpan = document.querySelector(
      '.paperdoll__diff-list li.is-add span[data-user-text]',
    )
    expect(diffAddSpan?.textContent).toContain('Second mystery')
    expect(diffAddSpan?.getAttribute('lang')).toBe('en')
  })

  it('B1 精确扫描线分段：支持空档、临时替换回退、单级 16、单区间徽章及畸形区间清洗', () => {
    // 间隙 [1,20] 与 [30,100]：中间 21–29 级必须空出，不能延长 1–20 装备
    const gap = makeTranslated([
      {
        id: 'gap',
        name: 'gap.build',
        build: {
          name: '间隙测试',
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [1, 20],
              additional_text: 'Pyrophyte Staff',
            },
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [30, 100],
              additional_text: 'Ashen Staff',
            },
          ],
        },
      },
    ])
    const gapModel = buildPaperdollModel(gap.first, new Map(), new Map())
    expect(gapModel.stages.map((s) => s.label)).toEqual(['1–20 级', '21–29 级', '30–100 级'])
    expect(gapModel.stages[0]?.slots.get('Weapon1#0')?.slot).not.toBeNull()
    expect(gapModel.stages[1]?.slots.get('Weapon1#0')?.slot).toBeNull()
    expect(gapModel.stages[2]?.slots.get('Weapon1#0')?.slot?.rawIndex).toBe(1)

    // 临时替换：[1,100] 常驻 + [31,40] 替换 → 41–100 级必须回到常驻武器
    const temp = makeTranslated([
      {
        id: 'temp',
        name: 'temp.build',
        build: {
          name: '临时替换',
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [1, 100],
              additional_text: 'Pyrophyte Staff',
            },
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [31, 40],
              additional_text: 'Ashen Staff',
            },
          ],
        },
      },
    ])
    const tempModel = buildPaperdollModel(temp.first, new Map(), new Map())
    expect(tempModel.stages.map((s) => s.label)).toEqual(['1–30 级', '31–40 级', '41–100 级'])
    expect(tempModel.stages[0]?.slots.get('Weapon1#0')?.slot?.rawIndex).toBe(0)
    expect(tempModel.stages[1]?.slots.get('Weapon1#0')?.slot?.rawIndex).toBe(1)
    expect(tempModel.stages[2]?.slots.get('Weapon1#0')?.slot?.rawIndex).toBe(0)

    // 单级整数 16 + [30,100] → 产生 16 级、17–29 级（空）、30–100 级
    const singleLvl = makeTranslated([
      {
        id: 's16',
        name: 's16.build',
        build: {
          name: '单级测试',
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: 16,
              additional_text: 'Pyrophyte Staff',
            },
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [30, 100],
              additional_text: 'Ashen Staff',
            },
          ],
        },
      },
    ])
    const s16Model = buildPaperdollModel(singleLvl.first, new Map(), new Map())
    expect(s16Model.stages.map((s) => s.label)).toEqual(['16 级', '17–29 级', '30–100 级'])
    expect(s16Model.stages[1]?.slots.get('Weapon1#0')?.slot).toBeNull()

    // 仅单一有效区间 [10,20] + 畸形 [50,10]：时间轴显式展示「等级 10–20」，畸形卡片不显示「适用等级 50–10」
    const oneWin = makeTranslated([
      {
        id: 'one',
        name: 'one.build',
        build: {
          name: '单区间测试',
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [10, 20],
              additional_text: 'Pyrophyte Staff',
            },
            {
              inventory_id: 'Ring2',
              slot_x: 0,
              level_interval: [50, 10],
              additional_text: 'Ruby Ring',
            },
          ],
        },
      },
    ])
    render(
      <StageBoard
        series={oneWin.first}
        allSeries={oneWin.seriesList}
        fieldsById={oneWin.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    expect(screen.getByText('等级 10–20')).toBeDefined()
    fireEvent.click(document.querySelector('[data-slot-id="Ring2#0"]') as HTMLButtonElement)
    expect(document.querySelector('.paperdoll__plate-meta')?.textContent).not.toContain('50–10')
  })

  it('B2 辅助宝石 level_interval 独立分段并在配装盘与全局区间表按当前等级精确筛选', () => {
    const sup = makeTranslated([
      {
        id: 'sup',
        name: 'sup.build',
        build: {
          name: '辅助分段测试',
          description: '1. +777 Unmapped Desc Note',
          skills: [
            {
              id: 'SkillGemFlameblast',
              support_skills: [
                {
                  id: 'SupportGemConsideredCasting',
                  level_interval: [1, 20],
                  additional_text: '1. +10 to maximum Life',
                },
                {
                  id: 'SupportGemFork',
                  level_interval: [31, 100],
                  additional_text: '1. +20 to maximum Life',
                },
              ],
            },
          ],
        },
      },
    ])
    render(
      <StageBoard
        series={sup.first}
        allSeries={sup.seriesList}
        fieldsById={sup.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )

    const timeline = screen.getByRole('region', { name: '阶段时间轴' })
    expect(within(timeline).getByRole('button', { name: /1–20 级/ })).toBeDefined()
    expect(within(timeline).getByRole('button', { name: /21–30 级/ })).toBeDefined()
    expect(within(timeline).getByRole('button', { name: /31–100 级/ })).toBeDefined()

    // 切到 1–20 级查看技能：只含深思施法，不含 SupportGemFork
    fireEvent.click(within(timeline).getByRole('button', { name: /1–20 级/ }))
    fireEvent.click(document.querySelector('[data-slot-id="skills"]') as HTMLButtonElement)
    const card1 = document.querySelector('.paperdoll__card') as HTMLElement
    expect(card1.textContent).toContain('深思施法')
    expect(card1.textContent).not.toContain('SupportGemFork')

    // 切到全局阶段表：技能格只列出当段有效辅助，且区间表包含「构筑说明」行（B6）
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    const firstSkillCell = screen.getByRole('button', { name: /^1–20 级 · 烈焰冲击/ })
    expect(firstSkillCell.textContent).toContain('深思施法')
    expect(firstSkillCell.textContent).not.toContain('SupportGemFork')
    const lastSkillCell = screen.getByRole('button', { name: /^31–100 级 · 烈焰冲击/ })
    expect(lastSkillCell.textContent).toContain('SupportGemFork')
    expect(lastSkillCell.textContent).not.toContain('深思施法')

    // 点开构筑说明格并跳回配装盘（B6 + B9）
    fireEvent.click(screen.getByRole('button', { name: /^1–20 级 · 构筑说明/ }))
    expect(document.getElementById('stage-detail')?.textContent).toContain('Unmapped Desc Note')
    fireEvent.click(screen.getByRole('button', { name: '在配装盘查看' }))
    expect(document.querySelector('.paperdoll__plate-name')?.textContent).toContain('构筑说明')
  })

  it('B3 全覆盖时被压住的无等级槽位疑点不丢失，顶部待核对按钮可直达', () => {
    const shadowed = makeTranslated([
      {
        id: 'sh',
        name: 'shadowed.build',
        build: {
          name: '阴影槽位测试',
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              additional_text: 'Unknown Prior Base\n1. Mystery prior mod',
            },
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [0, 100],
              additional_text: 'Pyrophyte Staff\n1. +10 to maximum Life',
            },
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [31, 100],
              additional_text: 'Pyrophyte Staff\n1. +20 to maximum Life',
            },
          ],
        },
      },
    ])
    render(
      <StageBoard
        series={shadowed.first}
        allSeries={shadowed.seriesList}
        fieldsById={shadowed.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    const jump = screen.getByRole('button', { name: /待核对 2 条/ })
    fireEvent.click(jump)
    expect(screen.getByText(/已定位至/)).toBeDefined()
    const dupWeapon = document.querySelector('[data-slot-id="Weapon1#0#dup2"]') as HTMLButtonElement
    expect(dupWeapon).not.toBeNull()
    expect(dupWeapon.getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelector('.paperdoll__card')?.textContent).toContain('Mystery prior mod')
  })

  it('B4 符文前缀节杖与仅传奇名双手武器均识别双手共占；B5 盾换双手杖保留拆盾记录', () => {
    const twoHand = makeTranslated([
      {
        id: 'th1',
        name: 'th1.build',
        build: {
          name: '符文双手测试',
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              additional_text: 'Runeforged Gothic Quarterstaff',
            },
          ],
        },
      },
    ])
    render(
      <StageBoard
        series={twoHand.first}
        allSeries={twoHand.seriesList}
        fieldsById={twoHand.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    expect(
      (document.querySelector('[data-slot-id="Offhand1#0"]') as HTMLButtonElement).disabled,
    ).toBe(true)
    expect(document.querySelector('[data-slot-id="Offhand1#0"]')?.textContent).toContain('双手共占')
    cleanup()

    // 仅填传奇名 Pillar of the Caged God
    const uniqueTwoHand = makeTranslated(
      [
        {
          id: 'th2',
          name: 'th2.build',
          build: {
            name: '传奇双手测试',
            inventory_slots: [
              {
                inventory_id: 'Weapon1',
                slot_x: 0,
                unique_name: 'Pillar of the Caged God',
              },
            ],
          },
        },
      ],
      dictTw,
    )
    render(
      <StageBoard
        series={uniqueTwoHand.first}
        allSeries={uniqueTwoHand.seriesList}
        fieldsById={uniqueTwoHand.fieldsById}
        locale="zh-TW"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    expect(document.querySelector('[data-slot-id="Weapon1#0"]')?.textContent).toContain('囚神杵')
    expect(
      (document.querySelector('[data-slot-id="Offhand1#0"]') as HTMLButtonElement).disabled,
    ).toBe(true)
    expect(document.querySelector('[data-slot-id="Offhand1#0"]')?.textContent).toContain('双手共占')
    cleanup()

    // B5：阶段 A 持单手+副手盾，阶段 B 换双手杖 → 主手红色栏含拆盾记录，且副手可点击查看拆盾详情
    const shieldTo2H = makeTranslated([
      {
        id: 's-a',
        name: 'a.build',
        build: {
          name: '阶段 A - 盾换双手',
          link: 'https://example.invalid/s2h',
          passives: ['strength16'],
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              additional_text: 'Ruby Ring\n1. +10 to maximum Life',
            },
            {
              inventory_id: 'Offhand1',
              slot_x: 0,
              additional_text: 'Braced Tower Shield\n1. Lost shield roll',
            },
          ],
        },
      },
      {
        id: 's-b',
        name: 'b.build',
        build: {
          name: '阶段 B - 盾换双手',
          link: 'https://example.invalid/s2h',
          passives: ['strength16', 'strength16'],
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              additional_text: '<gold>{Pyrophyte Staff}\n1. 40% increased Spell Damage',
            },
          ],
        },
      },
    ])
    render(
      <StageBoard
        series={shieldTo2H.first}
        allSeries={shieldTo2H.seriesList}
        fieldsById={shieldTo2H.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    // 主手红栏可见拆下副手与旧盾词缀
    fireEvent.click(document.querySelector('[data-slot-id="Weapon1#0"]') as HTMLButtonElement)
    const weaponDiff = screen.getByRole('region', { name: '阶段变化对照' })
    expect(weaponDiff.textContent).toContain('Braced Tower Shield')
    expect(weaponDiff.textContent).toContain('Lost shield roll')
    // 副手不禁用、带「拆下」徽章，点击可直接查看拆盾 Diff
    const offhandBtn = document.querySelector('[data-slot-id="Offhand1#0"]') as HTMLButtonElement
    expect(offhandBtn.disabled).toBe(false)
    expect(offhandBtn.textContent).toContain('拆下')
    fireEvent.click(offhandBtn)
    expect(screen.getByRole('region', { name: '阶段变化对照' }).textContent).toContain(
      'Lost shield roll',
    )
  })

  it('B7 四类 Diff 边界：标记去噪、同主技能备注换组、天赋 weapon_set 切换、编号说明改序', () => {
    const diffCases = makeTranslated([
      {
        id: 'd1',
        name: 'd1.build',
        build: {
          name: '阶段 1 - Diff 边界',
          link: 'https://example.invalid/diff-edge',
          description: '1. First step\n2. Second step',
          passives: [{ id: 'strength16', weapon_set: 1 }],
          skills: [
            {
              id: 'SkillGemFlameblast',
              additional_text: 'Bossing setup',
              support_skills: [{ id: 'SupportGemConsideredCasting' }],
            },
            {
              id: 'SkillGemFlameblast',
              additional_text: 'Clearing setup',
              support_skills: [{ id: 'SupportGemFork' }],
            },
          ],
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              additional_text: 'Pyrophyte Staff\n1. +10 to maximum Life',
            },
          ],
        },
      },
      {
        id: 'd2',
        name: 'd2.build',
        build: {
          name: '阶段 2 - Diff 边界',
          link: 'https://example.invalid/diff-edge',
          description: '1. Second step\n2. First step',
          passives: [{ id: 'strength16', weapon_set: 2 }, { id: 'AscendancyWitch1Notable4' }],
          skills: [
            {
              id: 'SkillGemFlameblast',
              additional_text: 'Clearing setup',
              support_skills: [{ id: 'SupportGemConsideredCasting' }],
            },
            {
              id: 'SkillGemFlameblast',
              additional_text: 'Bossing setup',
              support_skills: [{ id: 'SupportGemFork' }],
            },
          ],
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              additional_text: '<gold>{Pyrophyte Staff}\n1. +10 to maximum Life',
            },
          ],
        },
      },
    ])
    render(
      <StageBoard
        series={diffCases.first}
        allSeries={diffCases.seriesList}
        fieldsById={diffCases.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )

    // 1. 首行仅加 <gold>{...} 标记不得误报「换装」和红绿同装备
    fireEvent.click(document.querySelector('[data-slot-id="Weapon1#0"]') as HTMLButtonElement)
    const weaponDiff = screen.getByRole('region', { name: '阶段变化对照' })
    expect(weaponDiff.textContent).not.toContain('装备：炎种长杖')

    // 2. 同主技能两组互换备注：必须检出变动
    fireEvent.click(document.querySelector('[data-slot-id="skills"]') as HTMLButtonElement)
    const skillDiff = screen.getByRole('region', { name: '阶段变化对照' })
    expect(skillDiff.querySelectorAll('li.is-del').length).toBeGreaterThan(0)
    expect(skillDiff.querySelectorAll('li.is-add').length).toBeGreaterThan(0)

    // 3. 天赋 weapon_set 1 → 2：必须检出武器组 1 移除、武器组 2 新增
    fireEvent.click(document.querySelector('[data-slot-id="passives"]') as HTMLButtonElement)
    const passiveDiff = screen.getByRole('region', { name: '阶段变化对照' })
    expect(passiveDiff.querySelector('.is-del')?.textContent).toContain('武器组 1')
    expect(passiveDiff.textContent).toContain('武器组 2')

    // 4. 构筑说明步骤改序：必须进入快捷切签并检出顺序变化
    const tabs = screen.getByRole('group', { name: '本阶段换装快捷切签' })
    expect(within(tabs).getByRole('button', { name: /说明/ })).toBeDefined()
    fireEvent.click(within(tabs).getByRole('button', { name: /说明/ }))
    const descDiff = screen.getByRole('region', { name: '阶段变化对照' })
    expect(descDiff.textContent).toContain('1. First step')
    expect(descDiff.textContent).toContain('1. Second step')
  })

  it('B9 从全局阶段表点「在配装盘查看」后焦点落到检视标题而非掉回 body', async () => {
    const series = exampleTranslated.seriesList[0]
    if (series === undefined) throw new Error('missing series')
    render(
      <StageBoard
        series={series}
        allSeries={exampleTranslated.seriesList}
        fieldsById={exampleTranslated.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    fireEvent.click(screen.getByRole('button', { name: /^终局 · 右戒/ }))
    fireEvent.click(screen.getByRole('button', { name: '在配装盘查看' }))
    await waitFor(() => {
      expect(document.activeElement?.className).toContain('paperdoll__plate-name')
    })

    // R2-#9：一次「在配装盘查看」消费后，后续用视图单选切换回配装盘不得再次抢焦点
    const tableRadio = screen.getByRole('radio', { name: '全局阶段表' })
    const pdRadio = screen.getByRole('radio', { name: '角色配装盘' })
    fireEvent.click(tableRadio)
    pdRadio.focus()
    fireEvent.click(pdRadio)
    await new Promise((r) => setTimeout(r, 30))
    expect(document.activeElement).toBe(pdRadio)
  })

  it('R2-#1/#2/#3：单有效区间不依赖 JSON 顺序、重叠附加槽不漂移、互斥主辅疑点有可达入口', () => {
    // R2-#1：不限级 Attuned Wand 在前、[10,20] Pyrophyte Staff 在后 → 两视图主手均选 Pyrophyte Staff 且副手双手共占
    const singleDefaultFirst = makeTranslated([
      {
        id: 'sdf',
        name: 'sdf.build',
        build: {
          name: '单区间顺序无关',
          inventory_slots: [
            { inventory_id: 'Weapon1', slot_x: 0, additional_text: 'Ruby Ring' },
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [10, 20],
              additional_text: 'Pyrophyte Staff',
            },
          ],
        },
      },
    ])
    render(
      <StageBoard
        series={singleDefaultFirst.first}
        allSeries={singleDefaultFirst.seriesList}
        fieldsById={singleDefaultFirst.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    expect(document.querySelector('[data-slot-id="Weapon1#0"]')?.textContent).toContain('炎种长杖')
    expect(
      (document.querySelector('[data-slot-id="Offhand1#0"]') as HTMLButtonElement).disabled,
    ).toBe(true)
    expect(document.querySelector('[data-slot-id="Weapon1#0#dup2"]')?.textContent).toContain(
      '红宝石戒指',
    )
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    const rows = document.querySelectorAll('.stageboard__table tbody tr.stageboard__row')
    expect(rows[0]?.textContent).toContain('炎种长杖')
    expect(rows[1]?.textContent).toContain('红宝石戒指')
    cleanup()

    // R2-#2：重叠区间 [1,20] + [1,100] + 不限级 → 第三件固定在 #dup3，21 级不漂移误报换装或拆下
    const overlap = makeTranslated([
      {
        id: 'ov',
        name: 'ov.build',
        build: {
          name: '重叠附加槽稳定编号',
          inventory_slots: [
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [1, 20],
              additional_text: 'Ruby Ring',
            },
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [1, 100],
              additional_text: 'Sapphire Ring',
            },
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              additional_text: 'Pyrophyte Staff',
            },
          ],
        },
      },
    ])
    const ovModel = buildPaperdollModel(overlap.first, new Map(), new Map())
    expect(ovModel.stages.map((s) => s.label)).toEqual(['1–20 级', '21–100 级'])
    const dup3Early = ovModel.stages[0]?.slots.get('Weapon1#0#dup3')
    const dup3Late = ovModel.stages[1]?.slots.get('Weapon1#0#dup3')
    expect(dup3Early?.slot?.rawIndex).toBe(2)
    expect(dup3Late?.slot?.rawIndex).toBe(2)
    expect(dup3Late?.change).toBe('same')
    expect(dup3Late?.removedFromPrev).toBe(false)

    // R2-#3：主技能 [1,20] 与辅助 [30,100] 区间互不相交且辅助带疑点 → 顶部待核对按钮可直达并展示未生效辅助备注
    const disjoint = makeTranslated([
      {
        id: 'dis',
        name: 'dis.build',
        build: {
          name: '互斥主辅测试',
          skills: [
            {
              id: 'SkillGemFlameblast',
              level_interval: [1, 20],
              support_skills: [
                {
                  id: 'SupportGemConsideredCasting',
                  level_interval: [30, 100],
                  additional_text: '1. Outside support',
                },
              ],
            },
          ],
        },
      },
    ])
    render(
      <StageBoard
        series={disjoint.first}
        allSeries={disjoint.seriesList}
        fieldsById={disjoint.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /待核对 1 条/ }))
    expect(screen.getByText(/已定位至/)).toBeDefined()
    expect(document.querySelector('.paperdoll__inactive-supports')?.textContent).toContain(
      'Outside support',
    )
  })

  it('R2-#4/#5/#6/#7/#10：总览一致判定、双武器组备注与双手拆盾、说明混改 LCS 顺序、混合技能精确 lang', () => {
    // R2-#4 + #5 + #6 + #7 + #10 综合双阶段校验（真 zh-TW 词典）
    const combo = makeTranslated(
      [
        {
          id: 'c1',
          name: 'c1.build',
          build: {
            name: '阶段 1 - 综合复核',
            link: 'https://example.invalid/r2-combo',
            description: 'Equip the shield\nAllocate the passive\nUse Fireball',
            passives: [
              { id: 'strength16', weapon_set: 2, additional_text: '1. Use for bosses' },
              { id: 'strength16', weapon_set: 1, additional_text: '1. Use for mapping' },
            ],
            skills: [
              {
                id: 'SkillGemFlameblast',
                additional_text: 'Bossing note',
                support_skills: [{ id: 'SupportGemConsideredCasting' }],
              },
              {
                id: 'SkillGemFlameblast',
                additional_text: 'Clearing note',
                support_skills: [{ id: 'Metadata/Items/Gems/SupportGemNotInDictionary' }],
              },
            ],
            inventory_slots: [
              {
                inventory_id: 'Weapon1',
                slot_x: 0,
                additional_text: 'Pyrophyte Staff\n1. +10 to maximum Life',
              },
              {
                inventory_id: 'Weapon2',
                slot_x: 0,
                additional_text: 'Ruby Ring',
              },
              {
                inventory_id: 'Offhand2',
                slot_x: 0,
                additional_text: 'Braced Tower Shield\n1. Lost set2 shield roll',
              },
            ],
          },
        },
        {
          id: 'c2',
          name: 'c2.build',
          build: {
            name: '阶段 2 - 综合复核',
            link: 'https://example.invalid/r2-combo',
            description: 'Allocate the passive\nEquip the shield\nUse Blink',
            passives: [
              { id: 'strength16', weapon_set: 2 },
              { id: 'AscendancyWitch1Notable4' },
              { id: 'AscendancyWitch1Notable4' },
            ],
            skills: [
              {
                id: 'SkillGemFlameblast',
                additional_text: 'Clearing note',
                support_skills: [{ id: 'SupportGemConsideredCasting' }],
              },
              {
                id: 'SkillGemFlameblast',
                additional_text: 'Bossing note',
                support_skills: [{ id: 'Metadata/Items/Gems/SupportGemNotInDictionary' }],
              },
            ],
            inventory_slots: [
              {
                inventory_id: 'Weapon1',
                slot_x: 0,
                additional_text: '<gold>{Pyrophyte Staff}\n1. +10 to maximum Life',
              },
              {
                inventory_id: 'Weapon2',
                slot_x: 0,
                additional_text: '<gold>{Pyrophyte Staff}',
              },
            ],
          },
        },
      ],
      dictTw,
    )

    render(
      <StageBoard
        series={combo.first}
        allSeries={combo.seriesList}
        fieldsById={combo.fieldsById}
        locale="zh-TW"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )

    // R2-#7：Weapon2 换双手杖 → Offhand2#0 显示双手共占+拆下，Weapon2#0 红栏包含拆盾词缀
    const offhand2 = document.querySelector('[data-slot-id="Offhand2#0"]') as HTMLButtonElement
    expect(offhand2.textContent).toContain('双手共占')
    expect(offhand2.textContent).toContain('拆下')
    fireEvent.click(document.querySelector('[data-slot-id="Weapon2#0"]') as HTMLButtonElement)
    expect(screen.getByRole('region', { name: '阶段变化对照' }).textContent).toContain(
      'Lost set2 shield roll',
    )

    // R2-#6：构筑说明同时调序与换词 → 红绿 Diff 同时呈现调序行与 Use Fireball → Use Blink
    fireEvent.click(document.querySelector('[data-slot-id="description"]') as HTMLButtonElement)
    const descDiff = screen.getByRole('region', { name: '阶段变化对照' })
    expect(descDiff.textContent).toContain('调序')
    expect(descDiff.textContent).toContain('Use Fireball')
    expect(descDiff.textContent).toContain('Use Blink')

    // R2-#10：混合技能 Diff 按分段标精准 lang（主/辅译名 zh-TW、固定括号/备注 zh-CN、未收录英文 ID en）
    fireEvent.click(document.querySelector('[data-slot-id="skills"]') as HTMLButtonElement)
    const diffSpans = [...document.querySelectorAll('.paperdoll__diff-list li span')]
    const unknownGemSpan = diffSpans.find((s) =>
      s.textContent?.includes('SupportGemNotInDictionary'),
    )
    expect(unknownGemSpan?.getAttribute('lang')).toBe('en')
    const translatedSupportSpan = diffSpans.find((s) => s.textContent === '深思施法')
    expect(translatedSupportSpan?.getAttribute('lang')).toBe('zh-TW')
    const noteChromeSpan = diffSpans.find((s) => s.textContent === ' 备注：')
    expect(noteChromeSpan?.getAttribute('lang')).toBe('zh-CN')

    // R2-#5：切到阶段 1 天赋卡 → 两条同节点备注头分别带「武器组 1」与「武器组 2」
    const timeline = screen.getByRole('region', { name: '阶段时间轴' })
    fireEvent.click(within(timeline).getByRole('button', { name: /^阶段 1/ }))
    fireEvent.click(document.querySelector('[data-slot-id="passives"]') as HTMLButtonElement)
    const noteHeads = [...document.querySelectorAll('.paperdoll__passive-note-head')].map((n) =>
      n.textContent?.trim(),
    )
    expect(noteHeads.some((t) => t?.includes('武器组 1'))).toBe(true)
    expect(noteHeads.some((t) => t?.includes('武器组 2'))).toBe(true)

    // R2-#4 + #10：切全局阶段表 → <gold>{Pyrophyte Staff} 标 modded（非 changed），互换备注标 modded，天赋标武器组，未收录辅助标 lang="en"
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    const weaponCell2 = document
      .querySelectorAll('.stageboard__table tbody tr.stageboard__row')[0]
      ?.querySelectorAll('td')[1]
    expect(weaponCell2?.getAttribute('data-change')).toBe('modded')
    const skillRowsDom = document.querySelectorAll('.stageboard__row--skill')
    expect(skillRowsDom[0]?.querySelectorAll('td')[1]?.getAttribute('data-change')).toBe('modded')
    const unmappedTableSup = [...document.querySelectorAll('.stageboard__supports span')].find(
      (s) => s.textContent?.includes('SupportGemNotInDictionary'),
    )
    expect(unmappedTableSup?.getAttribute('lang')).toBe('en')
    expect(document.querySelector('.stageboard__passives')?.textContent).toContain('武器组 1')
    expect(document.querySelector('.stageboard__passives')?.textContent).toContain('武器组 2')
    cleanup()

    // R2-#4d：单文件同技能两条完全相同的辅助分属 [1,20] 和 [21,40] → 区间表第二列为 same（非 modded）
    const sameSup = makeTranslated([
      {
        id: 'ss',
        name: 'ss.build',
        build: {
          name: '相同辅助续期测试',
          skills: [
            {
              id: 'SkillGemFlameblast',
              support_skills: [
                { id: 'SupportGemConsideredCasting', level_interval: [1, 20] },
                { id: 'SupportGemConsideredCasting', level_interval: [21, 40] },
              ],
            },
          ],
        },
      },
    ])
    render(
      <StageBoard
        series={sameSup.first}
        allSeries={sameSup.seriesList}
        fieldsById={sameSup.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    const secondCol = document.querySelectorAll('.stageboard__row--skill td')[1]
    expect(secondCol?.getAttribute('data-change')).toBe('same')
  })

  it('R3-#2/#3/#4：同主同辅备注互换、整组重排与纯备注文案、重复说明 1:1 调序、单区间三件编号一致', () => {
    // R3-#2a：同主同辅两组技能互换辅助备注 → 配装盘准确检出变动
    const swapSuppNotes = makeTranslated([
      {
        id: 'sw1',
        name: 'sw1.build',
        build: {
          name: '阶段 1 - 同主同辅互换',
          link: 'https://example.invalid/swap-supp',
          passives: ['strength16'],
          skills: [
            {
              id: 'SkillGemFlameblast',
              additional_text: 'Boss fight',
              support_skills: [
                { id: 'SupportGemConsideredCasting', additional_text: 'Stay close' },
              ],
            },
            {
              id: 'SkillGemFlameblast',
              additional_text: 'Map clear',
              support_skills: [
                { id: 'SupportGemConsideredCasting', additional_text: 'Keep your distance' },
              ],
            },
          ],
        },
      },
      {
        id: 'sw2',
        name: 'sw2.build',
        build: {
          name: '阶段 2 - 同主同辅互换',
          link: 'https://example.invalid/swap-supp',
          passives: ['strength16', 'strength16'],
          skills: [
            {
              id: 'SkillGemFlameblast',
              additional_text: 'Boss fight',
              support_skills: [
                { id: 'SupportGemConsideredCasting', additional_text: 'Keep your distance' },
              ],
            },
            {
              id: 'SkillGemFlameblast',
              additional_text: 'Map clear',
              support_skills: [
                { id: 'SupportGemConsideredCasting', additional_text: 'Stay close' },
              ],
            },
          ],
        },
      },
    ])
    const swModel = buildPaperdollModel(
      swapSuppNotes.first,
      new Map(
        swapSuppNotes.files.map((f) => [
          f.id,
          new Map((swapSuppNotes.fieldsById.get(f.id) ?? []).map((e) => [e.entry.path, e])),
        ]),
      ),
      new Map(),
    )
    expect(swModel.stages[1]?.skills.upgraded).toBe(true)
    expect(swModel.stages[1]?.skills.diff?.removed.length).toBeGreaterThan(0)
    expect(swModel.stages[1]?.skills.diff?.added.length).toBeGreaterThan(0)

    // R3-#2b + #2c：两组整组对调顺序在全局表均报 same；无辅助仅改主技能备注报「备注有变化」
    const permuteAndNote = makeTranslated([
      {
        id: 'p1',
        name: 'p1.build',
        build: {
          name: '阶段 1 - 整组重排',
          link: 'https://example.invalid/permute',
          passives: ['strength16'],
          skills: [
            {
              id: 'SkillGemFlameblast',
              support_skills: [{ id: 'SupportGemConsideredCasting' }],
            },
            {
              id: 'SkillGemFlameblast',
              support_skills: [{ id: 'SupportGemFork' }],
            },
            {
              id: 'SkillGemFirestorm',
              additional_text: 'Early note',
            },
          ],
        },
      },
      {
        id: 'p2',
        name: 'p2.build',
        build: {
          name: '阶段 2 - 整组重排',
          link: 'https://example.invalid/permute',
          passives: ['strength16', 'strength16'],
          skills: [
            {
              id: 'SkillGemFlameblast',
              support_skills: [{ id: 'SupportGemFork' }],
            },
            {
              id: 'SkillGemFlameblast',
              support_skills: [{ id: 'SupportGemConsideredCasting' }],
            },
            {
              id: 'SkillGemFirestorm',
              additional_text: 'Late note',
            },
          ],
        },
      },
    ])
    render(
      <StageBoard
        series={permuteAndNote.first}
        allSeries={permuteAndNote.seriesList}
        fieldsById={permuteAndNote.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    const sRows = document.querySelectorAll('.stageboard__row--skill')
    expect(sRows[0]?.querySelectorAll('td')[1]?.getAttribute('data-change')).toBe('same')
    expect(sRows[1]?.querySelectorAll('td')[1]?.getAttribute('data-change')).toBe('same')
    const noteOnlyBtn = sRows[2]?.querySelectorAll('td')[1]?.querySelector('button')
    expect(noteOnlyBtn?.getAttribute('aria-label')).toContain('无辅助（备注有变化）')
    cleanup()

    // R3-#3：重复步骤增删按 1:1 计次，仅把真正移动的一条标「调序」，多删/多增的如实展示
    const dupDesc = makeTranslated([
      {
        id: 'dd1',
        name: 'dd1.build',
        build: {
          name: '阶段 1 - 重复步骤',
          link: 'https://example.invalid/dup-desc',
          passives: ['strength16'],
          description: 'Use Blink\nUse Blink\nUse Fireball',
        },
      },
      {
        id: 'dd2',
        name: 'dd2.build',
        build: {
          name: '阶段 2 - 重复步骤',
          link: 'https://example.invalid/dup-desc',
          passives: ['strength16', 'strength16'],
          description: 'Use Fireball\nUse Blink',
        },
      },
    ])
    const ddModel = buildPaperdollModel(
      dupDesc.first,
      new Map(
        dupDesc.files.map((f) => [
          f.id,
          new Map((dupDesc.fieldsById.get(f.id) ?? []).map((e) => [e.entry.path, e])),
        ]),
      ),
      new Map(),
    )
    const removedPrefixes = (ddModel.stages[1]?.description.diff?.removed ?? []).map(
      (l) => l.prefix ?? '',
    )
    expect(removedPrefixes.filter((p) => p.includes('调序'))).toHaveLength(1)
    expect(removedPrefixes.filter((p) => !p.includes('调序'))).toHaveLength(1)

    // R3-#4：单有效区间三件同格装备，配装盘与全局表附加槽 #dup2 / #dup3 完全一致
    const singleThree = makeTranslated([
      {
        id: 's3',
        name: 's3.build',
        build: {
          name: '三件同格单区间',
          inventory_slots: [
            { inventory_id: 'Weapon1', slot_x: 0, additional_text: 'Ruby Ring' },
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [10, 20],
              additional_text: 'Pyrophyte Staff',
            },
            {
              inventory_id: 'Weapon1',
              slot_x: 0,
              level_interval: [10, 20],
              additional_text: 'Sapphire Ring',
            },
          ],
        },
      },
    ])
    render(
      <StageBoard
        series={singleThree.first}
        allSeries={singleThree.seriesList}
        fieldsById={singleThree.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    expect(document.querySelector('[data-slot-id="Weapon1#0#dup2"]')?.textContent).toContain(
      'Sapphire Ring',
    )
    expect(document.querySelector('[data-slot-id="Weapon1#0#dup3"]')?.textContent).toContain(
      '红宝石戒指',
    )
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    const threeRows = document.querySelectorAll('.stageboard__table tbody tr.stageboard__row')
    expect(threeRows[1]?.textContent).toContain('Sapphire Ring')
    expect(threeRows[2]?.textContent).toContain('红宝石戒指')
  })

  it('B11：纯加点与仅改备注不误标“洗点”；真正退节点才标“洗点”；总览表区分未配置与刚移除技能', () => {
    const data = makeTranslated([
      {
        id: 'p1',
        name: 'p1.build',
        build: {
          name: '一阶 - B11',
          link: 'https://example.invalid/b11',
          passives: [{ id: 'strength16', additional_text: 'keep' }],
          skills: [
            {
              id: 'Metadata/Items/Gems/SkillGemFirestorm',
              support_skills: [{ id: 'Metadata/Items/Gems/SupportGemConsideredCasting' }],
            },
          ],
        },
      },
      {
        id: 'p2',
        name: 'p2.build',
        build: {
          name: '二阶 - B11',
          link: 'https://example.invalid/b11',
          passives: [{ id: 'strength16', additional_text: 'note changed' }, { id: 'strength16' }],
          skills: [
            {
              id: 'Metadata/Items/Gems/SkillGemFirestorm',
              support_skills: [{ id: 'Metadata/Items/Gems/SupportGemConsideredCasting' }],
            },
            { id: 'Metadata/Items/Gems/SkillGemFlameblast' },
          ],
        },
      },
      {
        id: 'p3',
        name: 'p3.build',
        build: {
          name: '三阶 - B11',
          link: 'https://example.invalid/b11',
          passives: [
            { id: 'AscendancyWitch1Notable4' },
            { id: 'AscendancyWitch1Notable4' },
            { id: 'AscendancyWitch1Notable4' },
          ],
          skills: [{ id: 'Metadata/Items/Gems/SkillGemFlameblast' }],
        },
      },
    ])
    render(
      <StageBoard
        series={data.first}
        allSeries={data.seriesList}
        fieldsById={data.fieldsById}
        locale="zh-CN"
        bilingual={false}
        onSeries={vi.fn()}
        onReview={vi.fn()}
        onOrder={vi.fn()}
      />,
    )
    const timeline = screen.getByRole('region', { name: '阶段时间轴' })
    // 三阶退掉了力量节点 → 真正洗点
    expect(document.querySelector('[data-slot-id="passives"] .pd-slot__kind')?.textContent).toBe(
      '天赋树洗点',
    )
    // 切二阶（仅新增 1 点力量 + 改备注，0 节点被移除）→ 标“天赋树加点”，不误报“洗点”
    fireEvent.click(within(timeline).getByRole('button', { name: /^二阶/ }))
    expect(document.querySelector('[data-slot-id="passives"] .pd-slot__kind')?.textContent).toBe(
      '天赋树加点',
    )
    // 切一阶（首阶段基线 + 单技能带辅助）→ 天赋标“天赋树配置”，技能摘要带辅助宝石名
    fireEvent.click(within(timeline).getByRole('button', { name: /^一阶/ }))
    expect(document.querySelector('[data-slot-id="passives"] .pd-slot__kind')?.textContent).toBe(
      '天赋树配置',
    )
    expect(document.querySelector('[data-slot-id="skills"] .pd-slot__name')?.textContent).toBe(
      '火焰风暴 + 深思施法',
    )

    // 切总览表：烈焰冲击一阶未出现为“本阶段无”，火焰风暴三阶从二阶移除为“本阶段移除”
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    const firestormRow = screen
      .getByRole('rowheader', { name: '火焰风暴' })
      .closest('tr') as HTMLElement
    const flameblastRow = screen
      .getByRole('rowheader', { name: '烈焰冲击' })
      .closest('tr') as HTMLElement
    expect(within(flameblastRow).getAllByRole('cell')[0]?.textContent).toBe('—本阶段无')
    expect(within(firestormRow).getAllByRole('cell')[2]?.textContent).toBe('已移除本阶段移除')
  })

  it('B5：仅主技能宝石计数减少时记入 removedMainSkills，换辅助或改备注不误标为已移除', () => {
    const data = makeTranslated([
      {
        id: 's1',
        name: 's1.build',
        build: {
          name: '1–30 级 - 火焰',
          link: 'https://example.invalid/b5',
          passives: [{ id: 'Strength' }],
          skills: [
            {
              id: 'Metadata/Items/Gems/SkillGemFirestorm',
              support_skills: [{ id: 'Metadata/Items/Gems/SupportGemConsideredCasting' }],
              additional_text: '前期开荒',
            },
            { id: 'Metadata/Items/Gems/SkillGemFlameblast', support_skills: [] },
          ],
        },
      },
      {
        id: 's2',
        name: 's2.build',
        build: {
          name: '31–60 级 - 火焰',
          link: 'https://example.invalid/b5',
          passives: [{ id: 'Strength' }, { id: 'Strength' }],
          skills: [
            // 保留同一主技能，仅修改备注与辅助
            {
              id: 'Metadata/Items/Gems/SkillGemFirestorm',
              support_skills: [],
              additional_text: '中期换辅',
            },
            {
              id: 'Metadata/Items/Gems/SkillGemFlameblast',
              support_skills: [{ id: 'Metadata/Items/Gems/SupportGemConsideredCasting' }],
            },
          ],
        },
      },
      {
        id: 's3',
        name: 's3.build',
        build: {
          name: '终局 - 火焰',
          link: 'https://example.invalid/b5',
          passives: [{ id: 'Strength' }, { id: 'Strength' }, { id: 'Strength' }],
          skills: [
            // 真正移除 SkillGemFirestorm
            {
              id: 'Metadata/Items/Gems/SkillGemFlameblast',
              support_skills: [{ id: 'Metadata/Items/Gems/SupportGemConsideredCasting' }],
            },
          ],
        },
      },
    ])
    const fMap = new Map(
      data.first.stages.map(({ file }) => [
        file.id,
        new Map((data.fieldsById.get(file.id) ?? []).map((f) => [f.entry.path, f])),
      ]),
    )
    const model = buildPaperdollModel(data.first, fMap, new Map(), 'zh-CN')
    expect(model.stages[1]?.skills.upgraded).toBe(true)
    expect(model.stages[1]?.skills.removedMainSkills).toEqual([])
    expect(model.stages[2]?.skills.removedMainSkills).toEqual([
      { name: '火焰风暴', lang: 'locale' },
    ])
  })

  it('P1 回归：总览表区分双手占拆/移除与从未装配，Diff 多组移除技能补“等 N 组”，疑点连点交替 data-pulse a/b', () => {
    const data = makeTranslated([
      {
        id: 'p1-s1',
        name: 'p1-s1.build',
        build: {
          name: '1–30 级 - 回归',
          link: 'https://example.invalid/p1',
          passives: [{ id: 'Strength' }],
          inventory_slots: [
            { inventory_id: 'Weapon1', slot_x: 0, additional_text: 'Attuned Wand\nUnknown Stat' },
            { inventory_id: 'Offhand1', slot_x: 0, additional_text: 'Crystal Focus' },
            { inventory_id: 'Ring1', slot_x: 0, additional_text: 'Iron Ring' },
          ],
          skills: [
            { id: 'Metadata/Items/Gems/SkillGemFirestorm', support_skills: [] },
            { id: 'Metadata/Items/Gems/SkillGemFlameblast', support_skills: [] },
            { id: 'Metadata/Items/Gems/SkillGemSpark', support_skills: [] },
          ],
        },
      },
      {
        id: 'p1-s2',
        name: 'p1-s2.build',
        build: {
          name: '终局 - 回归',
          link: 'https://example.invalid/p1',
          passives: [{ id: 'Strength' }, { id: 'Strength' }],
          inventory_slots: [
            { inventory_id: 'Weapon1', slot_x: 0, additional_text: 'Pyrophyte Staff' },
          ],
          skills: [{ id: 'Metadata/Items/Gems/SkillGemSpark', support_skills: [] }],
        },
      },
    ])

    render(
      <StageBoard
        series={data.first}
        allSeries={[data.first]}
        fieldsById={data.fieldsById}
        locale="zh-CN"
        bilingual
        onSeries={() => {}}
        onReview={() => {}}
        onOrder={() => {}}
      />,
    )

    // 1. 终局切签显示移除多个主技能“等 2 组”
    const skillTab = document.querySelector('.paperdoll__diff-tab-del')
    expect(skillTab?.textContent).toContain('等 2 组')

    // 2. 连点“待核对”交替写入 data-pulse="a" -> "b" 重启脉冲动画
    const jumpBtn = document.querySelector('.paperdoll__miss-jump') as HTMLButtonElement
    expect(jumpBtn).not.toBeNull()
    fireEvent.click(jumpBtn)
    const inspector = document.querySelector('.paperdoll__inspector') as HTMLElement
    expect(inspector.getAttribute('data-pulse')).toBe('a')
    fireEvent.click(jumpBtn)
    expect(inspector.getAttribute('data-pulse')).toBe('b')

    // 3. 切总览表：副手因切双手杖标记“双手占拆”，左戒卸载标记“已移除”
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    const offhandRow = screen.getByRole('rowheader', { name: '副手' }).closest('tr') as HTMLElement
    const ringRow = screen.getByRole('rowheader', { name: '左戒' }).closest('tr') as HTMLElement
    expect(within(offhandRow).getAllByRole('cell')[1]?.textContent).toBe(
      '双手占拆本阶段双手武器占拆',
    )
    expect(within(ringRow).getAllByRole('cell')[1]?.textContent).toBe('已移除本阶段移除')
  })
})
