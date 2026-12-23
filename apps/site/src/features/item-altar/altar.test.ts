import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import type { DictBundle } from '@poe2-tools/build-core'
import { describe, expect, it } from 'vitest'
import { fsPathFromMetaUrl } from '../../shared/testing/fsPath'
import {
  isTwoHandNoOffhandBase,
  isTwoHandNoOffhandUnique,
  isVerifiedHybridExplicit,
  isVerifiedMultiLineImplicit,
  isVerifiedSerleBase,
} from './catalogSignatures'
import { classifyPastedText, isEditableTarget } from './clipboard'
import {
  computeRollSummaries,
  computeWeaponDps,
  evaluateCurrencyLens,
  inspectAltarItem,
  itemDictionaryFromBundle,
  type OrbId,
  orbEligibilityHint,
} from './inspect'
import { ALTAR_PRESETS } from './presets'

const root = resolve(dirname(fsPathFromMetaUrl(import.meta.url)), '../../../../../data/dict/zh-CN')
const realBundle: DictBundle = {
  locale: 'zh-CN',
  stats: JSON.parse(readFileSync(`${root}/stats.json`, 'utf8')),
  items: JSON.parse(readFileSync(`${root}/items.json`, 'utf8')),
  gems: JSON.parse(readFileSync(`${root}/gems.json`, 'utf8')),
  passives: JSON.parse(readFileSync(`${root}/passives.json`, 'utf8')),
  ascendancies: JSON.parse(readFileSync(`${root}/ascendancies.json`, 'utf8')),
  classes: JSON.parse(readFileSync(`${root}/classes.json`, 'utf8')),
  inventories: JSON.parse(readFileSync(`${root}/inventories.json`, 'utf8')),
}
const realDict = itemDictionaryFromBundle(realBundle)

it('1.0 配装盘只给占用副手的双手主武显示虚影', () => {
  expect(isTwoHandNoOffhandUnique('Shiversting')).toBe(true)
  expect(isTwoHandNoOffhandUnique("Ervig's Cane")).toBe(true)
  expect(isTwoHandNoOffhandUnique('INCOMPLETE')).toBe(false)
  for (const name of [
    'Druidic Staff',
    'Pious Quarterstaff',
    'Infernal Crossbow',
    'Bastard Sword',
    'Runeforged Sturdy Crossbow',
  ])
    expect(isTwoHandNoOffhandBase(name), name).toBe(true)
  for (const name of ['Crude Bow', 'Basket Trap', 'Fishing Rod', 'Sapphire Ring', null])
    expect(isTwoHandNoOffhandBase(name), name ?? '').toBe(false)
})

it('1.0 首页校验精确匹配词缀名、同名基底的整组固有属性和符文类别', () => {
  const spell = ['10% more Spell Damage', '+18 to maximum Mana']
  expect(isVerifiedHybridExplicit('prefix', spell, "Caster's", true)).toBe(true)
  expect(isVerifiedHybridExplicit('prefix', spell, 'Healthy', true)).toBe(false)
  expect(isVerifiedHybridExplicit('suffix', spell, null, false)).toBe(false)
  const sword = 'Runemastered Vampiric Longsword'
  const leech = 'Leeches 10% of Physical Damage as Life'
  const ice = 'Cold Damage also Contributes to Bleeding Magnitude'
  const sand = 'Your Sand Disks deal 30% more Damage against Frozen enemies'
  expect(isVerifiedMultiLineImplicit(sword, [leech, ice, 'Fangs of Agnar inflicts Bleeding'])).toBe(
    true,
  )
  expect(isVerifiedMultiLineImplicit(sword, [leech, sand])).toBe(true)
  expect(isVerifiedMultiLineImplicit(sword, [leech, ice, sand])).toBe(false)
  expect(
    isVerifiedMultiLineImplicit('Dusk Ring', [
      '+1 Prefix Modifier allowed',
      '-1 Suffix Modifier allowed',
    ]),
  ).toBe(true)
  const reverse = ['-1 Prefix Modifier allowed', '+1 Suffix Modifier allowed']
  expect(
    isVerifiedMultiLineImplicit('Absent Amulet', [
      '-1 Prefix Modifier allowed',
      '-1 Suffix Modifier allowed',
    ]),
  ).toBe(true)
  expect(isVerifiedMultiLineImplicit('Gloam Ring', reverse)).toBe(true)
  expect(isVerifiedMultiLineImplicit('Dusk Ring', reverse)).toBe(false)
  expect(
    isVerifiedMultiLineImplicit('Gloam Ring', [
      '+1 Prefix Modifier allowed',
      '-1 Suffix Modifier allowed',
    ]),
  ).toBe(false)
  expect(
    isVerifiedMultiLineImplicit('Dusk Ring', [
      '+3 Prefix Modifier allowed',
      '-1 Suffix Modifier allowed',
    ]),
  ).toBe(false)
  expect(isVerifiedSerleBase('Infernal Crossbow', 'Crossbows')).toBe(true)
  expect(isVerifiedSerleBase('Infernal Crossbow', 'Bows')).toBe(false)
  expect(isVerifiedSerleBase('Dusk Ring', 'Rings')).toBe(false)
})

