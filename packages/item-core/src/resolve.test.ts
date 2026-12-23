import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { getStatResolver, resolveBase, resolveStat, type StatTemplate } from './resolve'

describe('中文装备术语反向识别', () => {
  const charmSlot = {
    id: 'implicit.stat_1416292992',
    en: 'Has # Charm Slot',
    text: '具有 # 个咒符栏',
  }

  it.each(['栏', '位'])('指定国服咒符%s模板保留身份和原始范围', (name) => {
    expect(resolveStat(`具有 2(1-3) 个咒符${name}`, [charmSlot])).toEqual({
      english: 'Has 2(1-3) Charm Slot',
      candidates: [{ id: charmSlot.id, english: 'Has 2(1-3) Charm Slot' }],
    })
  })

  it.each([
    { ...charmSlot, id: 'other.stat_1416292992' },
    { ...charmSlot, en: 'Has # Other Slot' },
    { ...charmSlot, text: '获得 # 个咒符栏' },
    { ...charmSlot, text: '有#個護符欄位' },
  ])('不为其它身份或模板派生咒符位别名：$text / $id / $en', (entry) => {
    expect(resolveStat('具有 2(1-3) 个咒符位', [entry])).toEqual({
      english: null,
      candidates: [],
    })
  })

  it('咒符位精确词典条目优先于派生别名，台服模板保持原样', () => {
    expect(
      resolveStat('具有 2(1-3) 个咒符位', [
        charmSlot,
        { id: 'exact', en: 'Exact # Slot', text: '具有 # 个咒符位' },
      ]),
    ).toEqual({
      english: 'Exact 2(1-3) Slot',
      candidates: [{ id: 'exact', english: 'Exact 2(1-3) Slot' }],
    })
    expect(
      resolveStat('有2(1-3)個護符欄位', [{ ...charmSlot, text: '有#個護符欄位' }]).english,
    ).toBe('Has 2(1-3) Charm Slot')
  })

  it.each([' (unscalable)', '（不可缩放）', ' — Unscalable Value'])(
    '数值尾注 %s 与结构解析保持一致',
    (suffix) => {
      expect(
        resolveStat(`数值 5${suffix}`, [{ id: 'x', en: 'Value #', text: '数值 #' }]).english,
      ).toBe('Value 5 — Unscalable Value')
    },
  )
  it('反查不按反义词推导倒序范围和复合词缀', () => {
    expect(
      resolveStat('每次使用消耗的充能次数降低 22(23-21)%', [
        { id: 'charge', en: '#% increased Charges per use', text: '每次使用消耗的充能次数提高 #%' },
      ]).english,
    ).toBeNull()
    expect(
      resolveStat('甲降低 2，乙提高 3', [
        { id: 'complex', en: '#% increased A and #% increased B', text: '甲提高 #，乙提高 #' },
      ]).english,
    ).toBeNull()
  })
  it('保留数值范围和符号，英文模板不再人为补一遍正号', () => {
    const result = resolveStat('闪电抗性 +18(16-20)%', [
      { id: 'resist', en: '#% to Lightning Resistance', text: '闪电抗性 #%' },
    ])
    expect(result.english).toBe('+18(16-20)% to Lightning Resistance')
  })

  it('使用逆排列恢复三个占位符，范围跟随数值移动', () => {
    const result = resolveStat('持续 3 秒，附加 1(1-2) 至 8(6-9) 点伤害', [
      {
        id: 'swap',
        en: 'Adds # to # Damage for # seconds',
        text: '持续 # 秒，附加 # 至 # 点伤害',
        order: [2, 0, 1],
      },
    ])
    expect(result.english).toBe('Adds 1(1-2) to 8(6-9) Damage for 3 seconds')
  })

  it('保留一对多译名，不默认取第一条', () => {
    const result = resolveStat('配置 同名天赋', [
      { id: 'a', en: 'Allocates A', text: '配置 同名天赋' },
      { id: 'b', en: 'Allocates B', text: '配置 同名天赋' },
    ])
    expect(result.english).toBeNull()
    expect(result.candidates.map((c) => c.english)).toEqual(['Allocates A', 'Allocates B'])
  })

  it('不可逆 order、未知属性与损坏范围不猜测', () => {
    const entries = [{ id: 'bad', en: '# and #', text: '# 与 #', order: [0, 0] }]
    expect(resolveStat('1 与 2', entries).english).toBeNull()
    expect(resolveStat('未收录', entries).english).toBeNull()
    expect(resolveStat('+18(16-20', [{ id: 'x', en: '#', text: '#' }]).english).toBeNull()
  })

  it('正确处理固定字面数字、降序范围和不计数值尾注', () => {
    expect(
      resolveStat('每 3 秒获得 22(23-21)% 防卫 — 数值不可估量', [
        { id: 'x', en: 'Gain #% Guard every 3 seconds', text: '每 3 秒获得 #% 防卫' },
      ]).english,
    ).toBe('Gain 22(23-21)% Guard every 3 seconds — Unscalable Value')
  })

  it('魔法装备名称只按有边界的已知基底匹配', () => {
    const bases = { 'Stone Charm': '磐石咒符', Charm: '咒符', Ring: '戒指' }
    expect(resolveBase(['晴空的 磐石咒符 调剂之'], 'magic', bases).english).toBe('Stone Charm')
    expect(resolveBase(['伪造磐石咒符名称'], 'magic', bases).english).toBeNull()
    expect(resolveBase(['甲 戒指 乙 磐石咒符'], 'magic', bases).english).toBeNull()
    expect(
      resolveBase(['Ring Iron Ring'], 'magic', { Ring: '戒指', 'Iron Ring': '铁戒指' }).english,
    ).toBeNull()
    expect(
      resolveBase(['Bright Iron Ring of Test'], 'magic', { Ring: '戒指', 'Iron Ring': '铁戒指' })
        .english,
    ).toBe('Iron Ring')
  })

  it('同一个中文基底有多个英文规范名时返回全部候选', () => {
    expect(
      resolveBase(['测试装备', '同名基底'], 'rare', { A: '同名基底', B: '同名基底' }).candidates,
    ).toHaveLength(2)
  })

  it('分桶粗筛对字面数字、正负号、双值连字符区间和纯符号模板保持精确裁决', () => {
    const entries: StatTemplate[] = [
      {
        id: 'explicit.stat_3032590688',
        en: 'Adds # to # Physical Damage to Attacks',
        text: '攻击附加 # - # 物理伤害',
      },
      {
        id: 'explicit.stat_res',
        en: '+#% Monster Elemental Resistances',
        text: '+#% 怪物的元素抗性',
      },
      {
        id: 'explicit.stat_3371943724',
        en: 'Trigger Decompose every 1.2 metres travelled',
        text: '每移动 1.2 米触发一次降解',
      },
      {
        id: 'explicit.stat_ignite',
        en: 'Take # Fire Damage per Ignited Enemy',
        text: '每点燃 1 个敌人，则受到 # 火焰伤害',
      },
      {
        id: 'explicit.stat_empty_key',
        en: '#% / #%',
        text: '#% / #%',
      },
    ]
    const resolver = getStatResolver(entries, 'mixed')

    expect(resolver('攻击附加 12(8–17) - 25(24—30) 物理伤害').english).toBe(
      'Adds 12(8–17) to 25(24—30) Physical Damage to Attacks',
    )
    expect(resolver('+12% 怪物的元素抗性').english).toBe('+12% Monster Elemental Resistances')
    expect(resolver('每移动 1.2 米触发一次降解').english).toBe(
      'Trigger Decompose every 1.2 metres travelled',
    )
    expect(resolver('每移动 1.3 米触发一次降解')).toEqual({ english: null, candidates: [] })
    expect(resolver('每点燃 1 个敌人，则受到 27 火焰伤害').english).toBe(
      'Take 27 Fire Damage per Ignited Enemy',
    )
    expect(resolver('每点燃 2 个敌人，则受到 27 火焰伤害')).toEqual({
      english: null,
      candidates: [],
    })
    expect(resolver('10% / 20%').english).toBe('10% / 20%')
  })

  it.each(['zh-CN', 'zh-TW'] as const)(
    '真实 %s 词典全量模板在 mixed 模式下零漏桶且字面数字改动仍被拒',
    (locale) => {
      const repoRoot = path.resolve(import.meta.dirname, '../../..')
      const dict = JSON.parse(
        readFileSync(path.join(repoRoot, `data/dict/${locale}/stats.json`), 'utf8'),
      ) as { entries: StatTemplate[] }
      const resolver = getStatResolver(dict.entries, 'mixed')
      const samples = ['12', '+12', '-3.5', '12(8–17)', '(-15--5)'] as const

      for (const entry of dict.entries) {
        const count = entry.text.split('#').length - 1
        if (entry.en.split('#').length - 1 !== count) continue
        const order = entry.order ?? Array.from({ length: count }, (_, i) => i)
        if (
          order.length !== count ||
          new Set(order).size !== count ||
          order.some((idx) => !Number.isInteger(idx) || idx < 0 || idx >= count)
        )
          continue

        for (const sample of samples) {
          let i = 0
          const filled = entry.text.replace(/#/g, () => (i++ === 0 ? sample : '25(24—30)'))
          const res = resolver(filled)
          expect(
            res.candidates.some((c) => c.id === entry.id),
            `${locale} 漏匹配: ${entry.id} -> ${filled}`,
          ).toBe(true)
        }
      }

      if (locale === 'zh-CN') {
        // 该 ID 同时有区域和地图两种原句，缺少独立的对应依据。
        expect(resolver('该区域会出现额外 1 个稀有箱子').candidates).toEqual([])
        expect(resolver('每移动 1.2 米触发一次降解').english).toBe(
          'Trigger Decompose every 1.2 metres travelled',
        )
        expect(resolver('每移动 1.3 米触发一次降解').candidates).toEqual([])
        expect(resolver('攻击附加 12(8–17) - 25(24—30) 物理伤害').english).toBe(
          'Adds 12(8–17) to 25(24—30) Physical Damage to Attacks',
        )
      }
    },
  )
})
