import { readFileSync } from 'node:fs'
import { resolve as resolvePath } from 'node:path'
import { type ChatMessage, cacheKey, type StatResolver } from '@poe2-tools/guide-core'
import { expect, it, vi } from 'vitest'
import { pool } from '../src/background/pool'
import { readerBusy, runQuick } from '../src/background/quick'
import { EngineError } from '../src/guide/engines/openai'
import { DEFAULT_PREFS } from '../src/guide/prefs'
import { createMemoryStore } from '../src/guide/store/memory'

function manualNames(locale: string) {
  const path = resolvePath(import.meta.dirname, `../../../data/l10n/guide/terms.${locale}.json`)
  return JSON.parse(readFileSync(path, 'utf8'))
    .entries.filter(
      (t: { en: string; id: string }) =>
        t.id.startsWith('kw:mode-') ||
        /-charge$/.test(t.id) ||
        ['Tablet', 'Totem', 'Divine Orb'].includes(t.en),
    )
    .map((t: object) => ({ ...t, tier: 'manual' }))
}
function fixture(
  limit = 5000,
  missing = false,
  resolve?: StatResolver,
  usage?: { initial: number; save(n: number): void },
  locale: 'zh-CN' | 'zh-TW' = 'zh-CN',
  store = createMemoryStore({ capacityBytes: 1e6, now: () => 1 }),
  site: 'domistae' | 'mobalytics' = 'mobalytics',
) {
  let send: (v: unknown) => void = () => {}
  let close = () => {}
  const messages = vi.fn()
  const run = vi.fn(async (input: readonly ChatMessage[], emit: (s: string) => void) => {
    if (!missing)
      for (const m of (input[1]?.content ?? '').matchAll(/<s id="([^"]+)">/g))
        emit(`<t id="${m[1]}">先查看这一节的说明。</t>`)
    return { finishReason: 'stop', usage: null }
  })
  const loadEngine = vi.fn()
  const service = { provider: 'fake', model: 'fake', params: '', host: 'a.example' }
  runQuick(
    {
      name: 'native',
      postMessage: messages,
      disconnect: () => close(),
      onMessage: {
        addListener: (fn) => {
          send = fn
        },
      },
      onDisconnect: {
        addListener: (fn) => {
          close = fn
        },
      },
    },
    async () => ({
      dictionary: async () => ({
        schemaVersion: 1,
        locale,
        readerNames: [
          ['item:Overseer Tablet', locale === 'zh-CN' ? '霸主石板' : '總督碑牌'],
          ['quest:Medallion', '浮雕纹饰'],
          ['quest:The Azak Bog', locale === 'zh-CN' ? '阿扎卡泥沼' : '阿札克泥沼'],
          ['passive:Vaal Artefacts', '瓦尔神器'],
          ['tooltip:Sacrifice', '献祭'],
          ['tooltip:Phased Form', '迷踪形态'],
          ['tooltip:Conflicted', '机制'],
          ["quest:Tawhoa's Test", '塔霍亚的试炼'],
          ['passive:Conflicted', '同名升华'],
        ],
        details: [
          [
            'Uncut Skill Gem (Level 5)',
            locale === 'zh-CN' ? '未切割的技能宝石（等级 5）' : '未切割的技能寶石（等級 5）',
          ],
          ['Channel the skill.', '持续吟唱该技能。'],
          ['Support, Lineage, Physical', '辅助、血统、物理'],
          ['Brutality I\nHit hard.', '重击。'],
          ['Pure Brutality\nHit hard.', '猛烈攻击。'],
          ["Hero's Breath I\nUse the target's Power.", '使用目标的强度。'],
          ["Two's\nTest's result.", '甲'],
          ['Two’s\nTest’s result.', '乙'],
          ["Tzamoto's Soul Core of Ferocity", '提扎墨脱的狂暴灵核'],
        ],
        entries: [
          ...manualNames(locale),
          {
            id: 'cyclone',
            kind: 'gem',
            en: 'Cyclone',
            zh: locale === 'zh-CN' ? '旋风斩' : '旋風斬',
            tier: 'gray',
          },
          { id: 'slash', kind: 'gem', en: 'Charged Slash', zh: '充能挥砍', tier: 'gray' },
          { id: 'rp', kind: 'gem', en: 'Remnant Potency', zh: '痕跡強度', tier: 'gray' },
          ...(locale === 'zh-CN'
            ? [
                {
                  id: 'rp3',
                  kind: 'gem' as const,
                  en: 'Remnant Potency III',
                  zh: '残片效能 III',
                  tier: 'gray' as const,
                },
              ]
            : []),
          { id: 'duelist', kind: 'class', en: 'Duelist', zh: '决斗者', tier: 'manual' },
          {
            id: 'passive:sword18',
            kind: 'passive',
            en: 'Spirit of Daresso',
            zh: '德瑞索之魂',
            tier: 'gray',
          },
          { id: 'm', en: 'Momentum', zh: '动量', kind: 'gem', tier: 'manual' },
          { id: 'p', en: 'Momentum', zh: '动力势能', kind: 'passive', tier: 'manual' },
          { id: 'l1', en: 'Living Lightning I', zh: '活体闪电 I', kind: 'gem', tier: 'manual' },
          { id: 'l2', en: 'Living Lightning II', zh: '活体闪电 II', kind: 'gem', tier: 'manual' },
          { id: 'gs', en: 'Greatsword', zh: '双手巨剑', kind: 'base', tier: 'manual' },
          { id: 'gp', en: 'Greatsword', zh: '巨剑', kind: 'passive', tier: 'manual' },
          { id: 'sac', en: 'Sacrifice', zh: '替代牺牲', kind: 'gem', tier: 'gray' },
          { id: 'phase', en: 'Phased Form', zh: '变化多端', kind: 'passive', tier: 'gray' },
          { id: 'p1', en: 'Conflicted', zh: '甲', kind: 'passive', tier: 'gray' },
          { id: 'p2', en: 'Conflicted', zh: '乙', kind: 'passive', tier: 'gray' },
          { id: 'g1', en: 'Conflicted', zh: '丙', kind: 'gem', tier: 'gray' },
          { id: 'g2', en: 'Conflicted', zh: '丁', kind: 'gem', tier: 'gray' },
          { id: 'hb', en: "Hero's Breath I", zh: '英雄吐息I', kind: 'gem', tier: 'gray' },
          { id: 'gb', en: "Giant's Blood", zh: '巨人之血', kind: 'passive', tier: 'gray' },
          { id: 'fl', en: "Falconer's Jacket", zh: '猎鹰夹克', kind: 'base', tier: 'gray' },
          { id: 'wb', en: 'Warbringer', zh: '战争使者', kind: 'ascendancy', tier: 'manual' },
          { id: 'p3', en: 'Momentum', zh: '升华', kind: 'ascendancy', tier: 'manual' },
          { id: 's1', en: "One's Two's", zh: '甲', kind: 'gem', tier: 'gray' },
          { id: 's2', en: 'One’s Two’s', zh: '乙', kind: 'gem', tier: 'gray' },
          { id: 'u', en: 'Briarpatch', zh: '荆皮护靴', kind: 'unique', tier: 'gray' },
          { id: 'g', en: 'Briarpatch', zh: '荆刺之缚', kind: 'gem', tier: 'gray' },
        ],
        abbreviations: [],
        hash: 'test',
      }),
      stats: {
        hash: 'a',
        ruleVersion: 's1',
        resolve: resolve ?? (() => ({ status: 'unmatched', text: null, candidates: [] })),
      },
      prefs: async () => ({ ...DEFAULT_PREFS, charLimit: limit }),
      store,
      engine: async () => {
        loadEngine()
        return {
          runner: { run },
          ...service,
          costText: () => '',
        }
      },
      random: () => 'R',
    }),
    site,
    locale,
    usage,
  )
  const sync = (ids: string[]) =>
    send({
      type: 'sync',
      ids,
      items: ids.map((id) => ({
        id,
        text:
          id === 'b0'
            ? 'Build Overview'
            : id === 'b1'
              ? 'Read the first paragraph carefully.'
              : 'Read the second paragraph carefully.',
        local: false,
      })),
    })
  const wait = (type: string, id: string) =>
    vi.waitFor(() => expect(messages).toHaveBeenCalledWith(expect.objectContaining({ type, id })))
  return { send, close, messages, run, sync, wait, store, loadEngine, service }
}

it('在途响应返回前禁止改服务，暂停也不放行，交付完成后允许保存', async () => {
  const r = fixture()
  let finish = () => {}
  const wait = new Promise<void>((resolve) => {
    finish = resolve
  })
  try {
    r.run.mockImplementationOnce(async (_, emit) => {
      await wait
      emit('<t id="b1">请仔细阅读第一段。</t>')
      return { finishReason: 'stop', usage: null }
    })
    r.sync(['b1'])
    expect(readerBusy()).toBe(false)
    r.send({ type: 'start' })
    await vi.waitFor(() => expect(r.run).toHaveBeenCalledOnce())
    expect(readerBusy()).toBe(true)
    r.send({ type: 'pause' })
    expect(readerBusy()).toBe(true)
    finish()
    await r.wait('text', 'b1')
    await vi.waitFor(() => expect(readerBusy()).toBe(false))
  } finally {
    finish()
    r.close()
  }
})

it('台服标题与链接只查完整名称，缺阶无请求，多词地名在正文和链接共用', async () => {
  const { send, close, messages, run, wait } = fixture(5000, false, undefined, undefined, 'zh-TW')
  try {
    const items = [
      { id: 'title', local: true, scope: 'gem-title', text: 'Remnant Potency III' },
      { id: 'link', local: true, gem: true, text: 'Remnant Potency III' },
      { id: 'bare', local: false, text: 'Remnant Potency III' },
      { id: 'place', local: true, text: 'The Azak Bog' },
    ]
    send({ type: 'sync', ids: items.map((t) => t.id), items })
    send({ type: 'start' })
    for (const id of ['title', 'link', 'bare']) await wait('skip', id)
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'place', text: '阿札克泥沼', origin: 'dictionary' }),
    )
    expect(run).not.toHaveBeenCalled()
  } finally {
    close()
  }
})

it.each(['zh-CN', 'zh-TW'] as const)(
  '%s 完整的石板和带等级奖励优先于通用词，链接与独立奖励在本地处理',
  async (locale) => {
    const { send, close, messages, run, wait } = fixture(5000, false, undefined, undefined, locale)
    const tablet = locale === 'zh-CN' ? '霸主石板' : '總督碑牌'
    const reward = locale === 'zh-CN' ? '未切割的技能宝石（等级 5）' : '未切割的技能寶石（等級 5）'
    const items = [
      { id: 'link', local: true, text: 'Overseer tablets' },
      { id: 'reward', local: true, text: 'Uncut Skill Gem Lv5' },
      { id: 'only', local: false, text: 'Uncut Skill Gem Level 5' },
      { id: 'line', local: false, text: 'Collect Uncut Skill Gem Lv. 5 and Overseer tablets.' },
      { id: 'ambiguous', local: true, text: 'Uncut Skill Gem Lv5-10' },
      { id: 'unknown', local: true, text: 'Uncut Skill Gem Lv99' },
    ]
    try {
      run.mockImplementation(async (_, emit) => {
        emit('<t id="line">领取⟦0⟧及⟦1⟧。</t>')
        return { finishReason: 'stop', usage: null }
      })
      send({ type: 'sync', ids: items.map((i) => i.id), items })
      send({ type: 'start' })
      await wait('text', 'line')
      for (const [id, text] of [
        ['link', tablet],
        ['reward', reward],
        ['only', reward],
      ])
        expect(messages).toHaveBeenCalledWith(
          expect.objectContaining({ id, text, origin: 'dictionary' }),
        )
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'ambiguous', type: 'skip' }),
      )
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'unknown', type: 'skip' }),
      )
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'line', text: `领取${reward}及${tablet}。` }),
      )
      expect(run).toHaveBeenCalledOnce()
      const prompt = run.mock.calls[0]?.[0][1]?.content ?? ''
      expect(prompt.match(/<s id=/g)).toHaveLength(1)
      expect(prompt).toContain('Collect ⟦0⟧ and ⟦1⟧.')
    } finally {
      close()
    }
  },
)

it.each([
  ['zh-CN', '专家模式', '标准联盟', '霸主石板'],
  ['zh-TW', '專家模式', '標準聯盟', '總督碑牌'],
] as const)(
  '%s 只把指代明确的名称交给本段，保留代码和普通形容词',
  async (locale, hardcore, standard, tablet) => {
    const { send, close, messages, run, wait } = fixture(5000, false, undefined, undefined, locale)
    try {
      const items = [
        {
          id: 'a',
          text: 'Move from Hardcore to Standard League. Keep playing in Standard.',
          local: false,
        },
        { id: 'b', text: 'Use a standard route. Standard gear is fine.', local: false },
        {
          id: 'c',
          text: 'Stage Overseers.',
          local: false,
          topic: { subject: '', references: [['Overseers', 'Overseer Tablet']] },
        },
        {
          id: 'd',
          text: 'Try `Overseers`.',
          local: false,
          topic: { subject: '', references: [['Overseers', 'Overseer Tablet']] },
        },
      ]
      run.mockImplementation(async (input, emit) => {
        const outputs: Record<string, string> = {
          a: '从 Hardcore 转入 Standard League，在 Standard 继续。',
          b: '普通装备即可。',
          c: '备好 Overseers。',
          d: '查看⟦0⟧。',
        }
        for (const [, id] of (input[1]?.content ?? '').matchAll(/<s id="([^"]+)">/g))
          if (id) emit(`<t id="${id}">${outputs[id]}</t>`)
        return { finishReason: 'stop', usage: null }
      })
      send({ type: 'sync', ids: items.map((i) => i.id), items })
      send({ type: 'start' })
      await wait('text', 'd')
      const prompts = run.mock.calls.map(([ms]) => ms[1]?.content).join('\n')
      for (const [en, zh] of [
        ['Hardcore', hardcore],
        ['Standard League', standard],
        ['Standard', standard],
        ['Overseers', tablet],
      ]) {
        expect(prompts.split(`- ${en} → ${zh}`)).toHaveLength(2)
      }
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'a',
          text: `从${hardcore}转入${standard}，在${standard}继续。`,
        }),
      )
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'c', text: `备好${tablet}。` }),
      )
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'd', text: '查看`Overseers`。' }),
      )
    } finally {
      close()
    }
  },
)

it('同段中的普通形容词与联盟简称混用时只确认完整名称', async () => {
  const { send, close, messages, run, wait } = fixture()
  try {
    const text = 'In Standard League, use Standard gear when playing in Standard.'
    run.mockImplementationOnce(async (_, emit) => {
      emit('<t id="a">在 Standard League 中使用 Standard 装备，在 Standard 继续游戏。</t>')
      return { finishReason: 'stop', usage: null }
    })
    send({ type: 'sync', ids: ['a'], items: [{ id: 'a', text, local: false }] })
    send({ type: 'start' })
    await wait('text', 'a')
    const prompt = run.mock.calls[0]?.[0][1]?.content ?? ''
    expect(prompt).toContain('Standard League → 标准联盟')
    expect(prompt).not.toContain('Standard →')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'a',
        text: '在标准联盟中使用 Standard 装备，在 Standard 继续游戏。',
      }),
    )
  } finally {
    close()
  }
})