describe('首页粘贴严格分流（DESIGN §6.1）', () => {
  it('识别含槽位与无槽位的合法 .build，不依赖 inventory_slots 子串', () => {
    const withSlots = classifyPastedText(
      JSON.stringify({ name: 'Act 1 Bow', inventory_slots: [{ inventory_id: 'Weapon1' }] }),
    )
    expect(withSlots.kind).toBe('build')
    if (withSlots.kind === 'build') {
      expect(withSlots.name).toBe('Act 1 Bow')
      expect(withSlots.slotCount).toBe(1)
    }

    const noSlots = classifyPastedText(
      JSON.stringify({ name: 'Skill Only Build', skills: ['Metadata/Items/Gems/SkillGemArc'] }),
    )
    expect(noSlots.kind).toBe('build')
    if (noSlots.kind === 'build') {
      expect(noSlots.name).toBe('Skill Only Build')
      expect(noSlots.slotCount).toBe(0)
      expect(noSlots.skillCount).toBe(1)
    }
  })

  it('区分普通 JSON 对象、疑似配置 JSON、字段损坏的构筑与残缺 JSON', () => {
    expect(classifyPastedText('{}').kind).toBe('ordinary-json')
    expect(classifyPastedText('[1,2]').kind).toBe('ordinary-json')
    expect(classifyPastedText('{"theme":"dark","version":1}').kind).toBe('ordinary-json')
    expect(classifyPastedText('{"name":"   "}').kind).toBe('ordinary-json')
    expect(classifyPastedText('{"name":"broken","inventory_slots":"bad"}').kind).toBe(
      'invalid-build',
    )
    expect(
      classifyPastedText(
        JSON.stringify({
          name: 'Invalid structures',
          description: 17,
          skills: [null],
          inventory_slots: [null],
        }),
      ).kind,
    ).toBe('invalid-build')
    expect(classifyPastedText('{"name":"unterminated').kind).toBe('invalid-json')

    const pkg = classifyPastedText(
      JSON.stringify({ name: 'demo-package', version: '1.0.0', scripts: { test: 'vitest' } }),
    )
    expect(pkg.kind).toBe('build')
    if (pkg.kind === 'build') expect(pkg.confidence).toBe('ambiguous')

    // 常见 package.json 带 description / author 时仍须判定为疑似配置，绝不能绕过确认（R2-8）
    const pkgWithMeta = classifyPastedText(
      JSON.stringify({
        name: 'test-pkg',
        version: '1.0.0',
        description: 'web client',
        author: 'Alice',
        scripts: { test: 'vitest' },
      }),
    )
    expect(pkgWithMeta.kind).toBe('build')
    if (pkgWithMeta.kind === 'build') expect(pkgWithMeta.confidence).toBe('ambiguous')

    // weapon_set 越界（>2）须按 docs/build-format.md:40 拒绝（R2-9）
    const badWeaponSet = classifyPastedText(
      JSON.stringify({
        name: 'Weapon group audit',
        passives: [{ id: 'strength89', weapon_set: 3 }],
      }),
    )
    expect(badWeaponSet.kind).toBe('invalid-build')
    if (badWeaponSet.kind === 'invalid-build') expect(badWeaponSet.error).toContain('weapon_set')

    const validWeaponSet = classifyPastedText(
      JSON.stringify({ name: 'Weapon group ok', passives: [{ id: 'strength89', weapon_set: 2 }] }),
    )
    expect(validWeaponSet.kind).toBe('build')

    const minimal = classifyPastedText(JSON.stringify({ name: 'Pure Title Build' }))
    expect(minimal.kind).toBe('build')
    if (minimal.kind === 'build') expect(minimal.confidence).toBe('minimal')
  })

  it('可编辑控件判定准确，确保全局粘贴不劫持输入框/文本域', () => {
    const input = document.createElement('input')
    const textarea = document.createElement('textarea')
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    const child = document.createElement('span')
    editable.append(child)
    const div = document.createElement('div')

    expect(isEditableTarget(input)).toBe(true)
    expect(isEditableTarget(textarea)).toBe(true)
    expect(isEditableTarget(editable)).toBe(true)
    expect(isEditableTarget(child)).toBe(true)
    expect(isEditableTarget(div)).toBe(false)
    expect(isEditableTarget(null)).toBe(false)
  })
})

