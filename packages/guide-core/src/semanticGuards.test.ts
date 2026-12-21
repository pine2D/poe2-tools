import { describe, expect, it } from 'vitest'
import { acceptCachedTranslation, acceptTranslation } from './accept'
import { CHECK_VERSION, checkTranslation } from './check'
import { createMatcher } from './matcher'
import { prepareBlock } from './prepare'
import { buildMessages, PROMPT_VERSION, SYSTEM_PROMPT } from './prompt'

const matcher = createMatcher({
  schemaVersion: 1,
  locale: 'zh-CN',
  hash: 'synthetic',
  entries: [],
  abbreviations: [],
})

const prepare = (text: string, extra?: { entities?: [number, number][] }) =>
  prepareBlock({ id: 'g1', kind: 'paragraph', text, ...(extra ?? {}) }, matcher)

const check = (source: string, output: string, extra?: { entities?: [number, number][] }) =>
  checkTranslation(prepare(source, extra), output, { missing: [], duplicated: [] }, 'stop')

describe('攻略提示词与语义定向护栏', () => {
  it('提示词和译后核对各自更新版本', () => {
    expect(PROMPT_VERSION).toBe('guide-v16')
    expect(CHECK_VERSION).toBe('guide-check-v7')
  })
  it.each([
    ['zh-CN', '3 个狂怒球'],
    ['zh-TW', '3 顆狂怒球'],
  ] as const)('%s 区分自然量词、数值单位与属性效果', (locale, wording) => {
    const prompt = buildMessages([prepare('Gain 3 Frenzy Charges.')], 'sep', locale)[0]?.content
    expect(prompt).toContain(wording)
    expect(prompt).toContain('百分比')
    expect(prompt).not.toContain('quoted-stat')
    const stat = prepare('Gain 3 Frenzy Charges.')
    stat.statEvidence = [{ start: 5, end: 6, token: 0, en: '3', zh: '3', evidence: [] }]
    expect(buildMessages([stat], 'sep', locale)[0]?.content).toContain('属性效果')
  })
  it.each([
    ['zh-CN', '稀有', '传奇'],
    ['zh-TW', '稀有', '傳奇'],
  ] as const)('%s 仅为明确的换装路线说明前后稀有度', (locale, rare, unique) => {
    const block = prepare('Wear a rare helmet until you can slot in a unique one.')
    const other = { ...prepare('Rare monsters have unique attacks.'), id: 'g2' }
    const prompt = buildMessages([block, other], 'end', locale)[1]?.content ?? ''
    expect(prompt.split('段号 g2')[0]).toContain(`Rare → ${rare}`)
    expect(prompt.split('段号 g2')[0]).toContain(`Unique → ${unique}`)
    expect(prompt).not.toMatch(/段号 g2：[\s\S]*(Rare →|Unique →)/)
    expect(SYSTEM_PROMPT).toContain('叠满')
  })
  it.each([
    'Do not replace a rare helmet with a unique one.',
    'Never swap a unique ring for a rare ring.',
    'You should not replace a rare ring with a unique ring.',
    'Should I replace a rare ring with a unique ring?',
    'Avoid replacing a rare ring with a unique ring.',
  ])('不为否定或不确定操作添加换装路线 %s', (source) => {
    expect(buildMessages([prepare(source)], 'end')[1]?.content).not.toContain('换装顺序')
    expect(check(source, '请保留原来的稀有装备。')).toEqual([])
  })
  it.each([
    [
      'Run a Rare Body Armor until you can slot in one of the Unique Ones.',
      '先穿稀有胸甲，再换上稀有装。',
      '换上暗金胸甲前，先穿稀有胸甲。',
    ],
    [
      'Replace a unique helmet with a rare helmet.',
      '用稀有头盔过渡，再换上传奇头盔。',
      '先戴傳奇頭盔，之後換上稀有頭盔。',
    ],
    [
      'Use a rare ring until you can equip a unique one.',
      '先戴传奇戒指，再换上稀有戒指。',
      '先用稀有戒指，再换上传奇戒指。',
    ],
  ])('稀有度缺失或换装目标相反时保留译文并提示 %s', (source, bad, good) => {
    const block = prepare(source)
    const issues = expect.arrayContaining([
      expect.objectContaining({ detail: expect.stringContaining('稀有度') }),
    ])
    expect(acceptTranslation(block, bad, 'stop')).toMatchObject({ accepted: true, issues })
    expect(acceptCachedTranslation(block, bad, [])).toMatchObject({ accepted: true, issues })
    expect(check(source, good)).toEqual([])
  })
  it.each([
    [
      'Use the skill to get Frenzy Charges, then attack to maximize DPS.',
      '先用技能叠满狂怒球，再攻击以最大化输出。',
      '叠满',
    ],
    ['Gain Power Charges.', '將暴擊球疊滿。', '叠满'],
    ['Pick up the shards.', '拾取全部碎片。', '全部'],
    ['Equip the boots.', '必须穿上靴子。', '必须'],
    ['Get 3 charges.', '获得至少 3 个球。', '至少'],
    ['Use the skill on bosses.', '僅限對頭目使用此技能。', '仅限'],
  ])('新增了原句没有的限制时只提示核对 %s', (source, bad, condition) => {
    const block = prepare(source)
    const issues = expect.arrayContaining([
      expect.objectContaining({ detail: expect.stringContaining(condition) }),
    ])
    expect(acceptTranslation(block, bad.replace('3', '⟦0⟧'), 'stop')).toMatchObject({
      accepted: true,
      issues,
    })
    expect(acceptCachedTranslation(block, bad, [])).toMatchObject({ accepted: true, issues })
  })
  it.each([
    ['Use a rare ring or a unique one.', '稀有或暗金戒指均可。'],
    ['Replace rare monsters with unique bosses.', '将稀有怪替换成首领。'],
    ['Gain maximum Frenzy Charges.', '叠满狂怒球。'],
    ['Use the skill until your charges are full.', '使用技能直到球叠满。'],
    ['Collect every shard.', '收集全部碎片。'],
    ['You need to equip the boots.', '必须穿上靴子。'],
    ['Get 3+ charges.', '至少获得 3 个球。'],
    ['Get at least 3 charges.', '至少获得 3 个球。'],
    ['Use it on bosses only.', '仅限首领战使用。'],
    ['Use it to get charges.', '只需用它获得球，无需叠满。'],
    ['Use the skill to get charges.', '使用技能获得球，叠加越多越好。'],
    ['Use `全部` as your filter.', '用 `全部` 作为筛选词。'],
    ['This is a unique choice for a rare encounter.', '这是一次罕见遭遇中的独特选择。'],
  ])('条件有依据、否定或对象不清时不提示 %s', (source, good) => {
    expect(check(source, good)).toEqual([])
  })
  it.each([
    [
      'Run a Rare Body Armor until you can slot in one of the Unique Ones.',
      '在能够镶嵌独特装备前，先使用稀有胸甲。',
      '先穿稀有胸甲，直到能换上传奇胸甲。',
    ],
    [
      'Slot in the skill on your second weapon set.',
      '將技能鑲嵌在第二組武器上。',
      '把技能配置在第二組武器上。',
    ],
    ['Socket a rune in the helmet.', '换上一枚符文。', '把符文镶到头盔上。'],
    ['Assign the skill to your second weapon set.', '穿上第二套装备。', '将技能分配到第二武器组。'],
    ['Slot in a better helmet.', '把更好的头盔配置到武器组。', '换上更好的头盔。'],
  ])('操作冲突仅提示核对，新旧译文都能阅读 %s', (source, incorrect, good) => {
    const block = prepare(source)
    const issues = expect.arrayContaining([
      expect.objectContaining({ detail: expect.stringContaining('操作') }),
    ])
    expect(acceptTranslation(block, incorrect, 'stop')).toMatchObject({
      accepted: true,
      text: incorrect,
      issues,
    })
    expect(acceptCachedTranslation(block, incorrect, [])).toMatchObject({
      accepted: true,
      text: incorrect,
      issues,
    })
    expect(check(source, good)).toEqual([])
  })
  it.each([
    ['Slot in a rune in your body armour.', '在胸甲中镶嵌符文。'],
    ['Swap your helmet and socket a gem.', '换上头盔，再镶嵌宝石。'],
    ['Slot in a better support.', '镶嵌一枚更好的辅助宝石。'],
    ['The weapon set has two sockets.', '武器组有两个镶嵌孔。'],
    ['Slot in one of these.', '镶嵌其中一个。'],
  ])('涉及多种操作或对象不明时不猜 %s', (source, output) => {
    expect(check(source, output)).toEqual([])
  })
  it('仓库检索片段整体还原，旧缓存不能改写条件或调换顺序', () => {
    const block = prepare('Check your pool (no % stash AND) first.')
    expect(block.tokens).toEqual(['no % stash AND'])
    expect(acceptTranslation(block, '先检查库存（⟦0⟧）。', 'stop')).toMatchObject({
      accepted: true,
      text: '先检查库存（no % stash AND）。',
    })
    expect(acceptCachedTranslation(block, '先检查库存（仓库 AND 不含 %）。', [])).toMatchObject({
      accepted: false,
    })
  })
  it('刷图批次、格挡和仓库检索应按原句区分', () => {
    expect(SYSTEM_PROMPT).toContain('一轮刷图')
    expect(SYSTEM_PROMPT).toContain('格挡')
  })

  it('系统提示词覆盖六类定向语义约束而不牺牲普通属性词翻译', () => {
    expect(SYSTEM_PROMPT).toContain('占位符内部可能已自带')
    expect(SYSTEM_PROMPT).toContain('Stage')
    expect(SYSTEM_PROMPT).toContain('socket')
    expect(SYSTEM_PROMPT).toContain('density')
    expect(SYSTEM_PROMPT).toContain('Monster Rarity')
    expect(SYSTEM_PROMPT).toContain('保留不确定性')
  })

  it('按对象区分装备穿戴、技能配置、插槽和库存，不把列出的奖励变成前置要求', () => {
    expect(SYSTEM_PROMPT).toMatch(/slot in.*换上.*配置.*镶嵌/)
    expect(SYSTEM_PROMPT).toMatch(/pool.*库存.*词缀池/)
    expect(SYSTEM_PROMPT).toMatch(/奖励.*前置/)
    expect(SYSTEM_PROMPT).not.toContain('动词 socket / slot in 译为')
  })

  it.each([
    ['Talk to Rian for the reward.', '与 Rian，奖励一枚宝石', '与 Rian 交谈，奖励一枚宝石'],
    ['• Speak with the guard.', '守衛', '找守衛對話'],
    ['Pick up the seal.', '封印', '拾取封印'],
    ['Defeat the captain.', '队长', '打倒队长'],
    ['Kill the warden.', '典獄長', '擊殺典獄長'],
    ['Return to camp.', '营地', '回营地'],
  ])('短指令漏掉主要动作才提醒，缓存也重新核对 %s', (source, missing, good) => {
    const block = prepare(source)
    const issues = expect.arrayContaining([
      expect.objectContaining({ detail: expect.stringContaining('动作') }),
    ])
    expect(acceptTranslation(block, missing, 'stop')).toMatchObject({ accepted: true, issues })
    expect(acceptCachedTranslation(block, missing, [])).toMatchObject({ accepted: true, issues })
    expect(
      check(source, good)
        .map((i) => i.detail)
        .join(''),
    ).not.toContain('动作')
  })

  it.each([
    ['The reward is a seal.', '奖励为封印'],
    ['Kill count', '击杀数'],
    ['Return to Town Portal', '回城传送门'],
    ['Speak with the guard.', '找守卫聊聊。'],
    ['Talk to the vendor.', '向商人詢問。'],
    ['Pick up the reward.', '拿走奖励。'],
    ['Defeat the boss.', '战胜首领。'],
  ])('标题、普通句和自然表达不触发动作提示 %s', (source, output) => {
    expect(
      check(source, output)
        .map((i) => i.detail)
        .join(''),
    ).not.toContain('动作')
  })

  describe('density（密度）与稀有度混淆护栏', () => {
    it.each([
      [
        'Path the destination rare-density farm after exalt.',
        '用崇高石之后再点出目的地稀有度刷取。',
      ],
      [
        'Gear for the destination rare-density fight before burning currency.',
        '在消耗通货之前，先为目的地稀有度战斗配好装备。',
      ],
      ['Roll maps for higher pack density.', '洗地图以获得更高的怪群稀有度。'],
      ['Focus on monster density rather than boss rush.', '专注于怪物稀有度而非速刷首领。'],
    ])('原文含密度短语但译文丢失密度语义时提示待核对：%s', (source, output) => {
      expect(check(source, output)).toEqual([
        { kind: 'term-missing', detail: expect.stringMatching(/density.*密度.*稀有度/) },
      ])
    })

    it.each([
      [
        'Path the destination rare-density farm after exalt.',
        '用崇高石之后再点出目的地稀有怪密度刷图。',
      ],
      [
        'Gear for the destination rare-density fight before burning currency.',
        '在消耗通货之前，先为目的地稀有怪密度战斗配好装备。',
      ],
      ['Low pack density layouts feel slow.', '怪群稀疏的地形刷起来很慢。'],
      ['High monster density packs drop more loot.', '怪物密集的怪群掉落更多战利品。'],
      ['Stack high Monster Rarity on maps.', '在地图上堆高怪物稀有度。'],
      ['Keep regex "rare-density" unchanged.', '保持正则 "rare-density" 原样不变。'],
    ])('正确译出密度或仅在逐字片段出现时不误报：%s', (source, output) => {
      expect(check(source, output)).toEqual([])
    })

    it('重读旧缓存时会按新规则标出丢失的密度语义，并保留原译文', () => {
      const block = prepare('Gear for the destination rare-density fight before spending orbs.')
      const cached = acceptCachedTranslation(
        block,
        '在消耗通货前先为目的地稀有度战斗配好装备。',
        [],
      )
      expect(cached).toEqual({
        accepted: true,
        text: '在消耗通货前先为目的地稀有度战斗配好装备。',
        issues: [{ kind: 'term-missing', detail: expect.stringMatching(/density.*密度/) }],
      })
    })
  })

  describe('句首祈使动词 Stage 误译为“阶段”护栏', () => {
    it.each([
      [
        'Stage Overseer tablets',
        '阶段 Overseer tablets',
        { entities: [[6, 22]] as [number, number][] },
      ],
      [
        'Stage 5-mod rare T15s before activating omens.',
        '阶段 5 词缀稀有 T15，然后激活预兆。',
        undefined,
      ],
      ['Stage backup flasks for the boss.', '阶段备用药剂来应对首领。', undefined],
    ])('祈使动作 Stage 被译成句首名词“阶段”时提示待核对：%s', (source, output, extra) => {
      expect(check(source, output, extra)).toEqual([
        { kind: 'term-missing', detail: expect.stringMatching(/Stage.*阶段/) },
      ])
    })

    it.each([
      [
        'Stage Overseer tablets',
        '先备好 Overseer tablets',
        { entities: [[6, 22]] as [number, number][] },
      ],
      [
        'Stage 5-mod rare T15s before activating omens.',
        '先准备好 5 词缀稀有 T15，再激活预兆。',
        undefined,
      ],
      ['Stage 5: equip the spare helmet.', '第 5 阶段：装备备用头盔。', undefined],
      ['Stage 5: equip the spare helmet.', '阶段 5：装备备用头盔。', undefined],
      ['Stage 1 - Leveling setup', '阶段 1 - 开荒配置', undefined],
      ['Stage one notes.', '阶段一说明。', undefined],
      ['Stage Overview', '阶段概览', undefined],
      ['Stage Progression for endgame', '终局阶段进度', undefined],
    ])('编号阶段标题、普通名词短语或正确动作译文不误报：%s', (source, output, extra) => {
      expect(check(source, output, extra)).toEqual([])
    })

    it('acceptTranslation 在恢复实体占位符后仍能捕获句首 Stage 误译', () => {
      const block = prepare('Stage Overseer tablets', { entities: [[6, 22]] })
      expect(acceptTranslation(block, '阶段 ⟦0⟧', 'stop')).toEqual({
        accepted: true,
        text: '阶段 Overseer tablets',
        issues: [{ kind: 'term-missing', detail: expect.stringMatching(/Stage.*阶段/) }],
      })
    })
  })
})