it.each([
  ['zh-CN', '护甲适用于元素伤害'],
  ['zh-TW', '護甲套用至元素傷害'],
] as const)(
  '%s 装备属性省略 Damage 时保护完整含义，不拆词或覆盖后续限定',
  async (locale, armor) => {
    const { send, close, messages, run, wait } = fixture(5000, false, undefined, undefined, locale)
    try {
      const items = [
        {
          id: 'a',
          text: 'Look for Life or Armor Applies to Elemental on the chest.',
          local: false,
        },
        { id: 'b', text: 'Get Armour applies to Elemental.', local: false },
        { id: 'c', text: 'Armor applies to elemental ailments.', local: false },
        { id: 'd', text: 'Search for `Armor Applies to Elemental`.', local: false },
        { id: 'e', text: 'Armour applies to Elemental Damage and Deflection.', local: false },
      ]
      run.mockImplementation(async (input, emit) => {
        for (const [, id] of (input[1]?.content ?? '').matchAll(/<s id="([^"]+)">/g))
          emit(
            '<t id="' +
              id +
              '">' +
              (id === 'a' || id === 'b' || id === 'd' ? '优先考虑⟦0⟧。' : '请看说明。') +
              '</t>',
          )
        return { finishReason: 'stop', usage: null }
      })
      send({ type: 'sync', ids: items.map((i) => i.id), items })
      send({ type: 'start' })
      await wait('text', 'e')
      const inputs = run.mock.calls.map(([ms]) => ms[1]?.content).join('\n')
      expect(inputs).toContain('Look for Life or ⟦0⟧ on the chest.')
      expect(inputs).toContain('Get ⟦0⟧.')
      expect(inputs.match(/<quoted-stat /g)).toHaveLength(2)
      expect(inputs).toContain(
        `<quoted-stat for="a" token="⟦0⟧">{"en":"Armor Applies to Elemental","zh":"${armor}"}</quoted-stat>`,
      )
      expect(inputs).toContain('Armor applies to elemental ailments.')
      expect(inputs).toContain('Armour applies to Elemental Damage and Deflection.')
      for (const id of ['a', 'b'])
        expect(messages).toHaveBeenCalledWith(
          expect.objectContaining({ id, text: `优先考虑${armor}。` }),
        )
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'd', text: '优先考虑`Armor Applies to Elemental`。' }),
      )
    } finally {
      close()
    }
  },
)

it.each([
  ['zh-CN', '个', '护甲适用于元素伤害', '暴击球'],
  ['zh-TW', '顆', '護甲套用至元素傷害', '暴擊球'],
] as const)(
  '%s 属性和计数按本服还原，原样保留代码和非计数内容',
  async (locale, unit, armor, power) => {
    const { send, close, messages, run, wait } = fixture(5000, false, undefined, undefined, locale)
    try {
      const rows = [
        [
          'Look for AR/EV or Armor Applies to Elemental on the chest.',
          '看 ⟦0⟧ 或 ⟦1⟧ 的效果。',
          `看 AR/EV 或${armor}的效果。`,
        ],
        ['Get 3 Frenzy Charges.', '获得 ⟦0⟧ 狂怒球。', `获得 3 ${unit}狂怒球。`],
        [
          'Spend 2 Frenzy Charges, then regain 2 Frenzy Charges.',
          '消耗⟦0⟧狂怒球，再获得⟦1⟧狂怒球。',
          `消耗2${unit}狂怒球，再获得2${unit}狂怒球。`,
        ],
        ['Keep 2 Power Charges.', `保留⟦0⟧${power}。`, `保留2${unit}${power}。`],
        ['Get 3% more Frenzy Charges.', '多出 ⟦0⟧ 狂怒球。', '多出 3% 狂怒球。'],
        ['Get 2–3 Frenzy Charges.', '获得 ⟦0⟧ 狂怒球。', '获得 2–3 狂怒球。'],
        ['Get 3+ Frenzy Charges.', '获得 ⟦0⟧ 狂怒球。', '获得 3+ 狂怒球。'],
        ['Count 3 attacks before gaining Frenzy Charges.', '计数 ⟦0⟧ 狂怒球。', '计数 3 狂怒球。'],
        ['Gain 3 Frenzy Charges.', `已有 ⟦0⟧ ${unit}狂怒球。`, `已有 3 ${unit}狂怒球。`],
        [
          'Check `3 Frenzy Charges` and `这 护甲适用于元素伤害 的`.',
          '检查 ⟦0⟧ 和 ⟦1⟧。',
          '检查 `3 Frenzy Charges` 和 `这 护甲适用于元素伤害 的`。',
        ],
      ] as const
      run.mockImplementation(async (input, emit) => {
        for (const [, id] of (input[1]?.content ?? '').matchAll(/<s id="b(\d+)">/g))
          emit(`<t id="b${id}">${rows[Number(id)]?.[1]}</t>`)
        return { finishReason: 'stop', usage: null }
      })
      for (const prefix of ['b', 'c']) {
        const items = rows.map(([text], i) => ({ id: `${prefix}${i}`, text, local: false }))
        send({ type: 'sync', ids: items.map((item) => item.id), items })
        if (prefix === 'b') send({ type: 'start' })
        for (const [i, item] of items.entries()) {
          await wait('text', item.id)
          expect(messages).toHaveBeenCalledWith(
            expect.objectContaining({
              id: item.id,
              text: rows[i]?.[2],
              origin: prefix === 'b' ? 'engine' : 'cache',
            }),
          )
        }
      }
      const content = run.mock.calls.map(([input]) => input[1]?.content).join('\n')
      expect(content).toContain('<quoted-stat for="b0" token="⟦1⟧">')
      expect(content).not.toContain('3 Frenzy Charges`')
    } finally {
      close()
    }
  },
)

it('同文链接、检索式与正文并存时只整理正文的空格和量词', async () => {
  const { send, wait, messages, run, close } = fixture()
  try {
    const link = '〚3狂怒球 或 护甲适用于元素伤害 的装备〛'
    const text = `Get 3 Frenzy Charges or Armor Applies to Elemental. See ${link} and \`3狂怒球\`.`
    run.mockImplementation(async (_, emit) => {
      emit('<t id="a">获得⟦0⟧狂怒球或 ⟦1⟧ 的效果，参阅⟦2⟧和⟦3⟧。</t>')
      return { finishReason: 'stop', usage: null }
    })
    send({ type: 'sync', ids: ['a'], items: [{ id: 'a', text, local: false, inline: 'fixed' }] })
    send({ type: 'start' })
    await wait('text', 'a')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'a',
        text: `获得3个狂怒球或护甲适用于元素伤害的效果，参阅${link}和\`3狂怒球\`。`,
      }),
    )
  } finally {
    close()
  }
})

it('旧任务缓存先通过原有格式检查，再把动作移到徽标前并恢复 NPC 原名', async () => {
  const { send, wait, store, messages, run, close } = fixture(
    5000,
    false,
    undefined,
    undefined,
    'zh-CN',
    undefined,
    'domistae',
  )
  try {
    const text = 'Talk to 〚+0〛Rian〚-0〛 〚+1〛Uncut Skill Gem Lv5〚-1〛'
    const tokens = ['〚+0〛', '〚-0〛', '〚+1〛', 'Uncut Skill Gem Lv5', '〚-1〛']
    const restored = [...tokens]
    restored[3] = '未切割的技能宝石（等级 5）'
    const hash =
      'domistae:' +
      (await cacheKey({
        text,
        protectedText: 'Talk to ⟦0⟧Rian⟦1⟧ ⟦2⟧⟦3⟧⟦4⟧',
        tokens,
        game: 'poe2',
        locale: 'zh-CN',
        dictHash: JSON.stringify(['inline-fixed', [], [], restored]),
        terms: [],
        provider: 'native',
        model: '',
        params: '',
        promptVersion: 'guide-v13',
      }))
    const previous = '与〚+0〛里安〚-0〛〚+1〛未切割的技能宝石（等级 5）〚-1〛交谈'
    await store.putCached({ hash, text: previous, issues: [] })
    const item = { id: 'a', local: false, text, inline: 'fixed', taskTags: ['npc', 'reward'] }
    send({ type: 'sync', ids: ['a'], items: [item] })
    await wait('text', 'a')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'a',
        origin: 'cache',
        text: '与〚+0〛Rian〚-0〛交谈 〚+1〛未切割的技能宝石（等级 5）〚-1〛',
      }),
    )
    expect((await store.getCached(hash))?.text).toBe(previous)
    expect(run).not.toHaveBeenCalled()
    run.mockImplementationOnce(async (_, emit) => {
      emit('<t id="b">和⟦0⟧对话</t>')
      return { finishReason: 'stop', usage: null }
    })
    send({ type: 'sync', ids: ['b'], items: [{ ...item, id: 'b', retranslate: true }] })
    send({ type: 'start' })
    await wait('text', 'b')
    expect(run).toHaveBeenCalledOnce()
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'b',
        origin: 'engine',
        text: '和〚+0〛Rian〚-0〛对话 〚+1〛未切割的技能宝石（等级 5）〚-1〛',
      }),
    )
  } finally {
    close()
  }
})
it('同一条任务重复出现时，缓存只复用动作，两个不同的奖励分别保留', async () => {
  const { send, wait, messages, run, close } = fixture(
    5000,
    false,
    undefined,
    undefined,
    'zh-TW',
    undefined,
    'domistae',
  )
  try {
    run.mockImplementation(async (_, emit) => {
      emit('<t id="a">與⟦0⟧交談</t>')
      return { finishReason: 'stop', usage: null }
    })
    const item = (id: string, reward: string) => ({
      id,
      text: `Talk to 〚+0〛Rian〚-0〛 〚+1〛${reward}〚-1〛`,
      inline: 'fixed',
      taskTags: ['npc', 'reward'],
      local: false,
    })
    send({ type: 'sync', ids: ['a'], items: [item('a', 'Uncut Skill Gem Lv5')] })
    send({ type: 'start' })
    await wait('text', 'a')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'a',
        text: '與〚+0〛Rian〚-0〛交談 〚+1〛未切割的技能寶石（等級 5）〚-1〛',
      }),
    )
    send({ type: 'sync', ids: ['b'], items: [item('b', 'Another Badge')] })
    await wait('text', 'b')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'b',
        text: '與〚+0〛Rian〚-0〛交談 〚+1〛Another Badge〚-1〛',
      }),
    )
    const next = item('c', 'Skill Gem')
    next.text = next.text.replace('Rian', 'Mila')
    send({ type: 'sync', ids: ['c'], items: [next] })
    await wait('text', 'c')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'c',
        origin: 'cache',
        text: '與〚+0〛Mila〚-0〛交談 〚+1〛技能寶石〚-1〛',
      }),
    )
    expect(run).toHaveBeenCalledOnce()
  } finally {
    close()
  }
})

it.each([0, 4999])('同批不同奖励的两步只发送和计算一次动作（已用 %i）', async (initial) => {
  const save = vi.fn()
  const { send, wait, messages, run, close } = fixture(
    5000,
    false,
    undefined,
    { initial, save },
    'zh-CN',
    undefined,
    'domistae',
  )
  try {
    const items = ['First', 'Second'].map((reward, i) => ({
      id: `b${i}`,
      text: `Talk to 〚+0〛Rian〚-0〛 〚+1〛${reward}〚-1〛`,
      inline: 'fixed',
      taskTags: ['npc', 'reward'],
      local: false,
    }))
    run.mockImplementation(async (input, emit) => {
      for (const [, id] of (input[1]?.content ?? '').matchAll(/<s id="(.+?)">/g))
        emit(`<t id="${id}">与⟦0⟧交谈</t>`)
      return { finishReason: 'stop', usage: null }
    })
    send({ type: 'sync', ids: ['b0', 'b1'], items })
    send({ type: 'start' })
    // 纯动作只送一个人名占位，不再按未外发的姓名、样式标记或空语境计算。
    const chars = 'Talk to ⟦0⟧'.length
    if (initial) {
      await vi.waitFor(() =>
        expect(messages).toHaveBeenCalledWith(
          expect.objectContaining({ type: 'ask', count: 1, chars }),
        ),
      )
      expect(run).not.toHaveBeenCalled()
      send({
        type: 'approve',
        ticket: messages.mock.calls.find(([m]) => m.type === 'ask')?.[0].ticket,
      })
    }
    await wait('text', 'b0')
    await wait('text', 'b1')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'request', ids: ['b0'], chars }),
    )
    expect(save).toHaveBeenCalledExactlyOnceWith(initial + chars)
    expect(
      run.mock.calls
        .map(([ms]) => ms[1]?.content)
        .join('')
        .match(/<s id=/g),
    ).toHaveLength(1)
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'b1', text: '与〚+0〛Rian〚-0〛交谈 〚+1〛Second〚-1〛' }),
    )
  } finally {
    close()
  }
})

it('只复用 v12 同指代的缓存，本地修正保留的简称，不给无关小节套上旧译名', async () => {
  const { send, close, messages, wait, store, run } = fixture()
  try {
    const text = 'Stage Overseers.'
    const hash = await cacheKey({
      text,
      protectedText: text,
      tokens: [],
      game: 'poe2',
      locale: 'zh-CN',
      dictHash: JSON.stringify([null, [], [], null, 'Overseers 指 Overseer Tablet（霸主石板）']),
      terms: [],
      provider: 'native',
      model: '',
      params: '',
      promptVersion: 'guide-v12',
    })
    await store.putCached({ hash: `mobalytics:${hash}`, text: '备好 Overseers。', issues: [] })
    send({
      type: 'sync',
      ids: ['a', 'b'],
      items: [
        {
          id: 'a',
          text,
          local: false,
          topic: { subject: '', references: [['Overseers', 'Overseer Tablet']] },
        },
        { id: 'b', text, local: false },
      ],
    })
    send({ type: 'start' })
    await wait('text', 'b')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a', origin: 'cache', text: '备好霸主石板。' }),
    )
    expect(run).toHaveBeenCalledOnce()
    expect(run.mock.calls[0]?.[0][1]?.content).not.toMatch(/Overseers →|<s id="a">/)
  } finally {
    close()
  }
})

it('把换装误译为镶嵌时只标待核对，再次阅读命中缓存', async () => {
  const { send, close, messages, run, wait } = fixture()
  try {
    run.mockImplementation(async (_, emit) => {
      emit('<t id="a">在能够镶嵌独特装备前，先使用稀有胸甲。</t>')
      return { finishReason: 'stop', usage: null }
    })
    for (const id of ['a', 'b']) {
      const text = 'Run a Rare Body Armor until you can slot in one of the Unique Ones.'
      send({ type: 'sync', ids: [id], items: [{ id, text, local: false, topic: '更换装备' }] })
      if (id === 'a') send({ type: 'start' })
      await wait('text', id)
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({
          id,
          origin: id === 'a' ? 'engine' : 'cache',
          review: expect.stringContaining('操作'),
        }),
      )
    }
    expect(run).toHaveBeenCalledOnce()
  } finally {
    close()
  }
})

it.each(['zh-CN', 'zh-TW'] as const)(
  '%s 只让模型翻译叙述，按原阶恢复名称，缓存复用同一结果',
  async (locale) => {
    const { send, close, messages, run, wait } = fixture(5000, false, undefined, undefined, locale)
    const cn = locale === 'zh-CN'
    const tier = cn ? '残片效能 III' : 'Remnant Potency III'
    const area = cn ? '阿扎卡泥沼' : '阿札克泥沼'
    const cyclone = cn ? '旋风斩' : '旋風斬'
    const text =
      'Use Veyrith Nox with Cyclone. Visit The Azak Bog before using Remnant Potency III.'
    try {
      run.mockImplementation(async (input, emit) => {
        const request = input[1]?.content ?? ''
        for (const m of request.matchAll(/<s id="([^"]+)">(.+?)<\/s>/g))
          emit(`<t id="${m[1]}">用⟦0⟧搭配⟦1⟧。前往⟦2⟧再用⟦3⟧。</t>`)
        return { finishReason: 'stop', usage: null }
      })
      for (const id of ['a', 'b']) {
        send({ type: 'sync', ids: [id], items: [{ id, text, local: false }] })
        if (id === 'a') send({ type: 'start' })
        await wait('text', id)
        const row = messages.mock.calls.find(([m]) => m.id === id)?.[0]
        expect(row).toMatchObject({
          origin: id === 'a' ? 'engine' : 'cache',
          text: `用Veyrith Nox搭配${cyclone}。前往${area}再用${tier}。`,
        })
        expect(row.review).toBeUndefined()
        expect(row.terms).toContainEqual([area, 'The Azak Bog'])
      }
      expect(run).toHaveBeenCalledOnce()
      expect(run.mock.calls[0]?.[0][1]?.content).toContain(
        'Use ⟦0⟧ with ⟦1⟧. Visit ⟦2⟧ before using ⟦3⟧.',
      )
    } finally {
      close()
    }
  },
)