describe('内置样本与真实词典、三态通货规则引擎', () => {
  it('默认稀有弓：真实词典全部命中、正确计算总秒伤/双值均伤条、预兆可规避想保词缀', () => {
    const bow = ALTAR_PRESETS.find((p) => p.id === 'bow')
    expect(bow).toBeDefined()
    const res = inspectAltarItem(bow?.text ?? '', realDict)
    expect(res.ok).toBe(true)
    if (!res.ok) return

    const { view } = res
    expect(view.item.diagnostics).toEqual([])
    expect(view.baseEn).toBe('Dualstring Bow')
    expect(view.unresolvedCount).toBe(0)
    expect(view.socketCount).toBe(2)
    expect(view.weaponDps).toEqual({
      aps: 1.45,
      physDps: 242,
      eleDps: 61,
      chaosDps: 0,
      totalDps: 303,
    })
    expect(view.prefixes).toHaveLength(2)
    expect(view.suffixes).toHaveLength(2)
    const fireMod = view.prefixes[1]
    expect(fireMod?.stats[0]?.rollSummaries[0]?.label).toBe('均伤区间 37–47.5')

    // 锁定未破裂前缀，无预兆时混沌石预警 1/3，切「仅移除后缀」预兆后变为安全保底
    const kept = new Set(fireMod ? [fireMod.key] : [])
    const chaosNoOmen = evaluateCurrencyLens('chaos', 'none', view, kept)
    expect(chaosNoOmen.operable).toBe(true)
    expect(chaosNoOmen.alertKind).toBe('warn')
    expect(chaosNoOmen.alertText).toContain('1/3')

    const chaosSuffixOmen = evaluateCurrencyLens('chaos', 'suffix', view, kept)
    expect(chaosSuffixOmen.operable).toBe(true)
    expect(chaosSuffixOmen.alertKind).toBe('safe')
    expect(chaosSuffixOmen.rowEffects.get(fireMod?.key ?? '')?.tone).toBe('immune')

    // 已有破裂词缀：破裂石必须标示不可用且零风险百分比
    const fracture = evaluateCurrencyLens('fracture', 'none', view, kept)
    expect(fracture.operable).toBe(false)
    expect(fracture.rowEffects.size).toBe(0)
    expect(fracture.ruleText).not.toMatch(/%/)
  })

  it('魔法法器样本通过 23 种普通法器 CoE 保真验收，直接解锁 verified-ready', () => {
    const focus = ALTAR_PRESETS.find((p) => p.id === 'focus')
    const res = inspectAltarItem(focus?.text ?? '', realDict)
    expect(res.ok).toBe(true)
    if (!res.ok) return

    expect(res.view.baseEn).toBe('Crystal Focus')
    expect(res.view.coeStatus).toBe('verified-ready')
    expect(res.view.bridgeReasons).toEqual([])
    expect(res.view.coeUrl).toContain('https://beta.craftofexile.com/?game=poe2&eimport=')

    // 魔法稀有度不可使用混沌/崇高/破裂，但可使用剥离与神圣
    expect(evaluateCurrencyLens('chaos', 'none', res.view, new Set()).operable).toBe(false)
    expect(evaluateCurrencyLens('exalt', 'none', res.view, new Set()).operable).toBe(false)
    expect(evaluateCurrencyLens('fracture', 'none', res.view, new Set()).operable).toBe(false)
    expect(evaluateCurrencyLens('annul', 'none', res.view, new Set()).operable).toBe(true)
    expect(evaluateCurrencyLens('divine', 'none', res.view, new Set()).operable).toBe(true)
  })

  it('已腐化稀有戒指：可完整鉴装，但 5 种通货全部前置拦截且零百分比风险', () => {
    const corrupted = ALTAR_PRESETS.find((p) => p.id === 'corrupted')
    const res = inspectAltarItem(corrupted?.text ?? '', realDict)
    expect(res.ok).toBe(true)
    if (!res.ok) return

    expect(res.view.flags.corrupted).toBe(true)
    expect(res.view.baseEn).toBe('Sapphire Ring')
    expect(res.view.implicits).toHaveLength(1)
    expect(res.view.prefixes).toHaveLength(2)
    expect(res.view.suffixes).toHaveLength(2)

    const orbs: OrbId[] = ['chaos', 'exalt', 'annul', 'divine', 'fracture']
    for (const orb of orbs) {
      const lens = evaluateCurrencyLens(orb, 'none', res.view, new Set())
      expect(lens.operable, orb).toBe(false)
      expect(lens.rowEffects.size, orb).toBe(0)
      expect(lens.ruleText, orb).not.toMatch(/%|\d+\/\d+/)
      expect(lens.alertText, orb).not.toMatch(/%|\d+\/\d+/)
    }
  })

  it('已镜像、未鉴定与不足 4 词缀破裂门槛均前置拦截，4 词缀未破裂稀有装备正常解锁破裂石', () => {
    const mirroredText = [
      '物品类别: 戒指',
      '稀有度: 稀有',
      '镜影之环',
      'Sapphire Ring',
      '--------',
      '物品等级: 80',
      '--------',
      '{ 前缀词缀 "强壮" (阶级: 1) — 生命 }',
      '+90(90-99) 生命上限',
      '--------',
      '镜像',
    ].join('\n')
    const mirrored = inspectAltarItem(mirroredText, realDict)
    expect(mirrored.ok).toBe(true)
    if (mirrored.ok) {
      expect(evaluateCurrencyLens('chaos', 'none', mirrored.view, new Set()).operable).toBe(false)
      expect(evaluateCurrencyLens('divine', 'none', mirrored.view, new Set()).operable).toBe(false)
    }

    const threeModsRare = [
      '物品类别: 戒指',
      '稀有度: 稀有',
      '三词之环',
      'Sapphire Ring',
      '--------',
      '物品等级: 80',
      '--------',
      '{ 前缀词缀 "强壮" (阶级: 1) — 生命 }',
      '+90(90-99) 生命上限',
      '{ 前缀词缀 "法力" (阶级: 2) — 魔力 }',
      '+60(60-69) 魔力上限',
      '{ 后缀词缀 "烈焰" (阶级: 1) — 元素, 火焰, 抗性 }',
      '火焰抗性 +36(36-40)%',
    ].join('\n')
    const three = inspectAltarItem(threeModsRare, realDict)
    expect(three.ok).toBe(true)
    if (three.ok) {
      const fr = evaluateCurrencyLens('fracture', 'none', three.view, new Set())
      expect(fr.operable).toBe(false)
      expect(fr.ruleText).toContain('还差 1 条')
      expect(fr.ruleText).not.toMatch(/%/)
    }

    const fourModsRare = `${threeModsRare}\n{ 后缀词缀 "雷电" (阶级: 2) — 元素, 闪电, 抗性 }\n闪电抗性 +31(30-35)%`
    const four = inspectAltarItem(fourModsRare, realDict)
    expect(four.ok).toBe(true)
    if (four.ok) {
      const fr = evaluateCurrencyLens('fracture', 'none', four.view, new Set())
      expect(fr.operable).toBe(true)
      expect(fr.ruleText).toContain('1/4')
    }
  })

  it('武器 DPS 与双值点伤 / 非伤害双数值 / 固定值 Roll 计算准确且不混算', () => {
    expect(computeWeaponDps(['能量护盾: 90'])).toBeNull()
    expect(
      computeWeaponDps(['物理伤害: 100-200', '元素伤害: 10-30, 20-40', '每秒攻击次数: 2.00']),
    ).toEqual({
      aps: 2,
      physDps: 300,
      eleDps: 100,
      chaosDps: 0,
      totalDps: 400,
    })
    expect(
      computeRollSummaries(
        [
          { value: 30, range: [20, 40] },
          { value: 60, range: [40, 80] },
        ],
        'Adds 30(20-40) to 60(40-80) Fire Damage',
      ),
    ).toEqual([{ label: '均伤区间 30–60', pct: 50 }])

    // 非伤害双数值（几率 + 秒数）绝不能合并为“均伤”
    expect(
      computeRollSummaries(
        [
          { value: 15, range: [10, 20] },
          { value: 3, range: [2, 5] },
        ],
        '15(10-20)% chance to Intimidate Enemies for 3(2-5) seconds on Hit',
      ),
    ).toEqual([
      { label: '第 1 项数值区间 10–20', pct: 50 },
      { label: '第 2 项数值区间 2–5', pct: 33 },
    ])

    // 固定值 (1-1) 不渲染伪 100% 进度条
    expect(computeRollSummaries([{ value: 1, range: [1, 1] }], '+1(1-1) to Level')).toEqual([
      { label: '固定值 1', pct: null },
    ])
  })

  it('缺失高级词缀头或存在未分类正文时暂停通货空位/命中率计算并拦截 CoE 链接（B1 / B8）', () => {
    const flatCopy = [
      'Item Class: Rings',
      'Rarity: Rare',
      'Plain Ring',
      'Sapphire Ring',
      '--------',
      'Item Level: 80',
      '--------',
      '+90 to maximum Life',
      '+60 to maximum Mana',
      '+35% to Fire Resistance',
      '+32% to Cold Resistance',
      '+30% to Lightning Resistance',
      '+15 to Strength',
    ].join('\n')
    const flatRes = inspectAltarItem(flatCopy, realDict)
    expect(flatRes.ok).toBe(true)
    if (flatRes.ok) {
      expect(flatRes.view.hasUncertainAffixStructure).toBe(true)
      expect(flatRes.view.unknownLines).toHaveLength(6)
      expect(flatRes.view.coeStatus).toBe('blocked')
      expect(flatRes.view.coeUrl).toBeNull()
      for (const orb of ['chaos', 'exalt', 'annul', 'divine', 'fracture'] as OrbId[]) {
        const lens = evaluateCurrencyLens(orb, 'none', flatRes.view, new Set())
        expect(lens.operable, orb).toBe(false)
        expect(lens.ruleText, orb).not.toMatch(/%|\d+\/\d+|空位/)
      }
    }

    const focusWithExtra = [
      '物品类别: 法器',
      '稀有度: 魔法',
      'Crystal Focus',
      '--------',
      '物品等级: 78',
      '--------',
      '{ 前缀词缀 "护盾" (阶级: 2) — 防御 }',
      '+45(40-50) 能量护盾上限',
      '--------',
      '未识别的属性区块',
    ].join('\n')
    const extraRes = inspectAltarItem(focusWithExtra, realDict)
    expect(extraRes.ok).toBe(true)
    if (extraRes.ok) {
      expect(extraRes.view.coeStatus).toBe('blocked')
      expect(extraRes.view.coeUrl).toBeNull()
      expect(extraRes.view.coeNotice).not.toContain('全部正文已转为英文')
    }
  })

  it('容量规则识别 Lament Amulet -1 前缀与 Serle 符文 +1 后缀（B2）', () => {
    const lament = [
      'Item Class: Amulets',
      'Rarity: Rare',
      'Sorrow Talisman',
      'Lament Amulet',
      '--------',
      'Item Level: 82',
      '--------',
      '{ Implicit Modifier }',
      '-1 Prefix Modifier allowed',
      '--------',
      'Grants Skill: Level 12 Arctic Armour',
      '--------',
      '{ Prefix Modifier "A" (Tier: 1) }',
      '+90(80-99) to maximum Life',
      '{ Prefix Modifier "B" (Tier: 1) }',
      '+60(50-69) to maximum Mana',
      '{ Suffix Modifier "C" (Tier: 1) }',
      '+35(30-40)% to Fire Resistance',
      '{ Suffix Modifier "D" (Tier: 1) }',
      '+35(30-40)% to Cold Resistance',
      '{ Suffix Modifier "E" (Tier: 1) }',
      '+35(30-40)% to Lightning Resistance',
    ].join('\n')
    const lamentRes = inspectAltarItem(lament, realDict)
    expect(lamentRes.ok).toBe(true)
    if (lamentRes.ok) {
      expect(lamentRes.view.maxPrefixes).toBe(2)
      expect(lamentRes.view.maxSuffixes).toBe(3)
      const exalt = evaluateCurrencyLens('exalt', 'none', lamentRes.view, new Set())
      expect(exalt.operable).toBe(false)
      expect(orbEligibilityHint('exalt', lamentRes.view)).toBe('词缀已满')
    }

    const serleBow = [
      'Item Class: Bows',
      'Rarity: Rare',
      'Rune Bow',
      'Dualstring Bow',
      '--------',
      'Item Level: 82',
      '--------',
      '+1 Suffix Modifier allowed (rune)',
      '--------',
      '{ Prefix Modifier "P1" (Tier: 1) }',
      '140(135-154)% increased Physical Damage',
      '{ Prefix Modifier "P2" (Tier: 1) }',
      '+90(80-99) to maximum Life',
      '{ Prefix Modifier "P3" (Tier: 1) }',
      '+60(50-69) to maximum Mana',
      '{ Suffix Modifier "S1" (Tier: 1) }',
      '+35(30-40)% to Fire Resistance',
      '{ Suffix Modifier "S2" (Tier: 1) }',
      '+35(30-40)% to Cold Resistance',
      '{ Suffix Modifier "S3" (Tier: 1) }',
      '+35(30-40)% to Lightning Resistance',
    ].join('\n')
    const serleRes = inspectAltarItem(serleBow, realDict)
    expect(serleRes.ok).toBe(true)
    if (serleRes.ok) {
      expect(serleRes.view.maxPrefixes).toBe(3)
      expect(serleRes.view.maxSuffixes).toBe(4)
      const exalt = evaluateCurrencyLens('exalt', 'none', serleRes.view, new Set())
      expect(exalt.operable).toBe(true)
      expect(exalt.ruleText).toContain('1 后缀空位')
      expect(orbEligibilityHint('exalt', serleRes.view)).toBeNull()
    }
  })

  it('破裂排除亵渎候选、神圣支持固有区间并拒绝纯固定值、单数 Charm 拦全通货（B3 / B4 / B5）', () => {
    const desecratedRing = [
      'Item Class: Rings',
      'Rarity: Rare',
      'Abyss Loop',
      'Sapphire Ring',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "P1" (Tier: 1) }',
      '+90(80-99) to maximum Life',
      '{ Prefix Modifier "P2" (Tier: 1) }',
      '+60(50-69) to maximum Mana',
      '{ Suffix Modifier "S1" (Tier: 1) }',
      '+35(30-40)% to Fire Resistance',
      '{ Desecrated Suffix Modifier "S2" (Tier: 1) }',
      '+32(30-35)% to Cold Resistance (desecrated)',
    ].join('\n')
    const dRes = inspectAltarItem(desecratedRing, realDict)
    expect(dRes.ok).toBe(true)
    if (dRes.ok) {
      const fr = evaluateCurrencyLens('fracture', 'none', dRes.view, new Set())
      expect(fr.operable).toBe(true)
      expect(fr.ruleText).toContain('1/3')
      expect(fr.ruleText).not.toContain('1/4')
      const desKey = dRes.view.suffixes[1]?.key ?? ''
      expect(fr.rowEffects.get(desKey)).toEqual({ tone: 'immune', tag: '亵渎不可锁定' })
    }

    const implicitOnlyDivine = [
      'Item Class: Rings',
      'Rarity: Rare',
      'Lock Band',
      'Sapphire Ring',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Implicit Modifier }',
      '+25(20-30)% to Cold Resistance',
      '--------',
      '{ Fractured Prefix Modifier "P1" (Tier: 1) }',
      '+90(80-99) to maximum Life (fractured)',
      '--------',
      'Fractured Item',
    ].join('\n')
    const impRes = inspectAltarItem(implicitOnlyDivine, realDict)
    expect(impRes.ok).toBe(true)
    if (impRes.ok) {
      const div = evaluateCurrencyLens('divine', 'none', impRes.view, new Set())
      expect(div.operable).toBe(true)
      expect(div.rowEffects.get(impRes.view.implicits[0]?.key ?? '')?.tag).toBe('重掷固有数值')
    }

    const fixedOnlyMagic = [
      'Item Class: Rings',
      'Rarity: Magic',
      'Sapphire Ring',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "Fixed" (Tier: 1) }',
      '+1(1-1) to Level of all Skill Gems',
    ].join('\n')
    const fixRes = inspectAltarItem(fixedOnlyMagic, realDict)
    expect(fixRes.ok).toBe(true)
    if (fixRes.ok) {
      const div = evaluateCurrencyLens('divine', 'none', fixRes.view, new Set())
      expect(div.operable).toBe(false)
      expect(orbEligibilityHint('divine', fixRes.view)).toBe('无浮动数值')
    }

    const singularCharm = [
      'Item Class: Charm',
      'Rarity: Magic',
      'Thawing Charm',
      '--------',
      'Item Level: 75',
      '--------',
      '{ Prefix Modifier "P" (Tier: 1) }',
      '15(10-20)% increased Duration',
    ].join('\n')
    const charmRes = inspectAltarItem(singularCharm, realDict)
    expect(charmRes.ok).toBe(true)
    if (charmRes.ok) {
      for (const orb of ['chaos', 'exalt', 'annul', 'divine', 'fracture'] as OrbId[]) {
        expect(evaluateCurrencyLens(orb, 'none', charmRes.view, new Set()).operable, orb).toBe(
          false,
        )
        expect(orbEligibilityHint(orb, charmRes.view), orb).toBe('不可用')
      }
    }
  })

  it('3 个缺少中文译名的已验证英文法器可直接解锁 CoE，英文装备显示中文类别与词缀对照（B7 / B10）', () => {
    for (const base of ['Attuned Focus', 'Elegant Focus', 'Magus Focus'] as const) {
      const text = [
        'Item Class: Foci',
        'Rarity: Magic',
        base,
        '--------',
        'Item Level: 78',
        '--------',
        '{ Prefix Modifier "Protective" (Tier: 2) }',
        '+45(40-50) to maximum Energy Shield',
      ].join('\n')
      const res = inspectAltarItem(text, realDict)
      expect(res.ok, base).toBe(true)
      if (res.ok) {
        expect(res.view.baseEn, base).toBe(base)
        expect(res.view.coeStatus, base).toBe('verified-ready')
        expect(res.view.coeUrl, base).toContain('eimport=')
      }
    }

    const enRing = [
      'Item Class: Rings',
      'Rarity: Rare',
      'Soul Coil',
      'Sapphire Ring',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "Healthy" (Tier: 5) }',
      '+31(30-39) to maximum Life',
    ].join('\n')
    const ringRes = inspectAltarItem(enRing, realDict)
    expect(ringRes.ok).toBe(true)
    if (ringRes.ok) {
      expect(ringRes.view.classDisplay).toBe('戒指')
      expect(ringRes.view.baseZh).toBeNull()
      expect(ringRes.view.baseDisplay).toBe('Sapphire Ring')
      expect(ringRes.view.prefixes[0]?.stats[0]?.chinese).toBe('+31(30-39) 生命上限')
    }
  })

  it('R2 回归全覆盖：多行缺组头、未定位破裂、3P/1S 稀有珠宝、非法/重复 Serle、荆棘均伤、中英混排技能与英文负抗', () => {
    // R2-1: 相邻后缀删除末条组头导致两行并入一组 → 阻断通货与 CoE，绝不误报 33%
    const missingNeighborHeader = [
      'Item Class: Rings',
      'Rarity: Rare',
      'Merge Ring',
      'Sapphire Ring',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "Healthy" (Tier: 5) }',
      '+31(30-39) to maximum Life',
      '{ Prefix Modifier "Beryl" (Tier: 5) }',
      '+31(30-39) to maximum Mana',
      '{ Suffix Modifier "of the Whelpling" (Tier: 7) — Elemental, Fire, Resistance }',
      '+15(12-16)% to Fire Resistance',
      '+15(12-16)% to Cold Resistance',
    ].join('\n')
    const r1 = inspectAltarItem(missingNeighborHeader, realDict)
    expect(r1.ok).toBe(true)
    if (r1.ok) {
      expect(r1.view.hasUncertainAffixStructure).toBe(true)
      expect(r1.view.coeStatus).toBe('blocked')
      expect(r1.view.coeUrl).toBeNull()
      for (const orb of ['chaos', 'exalt', 'annul', 'divine', 'fracture'] as OrbId[]) {
        const lens = evaluateCurrencyLens(orb, 'none', r1.view, new Set())
        expect(lens.operable, orb).toBe(false)
        expect(lens.ruleText, orb).not.toMatch(/33%|1\/3|空位/)
      }
    }

    // R2-2: 仅有物品级 Fractured Item 而无行级 (fractured) → 混沌不可对全组标 1/4 风险
    const unlocatedFracture = [
      'Item Class: Rings',
      'Rarity: Rare',
      'Lost Lock',
      'Sapphire Ring',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "P1" (Tier: 1) }',
      '+90(80-99) to maximum Life',
      '{ Prefix Modifier "P2" (Tier: 1) }',
      '+60(50-69) to maximum Mana',
      '{ Suffix Modifier "S1" (Tier: 1) }',
      '+35(30-40)% to Fire Resistance',
      '{ Suffix Modifier "S2" (Tier: 1) }',
      '+35(30-40)% to Cold Resistance',
      '--------',
      'Fractured Item',
    ].join('\n')
    const r2 = inspectAltarItem(unlocatedFracture, realDict)
    expect(r2.ok).toBe(true)
    if (r2.ok) {
      expect(r2.view.hasUnlocatedFracture).toBe(true)
      const chaos = evaluateCurrencyLens('chaos', 'none', r2.view, new Set())
      expect(chaos.operable).toBe(false)
      expect(chaos.rowEffects.size).toBe(0)
      expect(orbEligibilityHint('chaos', r2.view)).toBe('待定位破裂')
      expect(orbEligibilityHint('fracture', r2.view)).toBe('已破裂')
    }

    // R2-3: 稀有珠宝 3P/1S（无工艺增容残留）应有 1 后缀空位；2P/2S 为满槽
    const jewel3p1s = [
      'Item Class: Jewels',
      'Rarity: Rare',
      'Crimson Shard',
      'Ruby',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "P1" (Tier: 1) }',
      '+10(8-12) to Strength',
      '{ Prefix Modifier "P2" (Tier: 1) }',
      '+10(8-12) to Dexterity',
      '{ Prefix Modifier "P3" (Tier: 1) }',
      '+10(8-12) to Intelligence',
      '{ Suffix Modifier "S1" (Tier: 1) }',
      '+10(8-12)% to Fire Resistance',
    ].join('\n')
    const r3a = inspectAltarItem(jewel3p1s, realDict)
    expect(r3a.ok).toBe(true)
    if (r3a.ok) {
      const exalt = evaluateCurrencyLens('exalt', 'none', r3a.view, new Set())
      expect(exalt.operable).toBe(true)
      expect(exalt.ruleText).toContain('1 后缀空位')
      expect(exalt.highlightOpenP).toBe(false)
      expect(exalt.highlightOpenS).toBe(true)
    }
    const jewel2p2s = [
      'Item Class: Jewels',
      'Rarity: Rare',
      'Balanced Shard',
      'Ruby',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "P1" (Tier: 1) }',
      '+10(8-12) to Strength',
      '{ Prefix Modifier "P2" (Tier: 1) }',
      '+10(8-12) to Dexterity',
      '{ Suffix Modifier "S1" (Tier: 1) }',
      '+10(8-12)% to Fire Resistance',
      '{ Suffix Modifier "S2" (Tier: 1) }',
      '+10(8-12)% to Cold Resistance',
    ].join('\n')
    const r3b = inspectAltarItem(jewel2p2s, realDict)
    expect(r3b.ok).toBe(true)
    if (r3b.ok) {
      expect(evaluateCurrencyLens('exalt', 'none', r3b.view, new Set()).operable).toBe(false)
    }

    // R2-4: 戒指加 Serle 符文 & 弓加重复两条 Serle 符文均不增加空位
    const ringWithSerle = [
      'Item Class: Rings',
      'Rarity: Rare',
      'Illegal Ring',
      'Sapphire Ring',
      '--------',
      'Sockets: S',
      '--------',
      'Item Level: 80',
      '--------',
      '+1 Suffix Modifier allowed (rune)',
      '--------',
      '{ Prefix Modifier "P1" (Tier: 1) }',
      '+90(80-99) to maximum Life',
      '{ Prefix Modifier "P2" (Tier: 1) }',
      '+60(50-69) to maximum Mana',
      '{ Prefix Modifier "P3" (Tier: 1) }',
      '+40(35-45) to maximum Energy Shield',
      '{ Suffix Modifier "S1" (Tier: 1) }',
      '+35(30-40)% to Fire Resistance',
      '{ Suffix Modifier "S2" (Tier: 1) }',
      '+35(30-40)% to Cold Resistance',
      '{ Suffix Modifier "S3" (Tier: 1) }',
      '+35(30-40)% to Lightning Resistance',
    ].join('\n')
    const r4a = inspectAltarItem(ringWithSerle, realDict)
    expect(r4a.ok).toBe(true)
    if (r4a.ok) {
      expect(r4a.view.maxSuffixes).toBe(3)
      expect(evaluateCurrencyLens('exalt', 'none', r4a.view, new Set()).operable).toBe(false)
    }
    const bowDupSerle = [
      'Item Class: Bows',
      'Rarity: Rare',
      'Dup Bow',
      'Dualstring Bow',
      '--------',
      'Item Level: 82',
      '--------',
      '+1 Suffix Modifier allowed (rune)',
      '+1 Suffix Modifier allowed (rune)',
      '--------',
      '{ Prefix Modifier "P1" (Tier: 1) }',
      '140(135-154)% increased Physical Damage',
      '{ Prefix Modifier "P2" (Tier: 1) }',
      '+90(80-99) to maximum Life',
      '{ Prefix Modifier "P3" (Tier: 1) }',
      '+60(50-69) to maximum Mana',
      '{ Suffix Modifier "S1" (Tier: 1) }',
      '+35(30-40)% to Fire Resistance',
      '{ Suffix Modifier "S2" (Tier: 1) }',
      '+35(30-40)% to Cold Resistance',
      '{ Suffix Modifier "S3" (Tier: 1) }',
      '+35(30-40)% to Lightning Resistance',
    ].join('\n')
    const r4b = inspectAltarItem(bowDupSerle, realDict)
    expect(r4b.ok).toBe(true)
    if (r4b.ok) {
      expect(r4b.view.maxSuffixes).toBe(3)
      expect(evaluateCurrencyLens('exalt', 'none', r4b.view, new Set()).operable).toBe(false)
    }

    // R2-5: 真实物理荆棘点伤（无 Adds / 无附加）合并为均伤区间 2–3 (50%)
    expect(
      computeRollSummaries(
        [
          { value: 2, range: [1, 2] },
          { value: 3, range: [3, 4] },
        ],
        '2(1-2) to 3(3-4) Physical Thorns damage',
      ),
    ).toEqual([{ label: '均伤区间 2–3', pct: 50 }])
    expect(
      computeRollSummaries(
        [
          { value: 2, range: [1, 2] },
          { value: 3, range: [3, 4] },
        ],
        '2(1-2) - 3(3-4) 物理荆棘伤害',
      ),
    ).toEqual([{ label: '均伤区间 2–3', pct: 50 }])

    // R2-6: 英文标签下混入中文技能名拦截 CoE 链接
    const mixedSkill = [
      'Item Class: Amulets',
      'Rarity: Rare',
      'Mixed Amulet',
      'Lament Amulet',
      '--------',
      'Item Level: 82',
      '--------',
      '{ Implicit Modifier }',
      '-1 Prefix Modifier allowed',
      '--------',
      'Grants Skill: Level 12 极地装甲',
      '--------',
      '{ Prefix Modifier "P1" (Tier: 1) }',
      '+90(80-99) to maximum Life',
    ].join('\n')
    const r6 = inspectAltarItem(mixedSkill, realDict)
    expect(r6.ok).toBe(true)
    if (r6.ok) {
      expect(r6.view.coeStatus).toBe('blocked')
      expect(r6.view.coeUrl).toBeNull()
    }

    // R2-7: 英文句中负抗性在中文对照中完整保留负号
    const negResItem = [
      'Item Class: Helmets',
      'Rarity: Rare',
      'Frost Crown',
      'Twig Circlet',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Suffix Modifier "S1" (Tier: 1) }',
      'Enemies in your Presence have -10(-15--5)% to Fire Resistance',
      '{ Suffix Modifier "S2" (Tier: 1) }',
      'Enemies you Curse have -10% to Chaos Resistance',
    ].join('\n')
    const r7 = inspectAltarItem(negResItem, realDict)
    expect(r7.ok).toBe(true)
    if (r7.ok) {
      expect(r7.view.suffixes[0]?.stats[0]?.chinese).toContain('-10(-15--5)%')
      expect(r7.view.suffixes[1]?.stats[0]?.chinese).toContain('-10%')
    }

    // R2 Advisory (B4): 缺失区间提示“缺区间数据”，区别于固定值 (1-1) 的“无浮动数值”
    const noRangeRing = [
      'Item Class: Rings',
      'Rarity: Magic',
      'Sapphire Ring',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "Healthy" (Tier: 5) }',
      '+31 to maximum Life',
    ].join('\n')
    const rAdv = inspectAltarItem(noRangeRing, realDict)
    expect(rAdv.ok).toBe(true)
    if (rAdv.ok) {
      expect(orbEligibilityHint('divine', rAdv.view)).toBe('缺区间数据')
      expect(evaluateCurrencyLens('divine', 'none', rAdv.view, new Set()).ruleText).toContain(
        '缺少 (最小-最大) 数值区间',
      )
    }
  })

  it('R3 回归：真混合词缀放行、固有吸纳无头行拦截、Serle 基底/畸形行/普通药剂全拦截、台服括号不误判均伤', () => {
    // 真实复合词缀（Squire's Crude Bow）正常可操作且 4 词缀 1/4
    const squireBow = [
      'Item Class: Bows',
      'Rarity: Rare',
      'Squire Bow',
      'Crude Bow',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "Squire\'s" (Tier: 8) }',
      '17(15-19)% increased Physical Damage',
      '+18(16-20) to Accuracy Rating',
      '{ Prefix Modifier "Healthy" (Tier: 5) }',
      '+31(30-39) to maximum Life',
      '{ Suffix Modifier "of the Whelpling" (Tier: 7) }',
      '+15(12-16)% to Fire Resistance',
      '{ Suffix Modifier "of the Seal" (Tier: 7) }',
      '+15(12-16)% to Cold Resistance',
    ].join('\n')
    const sqRes = inspectAltarItem(squireBow, realDict)
    expect(sqRes.ok).toBe(true)
    if (sqRes.ok) {
      expect(sqRes.view.hasUncertainAffixStructure).toBe(false)
      const chaos = evaluateCurrencyLens('chaos', 'none', sqRes.view, new Set())
      expect(chaos.operable).toBe(true)
      expect(chaos.ruleText).toContain('1/4')
      expect(sqRes.view.coeUrl).toContain('eimport=')
    }

    // R3-1: Sapphire Ring 固有组吸纳无头显式生命行 → 严格阻断通货与 CoE
    const implicitAbsorbed = [
      'Item Class: Rings',
      'Rarity: Rare',
      'Absorbed Ring',
      'Sapphire Ring',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Implicit Modifier }',
      '+25(20-30)% to Cold Resistance',
      '+31(30-39) to maximum Life',
      '{ Prefix Modifier "Beryl" (Tier: 5) }',
      '+31(30-39) to maximum Mana',
      '{ Suffix Modifier "of the Whelpling" (Tier: 7) }',
      '+15(12-16)% to Fire Resistance',
      '{ Suffix Modifier "of the Seal" (Tier: 7) }',
      '+15(12-16)% to Cold Resistance',
    ].join('\n')
    const impAbsRes = inspectAltarItem(implicitAbsorbed, realDict)
    expect(impAbsRes.ok).toBe(true)
    if (impAbsRes.ok) {
      expect(impAbsRes.view.hasUncertainAffixStructure).toBe(true)
      expect(impAbsRes.view.coeStatus).toBe('blocked')
      expect(evaluateCurrencyLens('chaos', 'none', impAbsRes.view, new Set()).operable).toBe(false)
      expect(evaluateCurrencyLens('exalt', 'none', impAbsRes.view, new Set()).operable).toBe(false)
    }

    // R3-2: 未识别畸形符文行绝不靠子串正则凭空增加空位
    const bogusRuneBow = [
      'Item Class: Bows',
      'Rarity: Rare',
      'Bogus Bow',
      'Dualstring Bow',
      '--------',
      'Item Level: 82',
      '--------',
      '+1 Suffix Modifier allowed while in Trial (rune)',
      '--------',
      '{ Prefix Modifier "P1" (Tier: 1) }',
      '140(135-154)% increased Physical Damage',
      '{ Prefix Modifier "P2" (Tier: 1) }',
      '+90(80-99) to maximum Life',
      '{ Prefix Modifier "P3" (Tier: 1) }',
      '+60(50-69) to maximum Mana',
      '{ Suffix Modifier "S1" (Tier: 1) }',
      '+35(30-40)% to Fire Resistance',
      '{ Suffix Modifier "S2" (Tier: 1) }',
      '+35(30-40)% to Cold Resistance',
      '{ Suffix Modifier "S3" (Tier: 1) }',
      '+35(30-40)% to Lightning Resistance',
    ].join('\n')
    const bogusRes = inspectAltarItem(bogusRuneBow, realDict)
    expect(bogusRes.ok).toBe(true)
    if (bogusRes.ok) {
      expect(bogusRes.view.maxSuffixes).toBe(3)
      expect(evaluateCurrencyLens('exalt', 'none', bogusRes.view, new Set()).operable).toBe(false)
      expect(bogusRes.view.coeStatus).toBe('blocked')
    }

    // R3-3: Changeling Talisman 放行，Runeforged Changeling Talisman 与假类别戒指严格拦截
    const makeTalisman = (base: string, cls = 'Talismans') =>
      [
        `Item Class: ${cls}`,
        'Rarity: Rare',
        'Test Relic',
        base,
        '--------',
        'Item Level: 82',
        '--------',
        '+1 Suffix Modifier allowed (rune)',
        '--------',
        '{ Prefix Modifier "P1" (Tier: 1) }',
        '+90(80-99) to maximum Life',
        '{ Prefix Modifier "P2" (Tier: 1) }',
        '+60(50-69) to maximum Mana',
        '{ Prefix Modifier "P3" (Tier: 1) }',
        '+40(35-45) to maximum Energy Shield',
        '{ Suffix Modifier "S1" (Tier: 1) }',
        '+35(30-40)% to Fire Resistance',
        '{ Suffix Modifier "S2" (Tier: 1) }',
        '+35(30-40)% to Cold Resistance',
        '{ Suffix Modifier "S3" (Tier: 1) }',
        '+35(30-40)% to Lightning Resistance',
      ].join('\n')
    const normalTal = inspectAltarItem(makeTalisman('Changeling Talisman'), realDict)
    expect(normalTal.ok).toBe(true)
    if (normalTal.ok) {
      expect(evaluateCurrencyLens('exalt', 'none', normalTal.view, new Set()).operable).toBe(true)
    }
    const runeforgedTal = inspectAltarItem(makeTalisman('Runeforged Changeling Talisman'), realDict)
    expect(runeforgedTal.ok).toBe(true)
    if (runeforgedTal.ok) {
      expect(evaluateCurrencyLens('exalt', 'none', runeforgedTal.view, new Set()).operable).toBe(
        false,
      )
      expect(runeforgedTal.view.coeStatus).toBe('blocked')
    }
    const fakeBowRing = inspectAltarItem(makeTalisman('Sapphire Ring', 'Bows'), realDict)
    expect(fakeBowRing.ok).toBe(true)
    if (fakeBowRing.ok) {
      expect(evaluateCurrencyLens('exalt', 'none', fakeBowRing.view, new Set()).operable).toBe(
        false,
      )
      expect(fakeBowRing.view.coeStatus).toBe('blocked')
    }

    // R3-4: 普通戒指与魔法药剂上的非法 Serle 均须设 invalidCapacityReason 并拦 CoE
    const normalRingSerle = [
      'Item Class: Rings',
      'Rarity: Normal',
      'Sapphire Ring',
      '--------',
      'Sockets: S',
      '--------',
      'Item Level: 80',
      '--------',
      '+1 Suffix Modifier allowed (rune)',
    ].join('\n')
    const nrRes = inspectAltarItem(normalRingSerle, realDict)
    expect(nrRes.ok).toBe(true)
    if (nrRes.ok) {
      expect(nrRes.view.invalidCapacityReason).not.toBeNull()
      expect(nrRes.view.coeStatus).toBe('blocked')
    }
    const flaskSerle = [
      'Item Class: Life Flasks',
      'Rarity: Magic',
      'Ultimate Life Flask',
      '--------',
      'Sockets: S',
      '--------',
      'Item Level: 80',
      '--------',
      '+1 Suffix Modifier allowed (rune)',
    ].join('\n')
    const flRes = inspectAltarItem(flaskSerle, realDict)
    expect(flRes.ok).toBe(true)
    if (flRes.ok) {
      expect(flRes.view.invalidCapacityReason).not.toBeNull()
      expect(flRes.view.coeStatus).toBe('blocked')
    }

    // R3-5 & R3 Advisory #2: 台服力量门槛不误合均伤；一端固定点伤正确算均伤 2–2.5
    expect(
      computeRollSummaries(
        [
          { value: 12, range: [8, 12] },
          { value: 10, range: [10, 20] },
        ],
        '每12(8-12)點力量，增加10(10-20)%武器傷害',
      ),
    ).toEqual([
      { label: '第 1 项数值区间 8–12', pct: 100 },
      { label: '第 2 项数值区间 10–20', pct: 0 },
    ])
    expect(
      computeRollSummaries(
        [
          { value: 1, range: [1, 2] },
          { value: 3, range: null },
        ],
        'Adds 1(1-2) to 3 Fire damage to Attacks',
      ),
    ).toEqual([{ label: '均伤区间 2–2.5', pct: 0 }])

    // R3 Advisory #1: 混合缺区间+固定值提示“缺区间数据”，仅剩破裂词缀提示“无可重掷词缀”
    const mixedMissingFixed = [
      'Item Class: Rings',
      'Rarity: Rare',
      'Mixed Ring',
      'Sapphire Ring',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Prefix Modifier "Healthy" (Tier: 5) }',
      '+31 to maximum Life',
      '{ Suffix Modifier "Fixed" (Tier: 1) }',
      '+1(1-1) to Level of all Skill Gems',
    ].join('\n')
    const mixRes = inspectAltarItem(mixedMissingFixed, realDict)
    expect(mixRes.ok).toBe(true)
    if (mixRes.ok) {
      expect(orbEligibilityHint('divine', mixRes.view)).toBe('缺区间数据')
    }
    const onlyFractured = [
      'Item Class: Bows',
      'Rarity: Rare',
      'Locked Bow',
      'Crude Bow',
      '--------',
      'Item Level: 80',
      '--------',
      '{ Fractured Suffix Modifier "of Skill" (Tier: 1) }',
      '20(18-22)% increased Attack Speed (fractured)',
      '--------',
      'Fractured Item',
    ].join('\n')
    const frOnlyRes = inspectAltarItem(onlyFractured, realDict)
    expect(frOnlyRes.ok).toBe(true)
    if (frOnlyRes.ok) {
      expect(orbEligibilityHint('divine', frOnlyRes.view)).toBe('无可重掷词缀')
    }
  })

  it('B3：一键预兆推荐严格校验目标侧存在未破裂词缀，对侧为空或全破裂时绝不错误推荐', () => {
    // 1. 默认Dualstring Bow锁住火焰点伤前缀：后缀有 2 条未破裂词缀，推荐右旋消抹预兆且切换后必为安全保底
    const bowRes = inspectAltarItem(ALTAR_PRESETS[0]?.text ?? '', realDict)
    expect(bowRes.ok).toBe(true)
    if (bowRes.ok) {
      const firePrefix = bowRes.view.prefixes.find((p) => !p.states.includes('fractured'))
      expect(firePrefix).toBeDefined()
      const kept = new Set([firePrefix?.key ?? ''])
      const chaosWarn = evaluateCurrencyLens('chaos', 'none', bowRes.view, kept)
      expect(chaosWarn.recommendedOmen).toEqual({
        id: 'suffix',
        zhName: '右旋消抹预兆',
        enName: 'Omen of Dextral Erasure',
        actionLabel: '仅移除后缀',
      })
      const afterSwitch = evaluateCurrencyLens('chaos', 'suffix', bowRes.view, kept)
      expect(afterSwitch.operable).toBe(true)
      expect(afterSwitch.alertKind).toBe('safe')

      const annulWarn = evaluateCurrencyLens('annul', 'none', bowRes.view, kept)
      expect(annulWarn.recommendedOmen?.zhName).toBe('右旋剥离预兆')
    }

    // 2. 删除全部后缀仅留破裂前缀 + 火焰前缀：对侧无未破裂后缀，绝不能推荐仅移除后缀（避免切后变成不可用）
    const prefixOnlyBow = [
      '物品类别: 弓',
      '稀有度: 稀有',
      '烬羽之弦',
      'Dualstring Bow',
      '--------',
      '物品等级: 82',
      '--------',
      '{ 破裂 前缀词缀 "残酷" (阶级: 1) — 伤害, 物理, 攻击 }',
      '物理伤害提高 142(135-154)% (fractured)',
      '{ 前缀词缀 "焚烧" (阶级: 2) — 伤害, 元素, 火焰, 攻击 }',
      '附加 28(25-33) - 56(49-62) 火焰伤害',
      '--------',
      'Fractured Item',
    ].join('\n')
    const pOnlyRes = inspectAltarItem(prefixOnlyBow, realDict)
    expect(pOnlyRes.ok).toBe(true)
    if (pOnlyRes.ok) {
      const firePrefix = pOnlyRes.view.prefixes.find((p) => !p.states.includes('fractured'))
      const kept = new Set([firePrefix?.key ?? ''])
      const chaosWarn = evaluateCurrencyLens('chaos', 'none', pOnlyRes.view, kept)
      expect(chaosWarn.alertKind).toBe('warn')
      expect(chaosWarn.recommendedOmen).toBeNull()
      expect(chaosWarn.alertText).not.toContain('仅移除后缀')
    }
  })
})