it.each(['zh-CN', 'zh-TW'] as const)(
  '%s 复数石板与通货使用本服术语，错译在交付和缓存命中时都能核对，不自动重发',
  async (locale) => {
    const { send, close, run, messages, wait } = fixture(5000, false, undefined, undefined, locale)
    const zh = locale === 'zh-CN' ? '石板' : '碑牌'
    const orb = locale === 'zh-CN' ? '神圣石' : '神聖石'
    const text = 'Use tablets and Divine Orbs for this craft.'
    try {
      run.mockImplementationOnce(async (_, emit) => {
        emit('<t id="a">使用图腾和崇高石制作。</t>')
        return { finishReason: 'stop', usage: null }
      })
      for (const id of ['a', 'b']) {
        send({ type: 'sync', ids: [id], items: [{ id, local: false, text }] })
        if (id === 'a') send({ type: 'start' })
        await wait('text', id)
        const m = messages.mock.calls.find(([m]) => m.id === id)?.[0]
        expect(m.origin).toBe(id === 'a' ? 'engine' : 'cache')
        expect(m.review).toContain(zh)
        expect(m.review).toContain(orb)
      }
      expect(run.mock.calls[0]?.[0][1]?.content).toContain(`tablets → ${zh}`)
      expect(run).toHaveBeenCalledOnce()
    } finally {
      close()
    }
  },
)

it.each(['ok', 'broken', 'refused', 'timeout'] as const)(
  '单并发时两个已排队标签只发一份请求，%s 不重置补发上限',
  async (mode) => {
    const a = fixture()
    const b = fixture(5000, false, undefined, undefined, 'zh-CN', a.store)
    pool.setMaximum(1)
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const submit = vi.spyOn(pool, 'submit')
    try {
      // 两个标签在其他请求占满名额时先后排队，此时共享表中还没有该段。
      const prior = pool.submit(
        () => -1,
        () => held,
      )
      if (mode === 'broken') {
        for (const page of [a, b])
          page.run.mockImplementation(async (_, emit) => {
            emit('<t id="b1">格式<损坏。</t>')
            return { finishReason: 'stop', usage: null }
          })
      } else if (mode !== 'ok') {
        for (const page of [a, b]) page.run.mockRejectedValue(new EngineError(mode, '请手动重试'))
      }
      for (const page of [a, b]) {
        page.sync(['b1'])
        page.send({ type: 'start' })
      }
      await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(3))
      release()
      await prior
      for (const page of [a, b]) await page.wait(mode === 'ok' ? 'text' : 'failed', 'b1')
      expect(a.run.mock.calls.length + b.run.mock.calls.length).toBe(mode === 'broken' ? 2 : 1)
      expect(
        [a, b].flatMap((p) => p.messages.mock.calls).filter(([m]) => m.type === 'request'),
      ).toHaveLength(mode === 'broken' ? 2 : 1)
    } finally {
      release()
      submit.mockRestore()
      a.close()
      b.close()
      pool.setMaximum(6)
    }
  },
)

it('一个标签在另一页付费期间才开始，暂停不影响另一页收尾，继续时复查缓存', async () => {
  const a = fixture()
  const b = fixture(1, false, undefined, undefined, 'zh-CN', a.store)
  let release = () => {}
  pool.setMaximum(1)
  try {
    a.run.mockImplementationOnce(async (_, emit) => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      emit('<t id="b1">已付费的译文。</t>')
      return { finishReason: 'stop', usage: null }
    })
    a.sync(['b1'])
    a.send({ type: 'start' })
    await vi.waitFor(() => expect(a.run).toHaveBeenCalledOnce())
    b.sync(['b1'])
    b.send({ type: 'start' })
    await vi.waitFor(() => expect(b.loadEngine).toHaveBeenCalledOnce())
    b.send({ type: 'pause' })
    release()
    await a.wait('text', 'b1')
    b.send({ type: 'start' })
    await b.wait('text', 'b1')
    expect(b.run).not.toHaveBeenCalled()
    expect(b.messages).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'ask' }))
  } finally {
    release()
    a.close()
    b.close()
    pool.setMaximum(6)
  }
})

it('预览未命中后另一页完成，启动时先读新缓存，主动重译仍发请求', async () => {
  const a = fixture()
  const b = fixture(5000, false, undefined, undefined, 'zh-CN', a.store)
  const read = vi.spyOn(a.store, 'getCached')
  try {
    b.sync(['b1'])
    await vi.waitFor(() => expect(read).toHaveBeenCalled())
    a.sync(['b1'])
    a.send({ type: 'start' })
    await a.wait('text', 'b1')
    b.send({ type: 'start' })
    await b.wait('text', 'b1')
    expect(b.run).not.toHaveBeenCalled()
    expect(b.messages).toHaveBeenCalledWith(expect.objectContaining({ origin: 'cache' }))
    b.send({
      type: 'sync',
      force: true,
      ids: ['new'],
      items: [{ id: 'new', text: 'Read the first paragraph carefully.', local: false }],
    })
    await b.wait('text', 'new')
    expect(b.run).toHaveBeenCalledOnce()
  } finally {
    a.close()
    b.close()
  }
})

it('出队复查批量缓存时停止或切换阶段，不向服务发送已离开的段落', async () => {
  const { send, store, run, sync, wait, close, messages } = fixture()
  let release = () => {}
  const read = vi.fn(async (keys: string[]) => {
    if (read.mock.calls.length === 2)
      await new Promise<void>((resolve) => {
        release = resolve
      })
    return keys.map(() => null)
  })
  store.getCachedBatch = read
  try {
    sync(['b1'])
    send({ type: 'start' })
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2))
    send({ type: 'stop' })
    sync(['b2'])
    send({ type: 'start' })
    release()
    await wait('text', 'b2')
    expect(run).toHaveBeenCalledOnce()
    expect(run.mock.calls[0]?.[0][1]?.content).not.toContain('Read the first')
    expect(messages.mock.calls.filter(([m]) => m.type === 'request')).toHaveLength(1)
  } finally {
    release()
    close()
  }
})

// 升级攻略实测的形态：强调和数字全部保留，末句建议却没有被翻译。
const safety =
  '〚+0〛Keep a safe distance.〚-0〛 Leave at least 3 steps between enemies and gain 1 step per 16 levels. Move back if they get too close.'
it.each([
  [safety, '⟦0⟧保持安全距离。⟦1⟧间隔⟦2⟧步，每⟦4⟧级增加⟦3⟧步。', true],
  [safety, '⟦0⟧保持安全距离。⟦1⟧间隔⟦2⟧步，每⟦4⟧级增加⟦3⟧步。太近就后退。', false],
  [
    safety,
    '⟦0⟧务必与敌人保持安全距离。⟦1⟧两者之间至少留出⟦2⟧步，每提升⟦4⟧级再多留⟦3⟧步，敌人靠近时及时退后。',
    false,
  ],
  ['Move left. Stop. Run back.', '左转，停下，跑回来。', false],
  [
    'Stay in the safe zone if possible. Return to town if you are low on supplies.',
    '安全时留下，缺补给就回城。',
    false,
  ],
  [
    'Prepare the next route before departure. Check the skill gems on the way. Ctrl + Shift.',
    '出发前规划路线，路上检查技能宝石。Ctrl + Shift。',
    false,
  ],
] as const)('疑似漏句只在原页提示，缓存重读结果相同 %#', async (text, output, flag) => {
  const { send, run, wait, close, messages } = fixture()
  try {
    run.mockImplementationOnce(async (_, emit) => {
      emit(`<t id="a">${output}</t>`)
      return { finishReason: 'stop', usage: null }
    })
    for (const id of ['a', 'b']) {
      send({
        type: 'sync',
        ids: [id],
        items: [{ id, text, inline: text.includes('〚'), local: false }],
      })
      if (id === 'a') send({ type: 'start' })
      await wait('text', id)
      const row = messages.mock.calls.find(([m]) => m.id === id)?.[0]
      expect(row.origin).toBe(id === 'a' ? 'engine' : 'cache')
      expect(!!row.review?.includes('可能漏译')).toBe(flag)
    }
    expect(run).toHaveBeenCalledOnce()
  } finally {
    close()
  }
})

it.each([true, false])(
  '共享在途译文后遇到空回复，只有同服务才缩批补发（同服务 %s）',
  async (same) => {
    const a = fixture()
    const b = fixture()
    let release = () => {}
    try {
      if (!same) b.service.model = 'another'
      a.run.mockImplementationOnce(async (_, emit) => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        emit('<t id="b1">先读这里。</t>')
        return { finishReason: 'stop', usage: null }
      })
      a.sync(['b1'])
      a.send({ type: 'start' })
      await vi.waitFor(() => expect(a.run).toHaveBeenCalledOnce())
      b.sync(['b1'])
      b.send({ type: 'start' })
      await vi.waitFor(() => expect(b.loadEngine).toHaveBeenCalledOnce())
      release()
      await b.wait('text', 'b1')
      expect(b.run).not.toHaveBeenCalled()
      b.run.mockRejectedValueOnce(new EngineError('empty', '空回复'))
      b.sync(['b2'])
      await b.wait(same ? 'text' : 'failed', 'b2')
      expect(b.run).toHaveBeenCalledTimes(same ? 2 : 1)
    } finally {
      release()
      a.close()
      b.close()
    }
  },
)

it.each([true, false])(
  '发起页暂停后，跟随页只继承同服务已拒绝的推理参数（同服务 %s）',
  async (same) => {
    const a = fixture()
    const b = fixture()
    let release = () => {}
    try {
      if (!same) b.service.model = 'another'
      a.run.mockImplementationOnce(async () => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        throw new EngineError('unsupported-effort', '不支持低推理')
      })
      a.sync(['b1'])
      a.send({ type: 'start' })
      await vi.waitFor(() => expect(a.run).toHaveBeenCalledOnce())
      b.sync(['b1'])
      b.send({ type: 'start' })
      await vi.waitFor(() => expect(b.loadEngine).toHaveBeenCalledOnce())
      a.send({ type: 'pause' })
      release()
      await b.wait('text', 'b1')
      expect(a.run).toHaveBeenCalledOnce()
      expect(b.run).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        expect.anything(),
        expect.anything(),
        { omitDefaultEffort: same },
      )
    } finally {
      release()
      a.close()
      b.close()
    }
  },
)

it('同一服务合并在途请求，接口不兼容时跟随的标签页也不重发', async () => {
  const a = fixture(),
    b = fixture()
  const submit = vi.spyOn(pool, 'submit').mockImplementation((_rank, job) => job())
  let release = () => {}
  try {
    a.run.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      throw new EngineError('bad-request', '接口不兼容')
    })
    a.sync(['b1'])
    a.send({ type: 'start' })
    await vi.waitFor(() => expect(a.run).toHaveBeenCalledOnce())
    b.sync(['b1'])
    b.send({ type: 'start' })
    await vi.waitFor(() => expect(b.loadEngine).toHaveBeenCalledOnce())
    expect(submit).toHaveBeenCalledOnce()
    release()
    await a.wait('failed', 'b1')
    await b.wait('failed', 'b1')
    expect(a.run).toHaveBeenCalledOnce()
    expect(b.run).not.toHaveBeenCalled()
  } finally {
    release()
    a.close()
    b.close()
    submit.mockRestore()
  }
})

it('另一页加入最后一次格式补发，仍不合格时不能另起重试', async () => {
  const a = fixture(),
    b = fixture()
  const submit = vi.spyOn(pool, 'submit').mockImplementation((_rank, job) => job())
  let release = () => {}
  try {
    a.run.mockImplementation(async (_, emit) => {
      if (a.run.mock.calls.length === 2)
        await new Promise<void>((resolve) => {
          release = resolve
        })
      emit('<t id="b1">内容<异常。</t>')
      return { finishReason: 'stop', usage: null }
    })
    a.sync(['b1'])
    a.send({ type: 'start' })
    await vi.waitFor(() => expect(a.run).toHaveBeenCalledTimes(2))
    b.sync(['b1'])
    b.send({ type: 'start' })
    await vi.waitFor(() => expect(b.loadEngine).toHaveBeenCalledOnce())
    expect(submit).toHaveBeenCalledTimes(2)
    release()
    await a.wait('failed', 'b1')
    await b.wait('failed', 'b1')
    expect(b.run).not.toHaveBeenCalled()
  } finally {
    release()
    a.close()
    b.close()
    submit.mockRestore()
  }
})

it('未分类的传输异常保留已闭合段且不推测可以重发', async () => {
  const { sync, send, wait, run, close } = fixture()
  try {
    run.mockImplementationOnce(async (_, emit) => {
      emit('<t id="b1">保留第一段。</t>')
      throw new Error('failed to send message')
    })
    sync(['b1', 'b2'])
    send({ type: 'start' })
    await wait('text', 'b1')
    await wait('failed', 'b2')
    expect(run).toHaveBeenCalledOnce()
  } finally {
    close()
  }
})
it.each([{ host: 'b.example' }, { model: 'new-model' }, { params: 'new-parameters' }])(
  '主动重译不跟随旧服务 %j，迟到的旧结果不能覆盖新缓存',
  async (change) => {
    const a = fixture(),
      b = fixture()
    Object.assign(b.service, change)
    const oldWrite = vi.spyOn(a.store, 'putCached')
    const newWrite = vi.spyOn(b.store, 'putCached')
    const submit = vi.spyOn(pool, 'submit').mockImplementation((_rank, job) => job())
    let release = () => {}
    try {
      a.run.mockImplementationOnce(async (_, emit) => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        emit('<t id="b1">旧服务返回。</t>')
        return { finishReason: 'stop', usage: null }
      })
      a.sync(['b1'])
      a.send({ type: 'start' })
      await vi.waitFor(() => expect(a.run).toHaveBeenCalledOnce())
      b.send({
        type: 'sync',
        force: true,
        ids: ['new'],
        items: [{ id: 'new', text: 'Read the first paragraph carefully.', local: false }],
      })
      b.send({ type: 'start' })
      await vi.waitFor(() => expect(b.run).toHaveBeenCalledOnce())
      await b.wait('text', 'new')
      release()
      await a.wait('text', 'b1')
      expect(oldWrite).not.toHaveBeenCalled()
      expect(newWrite).toHaveBeenCalledOnce()
      b.send({ type: 'stop' })
      b.service.model = 'another-model'
      b.sync(['b1'])
      await b.wait('text', 'b1')
      expect(b.loadEngine).toHaveBeenCalledOnce()
    } finally {
      release()
      a.close()
      b.close()
      submit.mockRestore()
    }
  },
)

it('最后一批已付费请求返回后才询问下一批，拒绝时不会丢失已发送的译文', async () => {
  const { send, close, messages, run, sync, wait } = fixture(40)
  let release = () => {}
  try {
    run.mockImplementationOnce(async (_, emit) => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      emit('<t id="b1">请阅读第一段。</t>')
      return { finishReason: 'stop', usage: null }
    })
    sync(['b1', 'b2'])
    send({ type: 'start' })
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
    const ask = expect.objectContaining({ type: 'ask' })
    expect(messages).not.toHaveBeenCalledWith(ask)
    release()
    await wait('text', 'b1')
    await vi.waitFor(() => expect(messages).toHaveBeenCalledWith(ask))
    send({ type: 'stop' })
    expect(run).toHaveBeenCalledOnce()
  } finally {
    release()
    close()
  }
})

it('先本地替换，开始后当前屏优先，超过累计限额等待同意，重排后复用缓存', async () => {
  const { send, close, messages, run, sync, wait } = fixture(40)
  try {
    send({ type: 'rank', ids: ['b2', 'b1'], foreground: true })
    sync(['b0', 'b1', 'b2'])
    await wait('text', 'b0')
    expect(run).not.toHaveBeenCalled()
    send({ type: 'start' })
    await wait('text', 'b2')
    expect(run).toHaveBeenCalledTimes(1)
    expect(messages).toHaveBeenCalledWith(expect.objectContaining({ type: 'ask' }))
    send({
      type: 'approve',
      ticket: messages.mock.calls.find(([m]) => m.type === 'ask')?.[0].ticket,
    })
    await wait('text', 'b1')
    sync(['b3'])
    await wait('text', 'b3')
    expect(run).toHaveBeenCalledTimes(2)
  } finally {
    close()
  }
})
it('确认前新增正文更新清单，按照旧范围确认和迟到的确认都不能发出请求', async () => {
  const save = vi.fn()
  const { send, close, messages, run, wait } = fixture(5000, false, undefined, {
    initial: 4995,
    save,
  })
  const asks = () => messages.mock.calls.map(([m]) => m).filter((m) => m.type === 'ask')
  try {
    const items = [
      'Read this chapter first.',
      'Continue to the next chapter.',
      'Save these items for later use.',
    ].map((text, i) => ({ id: `x${i}`, text, local: false }))
    const ids = items.map((b) => b.id)
    send({ type: 'sync', ids, items })
    send({ type: 'start' })
    await vi.waitFor(() => expect(asks()).toHaveLength(1))
    expect(asks()[0]).toMatchObject({ used: 4995, chars: 84, count: 3, ticket: expect.any(Number) })
    expect(run).not.toHaveBeenCalled()
    send({
      type: 'sync',
      ids: [...ids, 'new'],
      items: [{ id: 'new', text: 'Another chapter.', local: false }],
    })
    send({ type: 'rank', ids: ['new', ...ids], foreground: true })
    send({ type: 'approve', ticket: asks()[0].ticket })
    await vi.waitFor(() => expect(asks()).toHaveLength(2))
    expect(asks()[1]).toMatchObject({ used: 4995, chars: 100, count: 4 })
    expect(save).not.toHaveBeenCalled()
    send({ type: 'approve', ticket: asks()[0].ticket })
    send({ type: 'approve' })
    await new Promise((r) => setTimeout(r, 20))
    expect(run).not.toHaveBeenCalled()
    send({ type: 'approve', ticket: asks()[1].ticket })
    await wait('text', 'new')
    await wait('text', 'x2')
    expect(save.mock.calls.at(-1)).toEqual([5095])
    expect(asks()).toHaveLength(2)
  } finally {
    close()
  }
})

it('跨批追加只包含选中段，确认后同编号换文和补发不沿用旧授权', async () => {
  const { send, close, messages, run, wait } = fixture(1)
  const asks = () => messages.mock.calls.map(([m]) => m).filter((m) => m.type === 'ask')
  const items = [
    'Start outside.',
    'Look south.',
    'Watch the road.',
    'Take the path.',
    'Stay here.',
    'Other paragraph.',
  ].map((text, i) => ({ id: `n${i}`, text, local: false }))
  const ids = items.map((t) => t.id)
  const count = (n: number) => items.slice(0, n).reduce((sum, t) => sum + t.text.length, 0)
  try {
    run.mockImplementationOnce(async (_, emit) => {
      // 第一批只返回两段，最后一段待补发。下一批中有一段在发送前被同编号替换。
      send({ type: 'sync', ids, items: [{ id: 'n4', text: 'Go back.', local: false }] })
      emit('<t id="n0">从外面开始。</t><t id="n1">向南看。</t>')
      return { finishReason: 'stop', usage: null }
    })
    send({ type: 'sync', ids, items })
    send({ type: 'start', only: ids.slice(0, 5) })
    await vi.waitFor(() => expect(asks()).toHaveLength(1))
    expect(asks()[0]).toMatchObject({ count: 5, chars: count(5) })
    send({ type: 'approve', ticket: asks()[0].ticket })
    await wait('text', 'n3')
    await vi.waitFor(() => expect(asks()).toHaveLength(2))
    expect(run).toHaveBeenCalledTimes(2)
    expect(run.mock.calls[1]?.[0][1]?.content.match(/<s id="[^"]+">/g)).toEqual(['<s id="n3">'])
    expect(asks()[1]).toMatchObject({
      count: 2,
      retryCount: 1,
      chars: 'Go back.Watch the road.'.length,
      used: count(4),
    })
    send({ type: 'approve', ticket: asks()[1].ticket })
    await wait('text', 'n2')
    await wait('text', 'n4')
    expect(run.mock.calls.flatMap(([m]) => m[1]?.content).join('')).not.toMatch(
      /Stay here|Other paragraph/,
    )
  } finally {
    close()
  }
})

it('换阶段、暂停和失败重发各自需要新的追加确认，包含语境长度', async () => {
  const { send, close, messages, run, wait } = fixture(5, true)
  const asks = () => messages.mock.calls.map(([m]) => m).filter((m) => m.type === 'ask')
  try {
    const sync = (id: string) =>
      send({
        type: 'sync',
        ids: [id],
        items: [{ id, text: 'Chapter text.', local: false, context: 'Other words.' }],
      })
    sync('old')
    send({ type: 'start' })
    await vi.waitFor(() => expect(asks()).toHaveLength(1))
    sync('current')
    await vi.waitFor(() => expect(asks()).toHaveLength(2))
    const chars =
      'Chapter text.'.length +
      JSON.stringify([{ relation: 'paragraph', text: 'Other words.' }]).length
    expect(asks()[1].chars).toBe(chars)
    send({ type: 'pause' })
    send({ type: 'approve', ticket: asks()[1].ticket })
    send({ type: 'start' })
    await vi.waitFor(() => expect(asks()).toHaveLength(3))
    send({ type: 'approve', ticket: asks()[0].ticket })
    expect(run).not.toHaveBeenCalled()
    send({ type: 'approve', ticket: asks()[2].ticket })
    await vi.waitFor(() => expect(asks()).toHaveLength(4))
    expect(asks()[3]).toMatchObject({ used: chars, chars, count: 1 })
    expect(run).toHaveBeenCalledTimes(1)
    send({ type: 'approve', ticket: asks()[3].ticket })
    await wait('failed', 'current')
    expect(run).toHaveBeenCalledTimes(2)
  } finally {
    close()
  }
})

it('漏段只单独重试一次，之后报告具体失败项', async () => {
  const { send, close, run, sync, wait } = fixture(5000, true)
  try {
    sync(['b1'])
    send({ type: 'start' })
    await wait('failed', 'b1')
    expect(run).toHaveBeenCalledTimes(2)
  } finally {
    close()
  }
})

it('暂停时新增段落不发送，继续后只发送仍在页面的段落', async () => {
  const { send, close, run, sync, wait } = fixture()
  try {
    send({ type: 'start' })
    send({ type: 'pause' })
    sync(['b0', 'b1'])
    await wait('text', 'b0')
    expect(run).not.toHaveBeenCalled()
    sync(['b2'])
    send({ type: 'start' })
    await wait('text', 'b2')
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0]?.[0][1]?.content).not.toContain('first paragraph')
  } finally {
    close()
  }
})

it('单段重试不发送排队或刚展开的段落，继续全篇时再补译', async () => {
  const { sync, send, run, wait, close } = fixture()
  try {
    sync(['b1', 'b2'])
    send({ type: 'start', only: 'b2' })
    await wait('text', 'b2')
    expect(run.mock.calls[0]?.[0][1]?.content).not.toContain('first paragraph')
    send({
      type: 'sync',
      ids: ['b1', 'b2', 'b3'],
      items: [{ id: 'b3', text: 'Read the last paragraph.', local: false }],
    })
    send({ type: 'pause' })
    send({ type: 'start' })
    await wait('text', 'b1')
    await wait('text', 'b3')
    expect(
      run.mock.calls.slice(1).every(([input]) => !input[1]?.content.includes('second paragraph')),
    ).toBe(true)
  } finally {
    close()
  }
})

it('服务要求长时间等待时直接停止，重试被拦截也不重复扣字数', async () => {
  const { send, run, sync, close, messages } = fixture()
  const submit = vi.spyOn(pool, 'submit')
  const error = new EngineError('rate', '稍后重试', 120000)
  try {
    submit.mockImplementationOnce((_rank, job) => job()).mockRejectedValue(error)
    run.mockRejectedValueOnce(error)
    sync(['b1'])
    send({ type: 'start' })
    const halts = () => messages.mock.calls.filter(([m]) => m.type === 'halt').length
    await vi.waitFor(() => expect(halts()).toBe(1))
    sync(['b2'])
    send({ type: 'start' })
    await vi.waitFor(() => expect(halts()).toBe(2))
    expect(run).toHaveBeenCalledOnce()
    expect(messages.mock.calls.filter(([m]) => m.type === 'request')).toHaveLength(1)
  } finally {
    submit.mockRestore()
    close()
  }
})

it('重连用量只增加，并立即写回当前标签页', async () => {
  const save = vi.fn()
  const { send, close } = fixture(1000, false, undefined, { initial: 20, save })
  try {
    send({ type: 'usage', used: 60 })
    send({ type: 'usage', used: 10 })
    expect(save.mock.calls).toEqual([[60]])
  } finally {
    close()
  }
})

it('分批计时忽略空白，区分首个分片、首个闭合段与通过核对的段落，只回传数字', async () => {
  const { sync, send, run, messages, close, wait } = fixture()
  const now = vi.spyOn(performance, 'now').mockReturnValue(100)
  try {
    run.mockImplementationOnce(async (_, emit) => {
      emit('  ')
      now.mockReturnValue(120)
      emit('<t id="b1">⟦99⟧')
      now.mockReturnValue(160)
      emit('</t>')
      now.mockReturnValue(210)
      emit('<t id="b2">已核对。</t>')
      now.mockReturnValue(380)
      return { finishReason: 'stop', usage: null }
    })
    sync(['b1', 'b2'])
    send({ type: 'start' })
    await wait('text', 'b2')
    const sample = messages.mock.calls.find(([m]) => m.type === 'batch')?.[0].sample
    expect(sample).toEqual({
      count: 2,
      chars: expect.any(Number),
      used: expect.any(Number),
      chunks: 3,
      delta: 20,
      closed: 60,
      accepted: 110,
      elapsed: 280,
      prompt: null,
      completion: null,
    })
  } finally {
    now.mockRestore()
    close()
  }
})

it('流中断仍交付且缓存完整译段，断开的请求不自动重复付费', async () => {
  const { sync, send, run, wait, close } = fixture()
  try {
    run.mockImplementationOnce(async (_, emit) => {
      emit('<t id="b1">第一段完整。</t><t id="b2">未完成')
      throw new EngineError('network', '连接中断')
    })
    sync(['b1', 'b2'])
    send({ type: 'start' })
    await wait('text', 'b1')
    await wait('failed', 'b2')
    expect(run).toHaveBeenCalledOnce()
    send({
      type: 'sync',
      ids: ['cached'],
      items: [{ id: 'cached', text: 'Read the first paragraph carefully.', local: false }],
    })
    await wait('text', 'cached')
    expect(run).toHaveBeenCalledOnce()
  } finally {
    close()
  }
})

it.each(['timeout', 'server', 'rate'] as const)(
  '连续 %s 停止派发，等待已发成功批次，手动补译不带回旧队列',
  async (kind) => {
    const { send, run, close, messages, wait } = fixture(100000)
    // 单独验证在途任务的收尾顺序，不受其他测试累积的并发降档影响。
    const submit = vi.spyOn(pool, 'submit').mockImplementation((_rank, job) => job())
    let release = () => {}
    try {
      const items = Array.from({ length: 125 }, (_, i) => ({
        id: `k${i}`,
        text: `Read this chapter carefully, section ${String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26))}.`,
        local: false,
      }))
      run.mockImplementationOnce(async (_, emit) => {
        // 首段已经显示并放行后续请求，第一批仍在等待结束。
        emit('<t id="k0">这一段成功。</t>')
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return { finishReason: 'stop', usage: null }
      })
      for (let i = 0; i < 4; i++)
        run.mockImplementationOnce(async () => {
          throw new EngineError(kind, '连接超时')
        })
      send({ type: 'sync', ids: items.map((v) => v.id), items })
      send({ type: 'start' })
      await vi.waitFor(() => expect(run.mock.calls.length).toBeGreaterThanOrEqual(5))
      expect(messages).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'halt' }))
      release()
      await wait('text', 'k0')
      await vi.waitFor(() =>
        expect(messages).toHaveBeenCalledWith(expect.objectContaining({ type: 'halt' })),
      )
      run.mockClear()
      send({
        type: 'sync',
        ids: [...items.map((v) => v.id), 'one'],
        items: [{ id: 'one', text: 'Read the final paragraph.', local: false }],
      })
      send({ type: 'start' })
      await wait('text', 'one')
      expect(run).toHaveBeenCalledOnce()
      expect(run.mock.calls[0]?.[0][1]?.content).not.toContain('chapter carefully')
    } finally {
      submit.mockRestore()
      release()
      close()
    }
  },
)

it('停止后丢弃迟到的流式结果', async () => {
  const { send, close, messages, sync, run } = fixture()
  let release = () => {}
  try {
    run.mockImplementationOnce(async (_, emit) => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      emit('<t id="b1">过时的译文。</t>')
      return { finishReason: 'stop', usage: null }
    })
    sync(['b1'])
    send({ type: 'start' })
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
    send({ type: 'stop' })
    release()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(messages).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'b1' }))
  } finally {
    release()
    close()
  }
})

const paragraphs = Array.from({ length: 9 }, (_, i) => ({
  id: `q${i}`,
  text: `Read this strategy for chapter ${String.fromCharCode(65 + i)} carefully.`,
  local: false,
}))
it('先独立发当前屏的小批次，完整译段到达就能按新视口补发，首批不必结束', async () => {
  const { send, run, close, wait, messages } = fixture()
  const submit = vi.spyOn(pool, 'submit').mockImplementation((_rank, job) => job())
  let release = () => {}
  let push = (_s: string) => {}
  try {
    run.mockImplementationOnce(async (_, emit) => {
      push = emit
      await new Promise<void>((r) => {
        release = r
      })
      emit('<t id="q6">继续。</t><t id="q5">下一段。</t>')
      return { finishReason: 'stop', usage: null }
    })
    send({ type: 'rank', ids: ['q7', 'q6', 'q5'], foreground: true })
    send({ type: 'sync', ids: paragraphs.map((x) => x.id), items: [...paragraphs] })
    send({ type: 'start' })
    await vi.waitFor(() => expect(run.mock.calls.length).toBeGreaterThan(0))
    expect(run).toHaveBeenCalledOnce()
    const ids = (n: number) =>
      [...(run.mock.calls[n]?.[0][1]?.content ?? '').matchAll(/<s id="([^"]+)">/g)].map((x) => x[1])
    expect(ids(0)).toEqual(['q7', 'q6', 'q5'])
    send({ type: 'rank', ids: ['q8', 'q1'], foreground: true })
    push('<t id="q7">第一段。')
    await Promise.resolve()
    expect(run).toHaveBeenCalledOnce()
    push('</t>')
    await wait('text', 'q7')
    await wait('text', 'q8')
    expect(ids(1)[0]).toBe('q8')
    release()
    await wait('text', 'q5')
    expect(messages.mock.calls.filter(([m]) => m.id === 'q7')).toHaveLength(1)
  } finally {
    release()
    submit.mockRestore()
    close()
  }
})
it.each(['continue', 'pause', 'stop'] as const)(
  '首段迟迟未到时最多让行八秒，遵守暂停与停止 %s',
  async (action) => {
    const { send, run, close } = fixture()
    const submit = vi.spyOn(pool, 'submit').mockImplementation((_rank, job) => job())
    let release = () => {}
    try {
      vi.useFakeTimers()
      run.mockImplementationOnce(async () => {
        await new Promise<void>((r) => {
          release = r
        })
        return { finishReason: 'stop', usage: null }
      })
      send({ type: 'sync', ids: paragraphs.map((x) => x.id), items: [...paragraphs] })
      send({ type: 'start' })
      await vi.waitFor(() => expect(run.mock.calls.length).toBeGreaterThan(0))
      expect(run).toHaveBeenCalledOnce()
      if (action !== 'continue') send({ type: action })
      await vi.advanceTimersByTimeAsync(8000)
      expect(run).toHaveBeenCalledTimes(action === 'continue' ? 2 : 1)
      if (action === 'pause') {
        send({ type: 'start' })
        await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2))
      }
    } finally {
      close()
      release()
      submit.mockRestore()
      vi.useRealTimers()
    }
  },
)
it('重试十二段只首批小发，其他待译段另行启动且有自己的首批', async () => {
  const { send, run, close, wait } = fixture()
  try {
    const selected = Array.from({ length: 12 }, (_, i) => ({
      id: `r${i}`,
      text: `Read this leveling strategy for act section ${String.fromCharCode(65 + i)} carefully before fighting the boss at the end.`,
      local: false,
    }))
    const items = [...paragraphs, ...selected]
    const sizes = () => run.mock.calls.map(([input]) => input[1]?.content.match(/<s id=/g)?.length)
    send({ type: 'sync', ids: items.map((x) => x.id), items })
    send({ type: 'start', only: selected.map((x) => x.id) })
    await wait('text', 'r11')
    expect(sizes()).toEqual([2, 10])
    for (const [input] of run.mock.calls) expect(input[1]?.content).not.toContain('<s id="q')
    send({ type: 'pause' })
    send({ type: 'start' })
    await wait('text', 'q8')
    expect(sizes()).toEqual([2, 10, 3, 6])
  } finally {
    close()
  }
})
it.each(['one', 'stage'])('%s 后开始整篇，仍保留独立的首屏小批', async (kind) => {
  const { send, run, close, wait } = fixture()
  try {
    send({ type: 'sync', ids: paragraphs.map((v) => v.id), items: [...paragraphs] })
    if (kind === 'one') {
      send({ type: 'start', only: 'q0' })
      await wait('text', 'q0')
      send({ type: 'pause' })
    } else {
      run.mockImplementationOnce(async (_, emit) => {
        send({ type: 'pause' })
        for (const { id } of paragraphs.slice(0, 3)) emit(`<t id="${id}">第一阶段。</t>`)
        return { finishReason: 'stop', usage: null }
      })
      send({ type: 'start' })
      await wait('text', 'q2')
      const next = paragraphs.map((v) => ({
        ...v,
        id: `next-${v.id}`,
        text: `Next stage. ${v.text}`,
      }))
      send({ type: 'sync', ids: next.map((v) => v.id), items: next })
    }
    send({ type: 'start' })
    await wait('text', kind === 'one' ? 'q8' : 'next-q8')
    expect(run.mock.calls[1]?.[0][1]?.content.match(/<s id=/g)).toHaveLength(3)
  } finally {
    close()
  }
})
it('首批只取可见正文，几十个本地标签不占正文的缓存查询名额', async () => {
  const { send, run, close, wait } = fixture()
  try {
    const items = [
      ...Array.from({ length: 47 }, (_, i) => ({ id: `l${i}`, text: 'Skill Gems', local: true })),
      ...paragraphs,
    ]
    const ids = items.map((v) => v.id)
    send({ type: 'rank', ids, visible: ['q0', 'q1'], foreground: true })
    send({ type: 'sync', ids, items })
    send({ type: 'start' })
    await wait('text', 'q8')
    expect(run.mock.calls[0]?.[0][1]?.content.match(/<s id="[^"]+">/g)).toEqual([
      '<s id="q0">',
      '<s id="q1">',
    ])
  } finally {
    close()
  }
})
it('闭合就能重访，尾段截断仅补发未闭合的部分', async () => {
  const { send, run, sync, close, wait, store } = fixture()
  let release = () => {}
  const saved = vi.spyOn(store, 'putCached')
  try {
    run.mockImplementationOnce(async (_, emit) => {
      emit('<t id="b1">首句已完整。</t><t id="b2">半句')
      await new Promise<void>((r) => {
        release = r
      })
      return { finishReason: 'length', usage: null }
    })
    sync(['b1', 'b2'])
    send({ type: 'start' })
    await wait('text', 'b1')
    expect(saved).toHaveBeenCalledOnce()
    expect(await store.getCached(saved.mock.calls[0]?.[0].hash ?? '')).toMatchObject({
      text: '首句已完整。',
    })
    release()
    await wait('text', 'b2')
    expect(run.mock.calls[1]?.[0][1]?.content.match(/<s id="[^"]+">/g)).toEqual(['<s id="b2">'])
  } finally {
    release()
    close()
  }
})
it('同一行的固定与可移动链接分别缓存，不互相覆盖', async () => {
  const { send, run, close, wait, messages } = fixture()
  try {
    const translate = (id: string, inline: true | 'fixed') => {
      send({
        type: 'sync',
        ids: [id],
        items: [{ id, text: 'Use 〚Alpha〛 before 〚Beta〛.', local: false, inline }],
      })
      send({ type: 'start' })
      return wait('text', id)
    }
    run
      .mockImplementationOnce(async (_, emit) => {
        emit('<t id="a">使用⟦0⟧再用⟦1⟧。</t>')
        return { finishReason: 'stop', usage: null }
      })
      .mockImplementationOnce(async (_, emit) => {
        emit('<t id="b">先用⟦0⟧再用⟦1⟧。</t>')
        return { finishReason: 'stop', usage: null }
      })
    await translate('a', true)
    await translate('b', 'fixed')
    await translate('c', true)
    expect(run).toHaveBeenCalledTimes(2)
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'c', origin: 'cache', text: '使用〚Alpha〛再用〚Beta〛。' }),
    )
  } finally {
    close()
  }
})
it('同批完成时立即交付所有段落，不等前一条缓存写完，重访只补修改项', async () => {
  const { send, run, close, store, wait } = fixture()
  let release = () => {}
  const write = store.putCached.bind(store)
  const saved = vi.spyOn(store, 'putCached').mockImplementationOnce(async (entry) => {
    await new Promise<void>((r) => {
      release = r
    })
    await write(entry)
  })
  try {
    const items = paragraphs.slice(0, 3)
    send({ type: 'sync', ids: items.map((x) => x.id), items })
    send({ type: 'start' })
    await wait('text', 'q2')
    expect(saved).toHaveBeenCalledTimes(3)
    send({ type: 'sync', ids: ['copy'], items: [{ ...items[0], id: 'copy' }] })
    await wait('text', 'copy')
    expect(run).toHaveBeenCalledOnce()
    release()
    await vi.waitFor(async () =>
      expect(await store.getCached(saved.mock.calls[0]?.[0].hash ?? '')).toBeTruthy(),
    )
    send({ type: 'stop' })
    const changed = items
      .map((v, i) => ({
        ...v,
        id: `n${i}`,
        text: i === 1 ? 'Use this new strategy instead.' : v.text,
      }))
      .reverse()
    send({ type: 'sync', ids: changed.map((x) => x.id), items: changed })
    await wait('text', 'n2')
    await wait('text', 'n0')
    expect(run).toHaveBeenCalledOnce()
    send({ type: 'start' })
    await wait('text', 'n1')
    expect(run).toHaveBeenCalledTimes(2)
    expect(run.mock.calls[1]?.[0][1]?.content.match(/<s id="[^"]+">/g)).toEqual(['<s id="n1">'])
  } finally {
    release()
    close()
  }
})
it('大量短句仍按原上限合批，漏掉首批后只拆分补发缺失段', async () => {
  const { send, close, run, wait } = fixture()
  try {
    const items = Array.from({ length: 23 }, (_, i) => ({
      id: `b${i}`,
      text: `Consider this strategy ${String.fromCharCode(65 + i)} before continuing.`,
      local: false,
    }))
    run.mockImplementationOnce(async () => ({ finishReason: 'stop', usage: null }))
    send({ type: 'sync', ids: items.map((t) => t.id), items })
    send({ type: 'start' })
    await wait('text', 'b0')
    await wait('text', 'b22')
    const sizes = run.mock.calls.map(([messages]) => messages[1]?.content.match(/<s id=/g)?.length)
    expect(sizes).toEqual([3, 18, 2, 2, 1])
  } finally {
    close()
  }
})

it('固定链接、强调和数值按已有占位符分批，确认用量仍为原文与上下文字数', async () => {
  const text = '〚+1〛Pick〚-1〛 〚Fireball〛 at level 12.'
  const ctx = JSON.stringify({ entities: [{ placeholder: '⟦2⟧', name: 'Fireball' }] })
  const size = text.length + ctx.length
  const { send, close, run, messages, wait } = fixture(size * 4)
  const asks = () => messages.mock.calls.map(([m]) => m).filter((m) => m.type === 'ask')
  try {
    const items = Array.from({ length: 7 }, (_, i) => ({
      id: `c${i}`,
      text: text.replace('12', String(12 + i)),
      inline: 'fixed',
      local: false,
    }))
    run.mockImplementation(async (input, emit) => {
      for (const [, id] of input[1]?.content.matchAll(/<s id="([^"]+)">/g) ?? [])
        emit(`<t id="${id}">⟦0⟧选择⟦1⟧⟦2⟧，等级⟦3⟧。</t>`)
      return { finishReason: 'stop', usage: null }
    })
    send({ type: 'sync', ids: items.map((x) => x.id), items })
    send({ type: 'start' })
    await vi.waitFor(() => expect(asks()).toHaveLength(1))
    const sizes = () => run.mock.calls.map(([m]) => m[1]?.content.match(/<s id=/g)?.length)
    expect(sizes()).toEqual([1, 3])
    expect(asks()[0]).toMatchObject({ used: size * 4, count: 3, chars: size * 3 })
    send({ type: 'approve', ticket: asks()[0].ticket })
    await wait('text', 'c6')
    expect(sizes()).toEqual([1, 3, 3])
  } finally {
    close()
  }
})

it.each(['format', 'length'] as const)(
  '大批 %s 时只补缺段，缩至四段以内，仍坏的段落不再重发',
  async (reason) => {
    const { send, run, close, wait, messages } = fixture()
    try {
      const items = Array.from({ length: 13 }, (_, i) => ({
        id: `a${i}`,
        text: `Read this chapter ${String.fromCharCode(65 + i)} carefully.`,
        local: false,
      }))
      const batches: string[][] = []
      run.mockImplementation(async (input, emit) => {
        const ids = [...(input[1]?.content.matchAll(/<s id="([^"]+)">/g) ?? [])].map(
          (m) => m[1] ?? '',
        )
        batches.push(ids)
        for (const id of ids) {
          const bad = (batches.length === 2 && id !== 'a3') || id === 'a12'
          if (bad && reason === 'length' && batches.length === 2) break
          emit(`<t id="${id}">${bad ? '额外<标记' : '继续向前。'}</t>`)
        }
        return {
          finishReason: batches.length === 2 && reason === 'length' ? 'length' : 'stop',
          usage: null,
        }
      })
      send({ type: 'sync', ids: items.map((x) => x.id), items })
      send({ type: 'start' })
      await wait('failed', 'a12')
      await wait('text', 'a11')
      expect(batches.map((ids) => ids.length)).toEqual([3, 10, 4, 4, 1])
      expect(batches.slice(2).flat()).toEqual(items.slice(4).map((x) => x.id))
      expect(messages.mock.calls.filter(([m]) => m.type === 'failed')).toHaveLength(1)
    } finally {
      close()
    }
  },
)

it('占位符过多的单段不会卡住后续正文，分批不切断段内结构', async () => {
  const { send, run, close, wait } = fixture()
  try {
    const values = Array.from({ length: 21 }, (_, i) => String(i + 1)).join(', ')
    run.mockImplementationOnce(async (_, emit) => {
      emit(`<t id="a">按顺序：${Array.from({ length: 21 }, (_, i) => `⟦${i}⟧`).join('、')}。</t>`)
      return { finishReason: 'stop', usage: null }
    })
    send({
      type: 'sync',
      ids: ['a', 'b'],
      items: [
        { id: 'a', text: `In order: ${values}`, local: false },
        { id: 'b', text: 'Continue reading.', local: false },
      ],
    })
    send({ type: 'start' })
    await wait('text', 'a')
    await wait('text', 'b')
    expect(run.mock.calls[0]?.[0][1]?.content).not.toContain('Continue reading.')
    expect(run).toHaveBeenCalledTimes(2)
  } finally {
    close()
  }
})

it('整句上下文保留实体语义，缺失占位符不写入缓存', async () => {
  const { send, close, run, wait, messages } = fixture()
  try {
    run.mockImplementation(async (input, emit) => {
      expect(input[1]?.content).toContain('Gem Enthusiast')
      expect(input[1]?.content).toContain('get buffs from ⟦0⟧.')
      emit(
        run.mock.calls.length === 1
          ? '<t id="b1">缺少链接。</t>'
          : '<t id="b1">获得⟦0⟧的增益。</t>',
      )
      return { finishReason: 'stop', usage: null }
    })
    send({
      type: 'sync',
      ids: ['b1'],
      items: [
        {
          id: 'b1',
          text: 'Colored supports are needed to get buffs from 〚Gem Enthusiast〛.',
          local: false,
          inline: true,
        },
      ],
    })
    send({ type: 'start' })
    await wait('text', 'b1')
    expect(run).toHaveBeenCalledTimes(2)
    expect(messages).not.toHaveBeenCalledWith(expect.objectContaining({ text: '缺少链接。' }))
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ text: '获得〚Gem Enthusiast〛的增益。' }),
    )
  } finally {
    close()
  }
})

it('强调边界不作为实体名称送译，保留链接语境和占位示例，拒绝多余尖括号后只补缺段', async () => {
  const { send, close, run, wait, messages } = fixture()
  try {
    run.mockImplementation(async (_, emit) => {
      emit(
        run.mock.calls.length === 1
          ? '<t id="a">◆<⟦0⟧优先<⟦1⟧使用⟦2⟧。</t><t id="b">继续向前。</t>'
          : '<t id="a">◆⟦0⟧优先⟦1⟧使用⟦2⟧。</t>',
      )
      return { finishReason: 'stop', usage: null }
    })
    send({
      type: 'sync',
      ids: ['a', 'b'],
      items: [
        {
          id: 'a',
          text: '◆〚+1〛Prioritize〚-1〛 using 〚Thunder〛.',
          inline: 'fixed',
          local: false,
        },
        { id: 'b', text: 'Walk ahead.', local: false },
      ],
    })
    send({ type: 'start' })
    await wait('text', 'a')
    expect(run).toHaveBeenCalledTimes(2)
    for (const [input] of run.mock.calls) {
      expect(input[1]?.content).not.toMatch(/emphasis start|emphasis end/)
      expect(input[1]?.content).toContain('Thunder')
      expect(input[0]?.content).toContain('⟦0⟧示例⟦1⟧')
    }
    expect(run.mock.calls[1]?.[0][1]?.content).not.toContain('Walk ahead.')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a', text: '◆〚+1〛优先〚-1〛使用〚Thunder〛。' }),
    )
  } finally {
    close()
  }
})

it.each(['zh-CN', 'zh-TW'] as const)(
  '%s 逐段给出原页固定位置，数值与普通段落不锁顺序',
  async (locale) => {
    const { send, close, run, wait } = fixture(5000, false, undefined, undefined, locale)
    try {
      const items = [
        { id: 'a', text: '5. Use 〚Blue〛 to support 〚Red〛.', inline: 'fixed' },
        {
          id: 'b',
          text: '〚+0〛First〚-0〛 level 12〚line break〛take 〚Green〛.',
          inline: 'fixed',
        },
        { id: 'c', text: 'Use 〚White〛 at level 2.', inline: true },
        { id: 'd', text: 'Go ahead.' },
      ]
      const output: Record<string, string> = {
        a: '⟦0⟧. 用⟦1⟧辅助⟦2⟧。',
        b: '⟦0⟧先到⟦1⟧⟦2⟧级⟦3⟧选择⟦4⟧。',
        c: '⟦1⟧级用⟦0⟧。',
        d: '继续。',
      }
      run.mockImplementation(async (input, emit) => {
        for (const [, id] of input[1]?.content.matchAll(/<s id="([^"]+)">/g) ?? [])
          if (id) emit(`<t id="${id}">${output[id]}</t>`)
        return { finishReason: 'stop', usage: null }
      })
      send({
        type: 'sync',
        ids: items.map((x) => x.id),
        items: items.map((x) => ({ ...x, local: false })),
      })
      send({ type: 'start' })
      await Promise.all(items.map((x) => wait('text', x.id)))
      const system = run.mock.calls.map(([input]) => input[0]?.content ?? '').join('\n')
      expect(system).toContain('a → ⟦1⟧ ⟦2⟧')
      expect(system).toContain('b → ⟦0⟧ ⟦1⟧ ⟦3⟧ ⟦4⟧')
      expect(system).not.toMatch(/\n[cd] →|Blue|Green|White/)
      for (const [input] of run.mock.calls) {
        for (const id of ['a', 'b'])
          expect(input[0]?.content.includes(`\n${id} →`)).toBe(
            input[1]?.content.includes(`<s id="${id}">`),
          )
      }
    } finally {
      close()
    }
  },
)

it('双链接中网址和句末标点被合并时，在请求前拦截', async () => {
  const { send, close, run, wait } = fixture()
  try {
    const text = 'Compare 〚https://example.com/a〛 and 〚https://example.com/b〛.'
    send({ type: 'sync', ids: ['a'], items: [{ id: 'a', text, local: false, inline: 'fixed' }] })
    send({ type: 'start' })
    await wait('failed', 'a')
    expect(run).not.toHaveBeenCalled()
  } finally {
    close()
  }
})

it.each([
  ['继续向前。', 'text'],
  ['["继续向前。","","","",""]', 'failed'],
  ['```json\n["继续向前。","","","",""]\n```', 'failed'],
  ["['继续向前。','','','','']", 'failed'],
])('双链接补译与普通段同批时，普通段的 %s 单独验收', async (response, status) => {
  const { send, close, run, wait, messages, store } = fixture(
    5000,
    false,
    undefined,
    undefined,
    'zh-TW',
  )
  const put = vi.spyOn(store, 'putCached')
  try {
    run.mockImplementation(async (_input, emit) => {
      emit(
        run.mock.calls.length === 1
          ? '<t id="a">給⟦1⟧裝上⟦0⟧。</t><t id="c">返回。</t>'
          : `<t id="a">["用","⟦0⟧","輔助","⟦1⟧","。"]</t><t id="b">${response}</t>`,
      )
      return { finishReason: 'stop', usage: null }
    })
    const items = [
      { id: 'a', text: 'Use 〚Alpha〛 on 〚Beta〛.', inline: 'fixed', local: false },
      { id: 'b', text: 'Go ahead.', local: false },
      { id: 'c', text: 'Go back.', local: false },
    ]
    send({ type: 'sync', ids: ['a', 'b', 'c'], items })
    send({ type: 'start' })
    await wait('text', 'a')
    expect(run).toHaveBeenCalledTimes(2)
    const retry = run.mock.calls[1]?.[0]
    expect(retry?.[1]?.content).toContain('<s id="b">Go ahead.</s>')
    expect(retry?.[1]?.content).not.toContain('<s id="c">')
    expect(retry?.[0]?.content).not.toContain('替换')
    expect(messages).toHaveBeenCalledWith(expect.objectContaining({ type: status, id: 'b' }))
    expect(put).toHaveBeenCalledWith(expect.objectContaining({ text: '用〚Alpha〛輔助〚Beta〛。' }))
    expect(put.mock.calls.some(([entry]) => entry.text.includes('["'))).toBe(false)
  } finally {
    close()
    put.mockRestore()
  }
})

it.each(['["用","⟦0⟧","辅助","⟦1⟧","。"]', '<t>["用","⟦0⟧","辅助","⟦1⟧","。"]</t>'])(
  '双链接补译漏掉段号时只拒收该段，不要求重新配置服务（%s）',
  async (answer) => {
    const { send, close, run, wait, messages } = fixture()
    try {
      run.mockImplementation(async (_input, emit) => {
        emit(run.mock.calls.length === 1 ? '<t id="a">给⟦1⟧装上⟦0⟧。</t>' : answer)
        return { finishReason: 'stop', usage: null }
      })
      send({
        type: 'sync',
        ids: ['a'],
        items: [{ id: 'a', text: 'Use 〚Alpha〛 on 〚Beta〛.', local: false, inline: 'fixed' }],
      })
      send({ type: 'start' })
      await wait('failed', 'a')
      expect(run).toHaveBeenCalledTimes(2)
      expect(messages).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'halt' }))
      expect(messages).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'text' }))
    } finally {
      close()
    }
  },
)

it.each([
  ['照抄英文', '["Use ","⟦0⟧"," on ","⟦1⟧","."]'],
  ['数组损坏', '["给","⟦0⟧","加上","⟦1⟧",'],
  ['位置对调', '["用","⟦1⟧","辅助","⟦0⟧","。"]'],
  ['缺项', '["用","⟦0⟧","辅助","⟦1⟧"]'],
  ['额外字段', '["用","⟦0⟧","辅助","⟦1⟧","。",""]'],
  ['非文字', '["用","⟦0⟧",null,"⟦1⟧","。"]'],
  ['链接夹字', '["用","⟦0⟧辅助","","⟦1⟧","。"]'],
  ['文字内重复占位', '["用⟦0⟧","⟦0⟧","辅助","⟦1⟧","。"]'],
  ['只剩链接', '["","⟦0⟧","","⟦1⟧","。"]'],
  ['转义的标签', '["\\u003cb\\u003e用","⟦0⟧","辅助","⟦1⟧","。"]'],
])('双链接补译遇到%s时保留原文，不写缓存也不再重发', async (_, value) => {
  const { send, close, run, wait, messages, store } = fixture()
  const put = vi.spyOn(store, 'putCached')
  try {
    run.mockImplementation(async (_input, emit) => {
      emit(`<t id="b1">${run.mock.calls.length === 1 ? '给⟦1⟧装上⟦0⟧。' : value}</t>`)
      return { finishReason: 'stop', usage: null }
    })
    send({
      type: 'sync',
      ids: ['b1'],
      items: [{ id: 'b1', text: 'Use 〚Alpha〛 on 〚Beta〛.', local: false, inline: 'fixed' }],
    })
    send({ type: 'start' })
    await wait('failed', 'b1')
    expect(run).toHaveBeenCalledTimes(2)
    expect(run.mock.calls[1]?.[0][1]?.content).toContain('Use ⟦0⟧ on ⟦1⟧.')
    expect(put).not.toHaveBeenCalled()
    expect(messages).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'text', id: 'b1' }))
  } finally {
    close()
    put.mockRestore()
  }
})

it('固定的链接换序时拒绝预览，并按原顺序补译', async () => {
  const { send, close, run, wait, messages } = fixture()
  try {
    run.mockImplementation(async (input, emit) => {
      expect(input[0]?.content).toContain('行内链接位置固定')
      emit(
        run.mock.calls.length === 1
          ? '<t id="b1">用⟦1⟧搭配⟦0⟧。</t>'
          : '<t id="b1">["","⟦0⟧","搭配","⟦1⟧","。"]</t>',
      )
      return { finishReason: 'stop', usage: null }
    })
    send({
      type: 'sync',
      ids: ['b1'],
      items: [{ id: 'b1', text: 'Use 〚Alpha〛 with 〚Beta〛.', local: false, inline: 'fixed' }],
    })
    send({ type: 'start' })
    await wait('text', 'b1')
    expect(run).toHaveBeenCalledTimes(2)
    const [first, retry] = run.mock.calls
    expect(first?.[0][0]?.content).toContain('b1 → ⟦0⟧ ⟦1⟧')
    expect(retry?.[0][0]?.content).toContain('b1 → ⟦0⟧ ⟦1⟧')
    expect(retry?.[0][0]?.content).not.toEqual(first?.[0][0]?.content)
    expect(first?.[0][1]?.content).toContain('<s id="b1">Use ⟦0⟧ with ⟦1⟧.</s>')
    expect(retry?.[0][1]?.content).toContain('<s id="b1">Use ⟦0⟧ with ⟦1⟧.</s>')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'text', id: 'b1', text: '〚Alpha〛搭配〚Beta〛。' }),
    )
    expect(messages).not.toHaveBeenCalledWith(
      expect.objectContaining({ text: '用〚Beta〛搭配〚Alpha〛。' }),
    )
  } finally {
    close()
  }
})

it('悬停整句、属性模板和特殊词缀离线命中，未识别的机制不发模型', async () => {
  const { send, close, run, wait, messages } = fixture()
  try {
    const texts = [
      'Channel   the skill.',
      'Sends out Disks every 0.33 seconds',
      'Intimidate enemies in your Presence on kill',
      'Unknown effect.',
      '35% less Attack speed while Dual Wielding',
      '(0-20)% reduced Movement Speed Penalty while moving',
    ]
    send({
      type: 'sync',
      ids: texts.map((_, i) => `x${i}`),
      items: texts.map((text, i) => ({ text, id: `x${i}`, local: true })),
    })
    send({ type: 'start' })
    await wait('skip', 'x3')
    for (const [i, text] of [
      '持续吟唱该技能。',
      '每 0.33 秒发射一次沙盘',
      '击败敌人时威吓在场的敌人',
      null,
      '双持时攻击速度总降 35%',
      '移动时的移动速度惩罚降低 (0-20)%',
    ].entries()) {
      if (text)
        expect(messages).toHaveBeenCalledWith({
          type: 'text',
          id: `x${i}`,
          origin: 'dictionary',
          text,
        })
    }
    expect(run).not.toHaveBeenCalled()
  } finally {
    close()
  }
})
it('数值和修饰词保真，区分额外伤害和对应类型伤害', async () => {
  const { gameDetail } = await import('../src/background/details')
  expect(
    gameDetail(
      'Elemental cyclones Gain 50% of damage as damage of the corresponding Type',
      'zh-CN',
    ),
  ).toBe('元素旋风获得相当于伤害 50% 的对应类型伤害')
  expect(gameDetail('Supported Skills have 10% less Attack Speed', 'zh-CN')).toContain('总降 10%')
  expect(gameDetail('Supported Skills have 10% increased Attack Speed', 'zh-CN')).toContain(
    '提高 10%',
  )
  expect(
    gameDetail('Supported Skills have 10% less Attack Speed if Bleeding', 'zh-CN'),
  ).toBeUndefined()
  expect(gameDetail('100% more Stun buildup', 'zh-TW')).toContain('100%')
})
it('装备保留范围、正负号和触发条件', async () => {
  const { gameDetail } = await import('../src/background/details')
  expect(gameDetail('+(21-22) to all Attributes', 'zh-CN')).toBe('+(21-22) 全属性')
  expect(gameDetail('Has (1-3) Charm Slots', 'zh-TW')).toBe('擁有 (1-3) 個護符欄位')
  expect(
    gameDetail(
      'Wind Skills which can be boosted by Elemental Ground Surfaces count as being boosted by Shocked Ground',
      'zh-CN',
    ),
  ).toContain('感电地面')
  expect(
    gameDetail('25% chance to Intimidate enemies in your Presence on kill', 'zh-CN'),
  ).toBeUndefined()
})

const opening = 'Cyclone will get a slight buff soon hich will improve initial burst and QoL.'

it.each([
  ['zh-CN', '旋风斩'],
  ['zh-TW', '旋風斬'],
] as const)(
  '%s 技能栏确认句首技能，只加入对应段术语，模型留下的完整英文按本服修正',
  async (locale, zh) => {
    const { send, close, messages, wait, run } = fixture(5000, false, undefined, undefined, locale)
    try {
      run.mockImplementationOnce(async (_, emit) => {
        emit(
          '<t id="a">Cyclone 即将加强，提升爆发和 QoL。</t><t id="b">保留 Cyclone Mystery Alliance。</t>',
        )
        return { finishReason: 'stop', usage: null }
      })
      const items = [opening, 'Cyclone Mystery Alliance is a guild.'].map((text, i) => ({
        id: i ? 'b' : 'a',
        text,
        local: false,
        skills: ['Cyclone'],
      }))
      send({ type: 'sync', ids: ['a', 'b'], items })
      send({ type: 'start' })
      await wait('text', 'b')
      const prompt = run.mock.calls[0]?.[0][1]?.content
      expect(prompt).toContain(`段号 a：\n- Cyclone → ${zh}`)
      expect(prompt).not.toContain('段号 b：\n- Cyclone')
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'a',
          origin: 'engine',
          text: `${zh} 即将加强，提升爆发和 QoL。`,
          terms: [[zh, 'Cyclone']],
        }),
      )
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'b', text: '保留 Cyclone Mystery Alliance。' }),
      )
    } finally {
      close()
    }
  },
)

it('没有技能证据时保留弱提示，有证据后可原地修复旧缓存，不追加请求', async () => {
  const { send, close, messages, wait, run } = fixture()
  try {
    run.mockImplementationOnce(async (_, emit) => {
      emit('<t id="old">Cyclone 很快会得到加强。</t>')
      return { finishReason: 'stop', usage: null }
    })
    send({ type: 'sync', ids: ['old'], items: [{ id: 'old', local: false, text: opening }] })
    send({ type: 'start' })
    await wait('text', 'old')
    expect(run.mock.calls[0]?.[0][1]?.content).not.toContain('Cyclone →')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'old',
        text: 'Cyclone 很快会得到加强。',
        unresolved: 'Cyclone',
      }),
    )
    send({
      type: 'sync',
      ids: ['new'],
      items: [{ id: 'new', local: false, text: opening, skills: ['Cyclone'] }],
    })
    await wait('text', 'new')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'new', origin: 'cache', text: '旋风斩 很快会得到加强。' }),
    )
    expect(run).toHaveBeenCalledOnce()
  } finally {
    close()
  }
})

it('请求在途时才加载技能栏，用新证据核对原请求，不为同一句再计费', async () => {
  const { send, close, messages, wait, run, store } = fixture()
  let release = () => {}
  try {
    const get = vi.spyOn(store, 'getCached')
    run.mockImplementationOnce(async (_, emit) => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      emit('<t id="first">Cyclone 很快会得到加强。</t>')
      return { finishReason: 'stop', usage: null }
    })
    const item = { local: false, text: opening }
    send({ type: 'sync', ids: ['first'], items: [{ ...item, id: 'first' }] })
    send({ type: 'start' })
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
    get.mockClear()
    send({ type: 'sync', ids: ['late'], items: [{ ...item, id: 'late', skills: ['Cyclone'] }] })
    await vi.waitFor(() => expect(get).toHaveBeenCalled())
    release()
    await wait('text', 'late')
    expect(run).toHaveBeenCalledOnce()
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'late', text: '旋风斩 很快会得到加强。' }),
    )
  } finally {
    release()
    close()
  }
})

it('同一行内正文分主题查缓存，重新打开时只读取该主题的译文', async () => {
  const { send, close, messages, wait, run } = fixture()
  const read = (id: string, topic: string) =>
    send({
      type: 'sync',
      ids: [id],
      items: [{ id, text: 'Check the pool of 〚Blue〛.', inline: true, local: false, topic }],
    })
  try {
    run.mockImplementation(async (input, emit) => {
      const body = input[1]?.content ?? ''
      const id = body.match(/<s id="([^"]+)">/)?.[1]
      emit(`<t id="${id}">查看⟦0⟧${body.includes('"topic":"词缀池"') ? '词缀池' : '库存'}。</t>`)
      return { finishReason: 'stop', usage: null }
    })
    for (const [id, topic] of [
      ['stock', '物资库存'],
      ['mods', '词缀池'],
      ['again', '物资库存'],
    ] as const) {
      read(id, topic)
      if (id === 'stock') send({ type: 'start' })
      await wait('text', id)
    }
    expect(run).toHaveBeenCalledTimes(2)
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'mods', origin: 'engine', text: '查看〚Blue〛词缀池。' }),
    )
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'again', origin: 'cache', text: '查看〚Blue〛库存。' }),
    )
  } finally {
    close()
  }
})

it.each([
  [
    'inline-fixed',
    'Check the pool of 〚Blue〛 and 〚Red〛.',
    'Check the pool of ⟦0⟧ and ⟦1⟧.',
    ['〚Blue〛', '〚Red〛'],
    '查看〚Blue〛和〚Red〛的库存。',
  ],
  [
    'inline-v1',
    'Check the pool of 〚+0〛gear〚-0〛.',
    'Check the pool of ⟦0⟧gear⟦1⟧.',
    ['〚+0〛', '〚-0〛'],
    '查看〚+0〛装备〚-0〛的库存。',
  ],
] as const)(
  '复用 v11 的 %s 小节缓存，包含旧版固定的普通链接和单个强调',
  async (format, text, protectedText, tokens, output) => {
    const { send, close, messages, wait, store, run } = fixture()
    try {
      const topic = '物资库存'
      const hash = await cacheKey({
        text,
        protectedText,
        tokens: [...tokens],
        game: 'poe2',
        locale: 'zh-CN',
        dictHash: JSON.stringify([format, [], [], null, topic]),
        terms: [],
        provider: 'native',
        model: '',
        params: '',
        promptVersion: 'guide-v11',
      })
      await store.putCached({ hash: `mobalytics:${hash}`, text: output, issues: [] })
      send({
        type: 'sync',
        ids: ['line'],
        items: [{ id: 'line', text, local: false, inline: true, topic }],
      })
      send({ type: 'start' })
      await wait('text', 'line')
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'line', origin: 'cache', text: output }),
      )
      expect(run).not.toHaveBeenCalled()
    } finally {
      close()
    }
  },
)

it.each([
  ['Take AR/EV gear.', 'Take AR/EV gear.', [], '选择 AR/EV 装备。', true],
  ['Take AR/EV gear.', 'Take AR/EV gear.', [], '选择护甲和偏转装备。', false],
  ['Use Overseer tablets.', 'Use Overseer tablets.', [], '使用霸主石板。', true],
  ['Use Overseer tablets.', 'Use Overseer tablets.', [], '使用石板。', false],
  [
    'Pick Uncut Skill Gem Lv5.',
    'Pick Uncut Skill Gem Lv5.',
    [],
    '领取未切割的技能宝石（等级 5）。',
    true,
  ],
  [
    'Search stash for "red" OR "blue".',
    'Search stash for ⟦0⟧ ⟦1⟧ ⟦2⟧.',
    ['"red"', 'OR', '"blue"'],
    '在仓库搜索 "red" OR "blue"。',
    true,
  ],
  [
    'Search stash for "red" OR "blue".',
    'Search stash for ⟦0⟧ ⟦1⟧ ⟦2⟧.',
    ['"red"', 'OR', '"blue"'],
    '在仓库搜索 "blue" OR "red"。',
    false,
  ],
] as const)(
  '新增整块保护时仅复用完整、原序的旧缓存 %s %s %s %s',
  async (text, protectedText, tokens, output, valid) => {
    const { send, close, messages, wait, store, run } = fixture()
    try {
      const hash = await cacheKey({
        text,
        protectedText,
        tokens: [...tokens],
        game: 'poe2',
        locale: 'zh-CN',
        dictHash: JSON.stringify([null, [], [], null]),
        terms: text.includes('Overseer')
          ? [
              {
                start: 13,
                end: 20,
                entryId: 'kw:tablet',
                en: 'Tablet',
                zh: '石板',
                status: 'confirmed',
                tier: 'manual',
                kind: 'keyword',
              },
            ]
          : [],
        provider: 'native',
        model: '',
        params: '',
        promptVersion: 'guide-v12',
      })
      await store.putCached({ hash: `mobalytics:${hash}`, text: output, issues: [] })
      run.mockImplementation(async (_, emit) => {
        emit('<t id="line">选择⟦0⟧。</t>')
        return { finishReason: 'stop', usage: null }
      })
      send({ type: 'sync', ids: ['line'], items: [{ id: 'line', text, local: false }] })
      send({ type: 'start' })
      await wait('text', 'line')
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'line',
          origin: valid ? 'cache' : 'engine',
          ...(valid ? { text: output } : {}),
        }),
      )
      expect(run).toHaveBeenCalledTimes(valid ? 0 : 1)
    } finally {
      close()
    }
  },
)

it.each(['guide-v9', 'guide-v10', 'guide-v11'])(
  '普通阅读复用合格 %s 译文，主动重译优先使用新结果',
  async (promptVersion) => {
    const { send, close, messages, wait, store, run } = fixture()
    const text = 'Turn right at the gate.'
    const hash = await cacheKey({
      text,
      protectedText: text,
      tokens: [],
      game: 'poe2',
      locale: 'zh-CN',
      dictHash: JSON.stringify([null, [], [], null]),
      terms: [],
      provider: 'native',
      model: '',
      params: '',
      promptVersion,
    })
    await store.putCached({ hash: `mobalytics:${hash}`, text: '到门口右转。', issues: [] })
    const read = (id: string, force = false) =>
      send({ type: 'sync', ids: [id], items: [{ id, text, local: false }], force })
    try {
      read('old')
      send({ type: 'start' })
      await wait('text', 'old')
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'old', origin: 'cache', text: '到门口右转。' }),
      )
      expect(run).not.toHaveBeenCalled()
      read('new', true)
      await wait('text', 'new')
      read('again')
      await wait('text', 'again')
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'again', origin: 'cache', text: '先查看这一节的说明。' }),
      )
      expect(run).toHaveBeenCalledOnce()
    } finally {
      close()
    }
  },
)

it('只为当前缺失或未通过验收的段查旧版，复用合格译文，主动重译完全跳过读取', async () => {
  const { send, close, messages, wait, store, run } = fixture()
  const keys = (text: string, promptVersion: string) =>
    cacheKey({
      text,
      protectedText: text,
      tokens: [],
      game: 'poe2',
      locale: 'zh-CN',
      dictHash: JSON.stringify([null, [], [], null]),
      terms: [],
      provider: 'native',
      model: '',
      params: '',
      promptVersion,
    }).then((key) => `mobalytics:${key}`)
  const items = ['Open the door.', 'Walk through the gate.', 'Turn right.'].map((text, i) => ({
    id: String(i),
    local: false,
    text,
  }))
  const current = await Promise.all(items.map((t) => keys(t.text, 'guide-v15')))
  const legacy = await Promise.all(items.map((t) => keys(t.text, 'guide-v14')))
  const rows = new Map([
    [current[0], '开门。'],
    [current[1], '⟦0⟧'],
    [legacy[1], '穿过大门。'],
    [legacy[2], '右转。'],
  ])
  const read = vi.fn(async (hashes: string[], _refresh = true) =>
    hashes.map((hash) => {
      const text = rows.get(hash)
      return text ? { hash, text, issues: [] } : null
    }),
  )
  store.getCachedBatch = read
  const sync = (force: boolean) => send({ type: 'sync', ids: items.map((t) => t.id), items, force })
  try {
    sync(false)
    await wait('text', '2')
    expect(read.mock.calls[0]?.[0]).toEqual(current)
    const fallback = read.mock.calls[1]
    expect(fallback?.[0]).not.toContain(legacy[0])
    expect(fallback?.[0]).toEqual(expect.arrayContaining(legacy.slice(1)))
    expect(fallback?.[1]).toBe(false)
    expect(read.mock.calls[2]?.[0]).toEqual(legacy.slice(1))
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1', origin: 'cache', text: '穿过大门。' }),
    )
    expect(run).not.toHaveBeenCalled()
    read.mockClear()
    sync(true)
    send({ type: 'start' })
    await vi.waitFor(() => expect(run).toHaveBeenCalled())
    expect(read).not.toHaveBeenCalled()
  } finally {
    close()
  }
})

it('缓存核对完整名称，保留专名、网址、代码和行内控件，拒绝缺失名称的旧译文', async () => {
  const { send, close, messages, wait, store, run } = fixture()
  try {
    const literal = '〚Cyclone〛 `Cyclone` https://example.net/Cyclone example.net/Cyclone'
    const values = [
      `使用 旋风斩 和 充能挥砍，保留 Cyclone Pro、Cyclone-X、MyCyclone、${literal}`,
      '搭配 Momentum，保留 ES 和 QoL。',
      '直接用 ES 和 QoL。',
      '请使用旋风攻击。',
    ]
    Object.assign(store, {
      getCachedBatch: async (hashes: string[]) =>
        hashes.map((hash, i) => ({ hash, text: values[i], issues: [] })),
    })
    const items = [
      `Use Cyclone and Charged Slash here. ${literal}`,
      'Use Momentum for damage.',
      'Use ES and QoL.',
      'Use Cyclone for this attack.',
    ].map((text, i) => ({
      id: String(i),
      local: false,
      text,
      inline: i === 0,
      skills: ['Momentum'],
    }))
    send({ type: 'sync', ids: items.map((t) => t.id), items })
    await wait('text', '2')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({
        id: '0',
        text: `使用旋风斩和充能挥砍，保留 Cyclone Pro、Cyclone-X、MyCyclone、${literal}`,
      }),
    )
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1', text: values[1], unresolved: 'Momentum' }),
    )
    expect(messages.mock.calls.find(([m]) => m.id === '2')?.[0].unresolved).toBeUndefined()
    expect(messages).not.toHaveBeenCalledWith(expect.objectContaining({ id: '3', type: 'text' }))
    expect(run).not.toHaveBeenCalled()
  } finally {
    close()
  }
})

it('缓存批量命中时保留已还原的职业与技能，仍能划词回查原名', async () => {
  const { send, close, messages, wait, run, store } = fixture()
  try {
    const get = vi.fn(async (hashes: string[]) =>
      hashes.map((hash) => ({ hash, text: '决斗者 使用旋风斩。', issues: [] })),
    )
    Object.assign(store, { getCachedBatch: get })
    send({
      type: 'sync',
      ids: ['a', 'b'],
      items: ['a', 'b'].map((id) => ({
        id,
        text: 'This Duelist uses Cyclone for damage.',
        local: false,
      })),
    })
    await wait('text', 'a')
    await wait('text', 'b')
    expect(get).toHaveBeenCalledTimes(1)
    // 同文只读一个当前键。命中后不查询任何历史版本。
    expect(get.mock.calls[0]?.[0]).toHaveLength(1)
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'a',
        origin: 'cache',
        text: '决斗者使用旋风斩。',
        terms: [
          ['决斗者', 'Duelist'],
          ['旋风斩', 'Cyclone'],
        ],
      }),
    )
    expect(run).not.toHaveBeenCalled()
  } finally {
    close()
  }
})

it('过滤器操作按服本地显示，未核准的升华别名不猜译', async () => {
  const { labels } = await import('../src/background/labels')
  expect(labels('zh-CN')('Copy Loot Filter Code')).toBe('复制过滤器代码')
  expect(labels('zh-TW')('Download Loot Filter Config')).toBe('下載篩選器設定檔')
  expect(labels('zh-CN')('Master of Arms')).toBeUndefined()
})

it('宝石列表按类别区分同名天赋，等级不同但译名一致时可显示无等级名', async () => {
  const { send, close, messages, wait } = fixture()
  try {
    const items = [
      ['a', 'Momentum', true],
      ['b', 'Momentum', false],
      ['c', 'Living Lightning', true],
      ['d', 'Living Lightning', false],
    ].map(([id, text, gem]) => ({ id, text, gem, local: true }))
    send({ type: 'sync', ids: items.map((t) => t.id), items })
    await wait('skip', 'd')
    expect(messages).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', text: '动量' }))
    expect(messages).toHaveBeenCalledWith(expect.objectContaining({ id: 'b', type: 'skip' }))
    expect(messages).toHaveBeenCalledWith(expect.objectContaining({ id: 'c', text: '活体闪电' }))
  } finally {
    close()
  }
})

it('已确认的装备与辅助卡按类别查找，词缀只排除不适用的圣所候选', async () => {
  const { send, close, run, wait, messages } = fixture(5000, false, (s) => ({
    status: 'ambiguous',
    text: null,
    candidates: ['explicit', s === 'unknown' ? 'implicit' : 'sanctum'].map((kind, i) => ({
      term: { id: kind, source: 'test', version: '1.0', sourceId: `${kind}.stat_12` },
      path: 'source',
      text: i ? '圣所译名' : '护甲、闪避和能量护盾提高 20%',
    })),
  }))
  try {
    const armour = '20% increased Armour, Evasion and Energy Shield'
    const cases = [
      ['equipment', 'Greatsword', '双手巨剑'],
      ['support', 'Living Lightning', '活体闪电'],
      ['support', 'Support · Lineage, Physical', '辅助 · 血统、物理', 'Living Lightning'],
      ['tooltip', 'Tzamoto’s Soul Core of Ferocity', '提扎墨脱的狂暴灵核'],
      ['equipment', armour, '护甲、闪避和能量护盾提高 20%'],
      ['tooltip', armour, null],
      ['equipment', 'unknown', null],
      ['tooltip', 'Greatsword', null],
      ['tooltip', 'Living Lightning', null],
    ] as const
    const items = cases.map(([scope, text, , context], i) => ({
      scope,
      text,
      context,
      local: true,
      id: `b${i}`,
    }))
    send({ type: 'sync', ids: items.map((t) => t.id), items })
    send({ type: 'start' })
    await wait('skip', 'b8')
    for (const [i, [, , value]] of cases.entries())
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining(
          value ? { id: `b${i}`, text: value } : { id: `b${i}`, type: 'skip' },
        ),
      )
    expect(run).not.toHaveBeenCalled()
  } finally {
    close()
  }
})

it('弯撇号标题与链接、辅助卡冲突和天赋专名按类别处理，精确命中优先', async () => {
  const { send, close, run, messages, wait } = fixture()
  try {
    const cases = [
      ['support', 'Hero’s Breath I', '英雄吐息I'],
      ['support', 'Hero’s Breath', '英雄吐息'],
      ['gem-title', 'Hero’s Breath I', '英雄吐息I'],
      ['equipment', 'Falconer’s Jacket', '猎鹰夹克'],
      ['quest', 'Tawhoa’s Test', '塔霍亚的试炼'],
      ['', 'Giant’s Blood', '巨人之血'],
      ['passive-title', 'Giant’s Blood', '巨人之血'],
      ['passive-title', 'Vaal Artefacts', '瓦尔神器'],
      ['passive-title', 'Stance Breaker', '德瑞索之魂'],
      ['passive-title', 'Warbringer', '战争使者'],
      ['passive-title', 'Momentum', '动力势能'],
      ['passive-title', 'Conflicted', null],
      ['support', 'Conflicted', null],
      ['support', 'Phased Form', null],
      ['equipment', 'Briarpatch', '荆皮护靴'],
      ['gem-title', 'Briarpatch', '荆刺之缚'],
      ['gem-title', "One's Two's", '甲'],
      ['gem-title', 'One’s Two’s', '乙'],
      ['gem-title', "One’s Two's", null],
    ] as const
    const items = cases.map(([scope, text], i) => ({ scope, text, local: true, id: `q${i}` }))
    send({ type: 'sync', ids: items.map((x) => x.id), items })
    send({ type: 'start' })
    await wait('skip', `q${items.length - 1}`)
    for (const [i, [, , text]] of cases.entries())
      expect
        .soft(messages.mock.calls.find(([m]) => m.id === `q${i}`)?.[0], cases[i]?.[1])
        .toMatchObject(text ? { type: 'text', text } : { type: 'skip' })
    expect(run).not.toHaveBeenCalled()
  } finally {
    close()
  }
})

it('同名标题按类别优先，机制说明仍能翻译，类别内冲突和等级不明保留英文', async () => {
  const { send, close, run, messages, wait } = fixture()
  try {
    const cases = [
      ['gem-title', 'Sacrifice', '替代牺牲'],
      ['passive-title', 'Phased Form', '变化多端'],
      ['tooltip', 'Sacrifice', '献祭'],
      ['tooltip', 'Phased Form', '迷踪形态'],
      ['gem-title', 'Momentum', '动量'],
      ['passive-title', 'Momentum', '动力势能'],
      ['passive-title', 'Conflicted', null],
      ['support', 'Use the target’s Power.', '使用目标的强度。', 'Hero’s Breath I'],
      ['tooltip', 'Use the target’s Power.', null, 'Hero’s Breath II'],
      ['support', "Test's result.", '甲', "Two's"],
      ['support', 'Test’s result.', '乙', 'Two’s'],
      ['support', "Test's result.", null, 'Two’s'],
    ] as const
    const items = cases.map(([scope, text, , context], i) => ({
      id: `t${i}`,
      scope,
      text,
      context,
      local: true,
    }))
    send({ type: 'sync', ids: items.map((x) => x.id), items })
    send({ type: 'start' })
    await wait('skip', 't11')
    for (const [i, [, , text]] of cases.entries())
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({ id: `t${i}`, ...(text ? { text } : { type: 'skip' }) }),
      )
    expect(run).not.toHaveBeenCalled()
  } finally {
    close()
  }
})

it('繁中增益句保留四种修饰、数值区间和主语，额外条件不截断', async () => {
  const { gameDetail } = await import('../src/background/details')
  for (const [kind, expected] of [
    ['more', '增益效果提供 (10.5–15)% 更多攻擊速度'],
    ['less', '增益效果提供 (10.5–15)% 更少攻擊速度'],
    ['increased', '增益效果增加 (10.5–15)% 攻擊速度'],
    ['reduced', '增益效果減少 (10.5–15)% 攻擊速度'],
  ]) {
    const source = `Buff grants (10.5–15)% ${kind} Attack Speed`
    expect(gameDetail(source, 'zh-TW')).toBe(expected)
    expect(gameDetail(`${source} while moving`, 'zh-TW')).toBeUndefined()
  }
  expect(gameDetail('Buff grants 10% more Attack Speed', 'zh-CN')).toBe('增益使攻击速度总增 10%')
})

it('同句异译只在对应的悬停卡使用完整宝石名，保留等级、条件和标点', async () => {
  const { send, close, run, wait, messages } = fixture()
  try {
    const items = ['Brutality I', 'Pure Brutality', 'Brutality', 'Brutality I', 'Brutality I'].map(
      (context, i) => ({
        context,
        local: true,
        scope: i === 3 ? '' : 'support',
        text: i === 4 ? 'Hit hard if moving.' : 'Hit hard.',
        id: `v${i}`,
      }),
    )
    send({ type: 'sync', ids: items.map((t) => t.id), items })
    send({ type: 'start' })
    await wait('skip', 'v4')
    expect(messages).toHaveBeenCalledWith(expect.objectContaining({ id: 'v0', text: '重击。' }))
    expect(messages).toHaveBeenCalledWith(expect.objectContaining({ id: 'v1', text: '猛烈攻击。' }))
    for (const i of [2, 3, 4])
      expect(messages).toHaveBeenCalledWith(expect.objectContaining({ id: `v${i}`, type: 'skip' }))
    expect(run).not.toHaveBeenCalled()
  } finally {
    close()
  }
})

it('辅助效果保留数值、消耗、距离衰减与次数上限，不能吞掉否定或额外条件', async () => {
  const { gameDetail } = await import('../src/background/details')
  const distance =
    'Supported Skills deal 30% more Attack Damage to\nenemies within 1 metre of you, scaling down to\nno bonus at 3.5 metres or further'
  for (const locale of ['zh-CN', 'zh-TW'] as const) {
    for (const text of [
      distance,
      'Supported Skills spend 10 Rage if possible to deal 35% more Damage',
      'Supported Skills Break 70% more Armour',
      'Supported Skills deal 20% more Damage per second spent Channelling, up to 40%',
      'Sword Skills have 3% increased Area of Effect per Enemy killed Recently, up to a maximum of 30%',
      'Hits from Sand Disks created by Supported\nSkills Break 1 Armour',
      '2% of maximum Life recovered on kill while a Supported Skill is active',
      'Supported Skills deal (10.5–15.5)% more Elemental Attack damage',
    ]) {
      const zh = gameDetail(text, locale)
      expect(zh, text).toMatch(/[一-龥]/)
      expect(zh?.match(/\d+(?:\.\d+)?/g)?.sort()).toEqual(text.match(/\d+(?:\.\d+)?/g)?.sort())
      expect(gameDetail(`${text} if Stunned`, locale)).toBeUndefined()
    }
    expect(gameDetail(distance.replace('more', 'less'), locale)).toBeUndefined()
    expect(gameDetail('Supported Skills Break -70% more Armour', locale)).toBeUndefined()
  }
  expect(gameDetail('+(21—22) to all Attributes', 'zh-CN')).toBe('+(21—22) 全属性')
  expect(gameDetail('Supported Skills deal 50% less Cold and Fire Damage', 'zh-TW')).toContain(
    '更少',
  )
  expect(gameDetail('Supported Skills deal 50% less Cold and Fire Damage', 'zh-CN')).toContain(
    '总降',
  )
})

it('同一卡片的效果与本服关键词一致，区分盛怒和怒火、贫血状态和低血', async () => {
  const { gameDetail } = await import('../src/background/details')
  for (const text of [
    '(53-59)% increased Rage Effect',
    'Lose 0.1% of maximum Life per Rage per second while not losing Rage',
  ]) {
    expect(gameDetail(text, 'zh-TW')).toContain('盛怒')
    expect(gameDetail(text, 'zh-CN')).toContain('怒火')
  }
  const low = '60% increased Damage with Hits against Enemies that are on Low Life'
  expect(gameDetail(low, 'zh-TW')).toContain('貧血狀態')
  expect(gameDetail(low, 'zh-CN')).toContain('低血')
})

it('原站把辅助容量和精魂预算标题放在正文段落中，也能离线识别整行', async () => {
  const { send, close, run, wait, messages } = fixture()
  try {
    const items = ['Support Gem Capacity', 'Spirit Budget'].map((text, i) => ({
      local: false,
      text,
      id: `budget${i}`,
    }))
    send({ type: 'sync', ids: items.map((t) => t.id), items })
    send({ type: 'start' })
    await wait('text', 'budget1')
    for (const [i, text] of ['辅助宝石容量', '精魂预算'].entries())
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({ id: `budget${i}`, text, origin: 'dictionary' }),
      )
    expect(run).not.toHaveBeenCalled()
  } finally {
    close()
  }
})

it('任务奖励名称不扩散到普通控件', async () => {
  const { send, close, messages, wait, run } = fixture()
  try {
    send({
      type: 'sync',
      ids: ['b1', 'b2'],
      items: ['quest', ''].map((scope, i) => ({
        id: `b${i + 1}`,
        text: 'Medallion',
        scope,
        local: true,
      })),
    })
    await wait('text', 'b1')
    expect(messages).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1', text: '浮雕纹饰' }))
    expect(messages).not.toHaveBeenCalledWith(
      expect.objectContaining({ id: 'b2', text: '浮雕纹饰' }),
    )
    expect(run).not.toHaveBeenCalled()
  } finally {
    close()
  }
})

it('已授权跟随时只在缺译出现后初始化服务，后续自动补译且缓存命中不再发送', async () => {
  const { send, close, loadEngine, run, sync, wait } = fixture()
  try {
    send({ type: 'start' })
    sync(['b0'])
    await wait('text', 'b0')
    expect(loadEngine).not.toHaveBeenCalled()
    sync(['b1'])
    await wait('text', 'b1')
    sync(['b2', 'b3'])
    await wait('text', 'b2')
    await wait('text', 'b3')
    expect(loadEngine).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledTimes(2)
  } finally {
    close()
  }
})

it('Mobalytics 天赋旧名只在天赋和悬停中沿用当前服译名', async () => {
  const { send, close, messages, wait, run } = fixture()
  try {
    const items = ['passive', 'tooltip', ''].map((scope, i) => ({
      id: String(i),
      scope,
      local: true,
      text: 'Stance Breaker',
    }))
    send({ type: 'sync', items, ids: items.map((t) => t.id) })
    await wait('skip', '2')
    for (const id of ['0', '1'])
      expect(messages).toHaveBeenCalledWith(expect.objectContaining({ id, text: '德瑞索之魂' }))
    expect(run).not.toHaveBeenCalled()
  } finally {
    close()
  }
})

it('正文根据紧邻的技能和辅助标签修复留英文的职业与技能，保留链接和网址', async () => {
  const { send, close, messages, wait, store } = fixture()
  try {
    Object.assign(store, {
      getCachedBatch: async (hashes: string[]) =>
        hashes.map((hash, i) => ({
          hash,
          text: [
            '推荐 决斗者 旋风斩。',
            '辅助：Cyclone - 〚Momentum〛，https://example.org/Cyclone',
            'Duelist Mystery Alliance',
          ][i],
          issues: [],
        })),
    })
    const items = [
      'Why Duelist Cyclone works',
      'Supports: Cyclone - 〚Momentum〛',
      'Duelist Mystery Alliance',
    ].map((text, i) => ({ text, id: String(i), local: false, inline: i === 1 }))
    send({ type: 'sync', items, ids: items.map((t) => t.id) })
    await wait('text', '0')
    for (const [id, text] of [
      ['0', '推荐决斗者旋风斩。'],
      ['1', '辅助：旋风斩 - 〚Momentum〛，https://example.org/Cyclone'],
      ['2', 'Duelist Mystery Alliance'],
    ])
      expect(messages).toHaveBeenCalledWith(expect.objectContaining({ id, text }))
  } finally {
    close()
  }
})

it('升级技能详情保留换行、范围和触发条件，不能套用到近似效果', async () => {
  const { gameDetail } = await import('../src/background/details')
  expect(gameDetail('(6-42)% increased Stun Threshold while Channelling', 'zh-CN')).toBe(
    '持续吟唱时晕眩阈值提高 (6-42)%',
  )
  expect(
    gameDetail(
      'Empowers one Attack per 10 enemy Power in\nrange, counting up to 50 Power',
      'zh-CN',
    ),
  ).toContain('最多计算 50')
  expect(gameDetail('Blinds Unique monsters within 8 metre radius', 'zh-TW')).toContain('8 公尺')
  expect(gameDetail('Warcry radius is 4 metres while moving', 'zh-CN')).toBeUndefined()
  expect(
    gameDetail(
      'Ignites as though dealing +(0-5)% of\nOverkill damage as unscalable Fire damage',
      'zh-CN',
    ),
  ).toContain('+(0-5)%')
  expect(gameDetail('Shades have (25-1747) maximum Life', 'zh-TW')).toContain('(25-1747)')
})

it('战斗传统选项只在原天赋链接后校正美式拼法，保留原占位符', async () => {
  const { send, close, messages, wait, run } = fixture()
  try {
    const items = ['〚Traditions of Combat〛 - Vaal Artifacts', '〚Other〛 - Vaal Artifacts'].map(
      (text, i) => ({ text, id: String(i), local: false, inline: 'fixed' }),
    )
    send({ type: 'sync', items, ids: items.map((t) => t.id) })
    await wait('text', '0')
    expect(messages).toHaveBeenCalledWith(
      expect.objectContaining({ id: '0', text: '〚Traditions of Combat〛 - 瓦尔神器' }),
    )
    expect(messages).not.toHaveBeenCalledWith(
      expect.objectContaining({ id: '1', origin: 'dictionary' }),
    )
    expect(run).not.toHaveBeenCalled()
  } finally {
    close()
  }
})

it('用户停止只收完已发批次，报告实际发送的段落并让排队段落保持未发送', async () => {
  const { send, close, messages, run, wait } = fixture()
  let release = () => {}
  try {
    run.mockImplementationOnce(async (_, emit) => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      emit('<t id="q0">收到最后一段。</t>')
      return { finishReason: 'stop', usage: null }
    })
    send({ type: 'sync', ids: paragraphs.map((p) => p.id), items: paragraphs })
    send({ type: 'rank', visible: ['q0'], ids: ['q0'], foreground: true })
    send({ type: 'start' })
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
    send({ type: 'stop', settle: true })
    expect(messages).toHaveBeenCalledWith(expect.objectContaining({ type: 'request', ids: ['q0'] }))
    expect(messages).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'halt' }))
    release()
    await wait('text', 'q0')
    await vi.waitFor(() =>
      expect(messages).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'halt',
          error: '已停止',
          unsent: expect.arrayContaining(['q1', 'q8']),
        }),
      ),
    )
    expect(run).toHaveBeenCalledOnce()
  } finally {
    release()
    close()
  }
})

it('暂停换章再展开同文时仍可收到已发的结果，不用继续或再次发送', async () => {
  const f = fixture()
  let release = () => {}
  try {
    f.run.mockImplementationOnce(async (_, emit) => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      emit('<t id="b1">原已付费的译文。</t>')
      return { finishReason: 'stop', usage: null }
    })
    f.sync(['b1'])
    f.send({ type: 'start' })
    await vi.waitFor(() => expect(f.run).toHaveBeenCalledOnce())
    const lookup = vi.spyOn(f.store, 'getCached')
    f.send({ type: 'pause', hold: true })
    f.sync([])
    f.send({
      type: 'sync',
      ids: ['b3'],
      items: [{ id: 'b3', local: false, text: 'Read the first paragraph carefully.' }],
    })
    await vi.waitFor(() => expect(lookup).toHaveBeenCalled())
    release()
    await f.wait('text', 'b3')
    expect(f.run).toHaveBeenCalledOnce()
  } finally {
    release()
    f.close()
  }
})
