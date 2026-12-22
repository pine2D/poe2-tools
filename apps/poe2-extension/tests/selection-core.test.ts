import type { GuideBlock, GuideDictionary } from '@poe2-tools/guide-core'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_PREFS } from '../src/guide/prefs'
import type { EngineHandle } from '../src/guide/runtime'
import { translateSelection } from '../src/guide/selection'
import { createMemoryStore } from '../src/guide/store/memory'
import { captureSelection } from '../src/selection/capture'
import {
  combineSelection,
  MAX_SELECTION_CHARS,
  parseSelectionRequest,
  selectionDocument,
} from '../src/selection/protocol'

const block: GuideBlock = { id: 'b0', kind: 'paragraph', text: 'Keep moving through this area.' }
const dictionary: GuideDictionary = {
  schemaVersion: 1,
  locale: 'zh-CN',
  hash: 'd1',
  entries: [],
  abbreviations: [],
}
function deps() {
  const run = vi.fn<EngineHandle['runner']['run']>(async (_messages, onText) => {
    onText('<t id="b0">继续穿过这片区域。</t>')
    return { finishReason: 'stop', usage: { prompt: 20, completion: 10 } }
  })
  return {
    dictionary: async () => dictionary,
    stats: {
      hash: 's1',
      ruleVersion: '1',
      resolve: (text: string) =>
        text === '+80 to maximum Life'
          ? { status: 'translated' as const, text: '+80 生命上限', candidates: [] }
          : { status: 'unmatched' as const, text: null, candidates: [] },
    },
    store: createMemoryStore({ capacityBytes: 1e6, now: () => 1 }),
    prefs: async () => DEFAULT_PREFS,
    engine: async (): Promise<EngineHandle> => ({
      runner: { run },
      provider: 'test',
      model: 'm',
      params: '',
      costText: () => '本地测试',
    }),
    random: () => 'nonce',
    run,
  }
}

describe('划词范围与消息边界', () => {
  it('跨段合并保留保护范围偏移；不携带邻段语境或网页地址', () => {
    const merged = combineSelection([
      {
        id: 'x',
        kind: 'paragraph',
        text: 'Use Arc',
        entities: [[4, 7]],
        context: { headingIds: ['secret'] },
      },
      { id: 'y', kind: 'verbatim', text: 'https://example.com/path' },
    ])
    expect(merged).toMatchObject({
      id: 'b0',
      text: 'Use Arc\n\nhttps://example.com/path',
      entities: [[4, 7]],
      verbatim: [[9, 33]],
    })
    expect(merged?.context).toBeUndefined()
    if (!merged) throw new Error('expected merged selection block')
    expect(selectionDocument(merged).source.url).toBe('https://selection.invalid/')
  })
  it('拒绝截断、超长、无效保护范围与不可控请求字段', () => {
    expect(combineSelection([{ ...block, truncated: true }])).toBeNull()
    expect(combineSelection([{ ...block, text: 'a'.repeat(MAX_SELECTION_CHARS + 1) }])).toBeNull()
    expect(
      parseSelectionRequest({
        type: 'translate',
        id: 'abc',
        block: { ...block, entities: [[0, 9999]] },
      }),
    ).toBeNull()
    expect(
      parseSelectionRequest({ type: 'translate', id: 'abc', block, apiKey: 'not-allowed' }),
    ).toBeNull()
    expect(parseSelectionRequest({ type: 'translate', id: 'abc', block })).toMatchObject({
      id: 'abc',
      block,
    })
  })
  it('只读用户范围，剔除隐藏文字并保留代码；输入与编辑器不读', () => {
    document.body.innerHTML =
      '<p>Outside <b>Use Arc</b><span hidden>private</span> with <code>Ctrl+C</code> carefully.</p>'
    const range = document.createRange()
    const bFirst = document.querySelector('b')?.firstChild
    const pEl = document.querySelector('p')
    const pLast = pEl?.lastChild
    if (!bFirst || !pEl || !pLast) throw new Error('expected test DOM nodes')
    range.setStart(bFirst, 0)
    range.setEnd(pLast, 0)
    const loc = { href: 'https://example.com/a', hostname: 'example.com', pathname: '/a' }
    const selected = captureSelection(document, loc, range)
    expect(selected?.text).toBe('Use Arc with Ctrl+C')
    expect(selected?.verbatim?.length).toBe(1)
    pEl.setAttribute('contenteditable', 'true')
    expect(captureSelection(document, loc, range)).toBeNull()
    document.body.innerHTML =
      '<div><p>Public text</p><div contenteditable="">secret draft</div></div>'
    const wrapper = document.body.firstChild
    if (!wrapper) throw new Error('expected contenteditable wrapper')
    range.selectNodeContents(wrapper)
    expect(captureSelection(document, loc, range)).toBeNull()
  })
})

describe('划词复用完整接纳管线', () => {
  it('选中即查只读一次缓存，未命中不生成请求，明确翻译也只查一次', async () => {
    const d = deps()
    const read = vi.spyOn(d.store, 'getCached')
    const random = vi.spyOn(d, 'random')
    const signal = new AbortController().signal
    await translateSelection(block, d, signal, 'lookup')
    expect(read).toHaveBeenCalledOnce()
    expect(random).not.toHaveBeenCalled()
    expect(d.run).not.toHaveBeenCalled()
    read.mockClear()
    expect(await translateSelection(block, d, signal)).toMatchObject({
      ok: true,
      origin: 'engine',
      usage: expect.stringContaining('20+10 tokens'),
    })
    expect(read).toHaveBeenCalledOnce()
    expect(random).toHaveBeenCalledOnce()
  })

  it('流中已经闭合的译段仍等待正常结束，截断和断流都不保存', async () => {
    const d = deps()
    const signal = new AbortController().signal
    for (const finish of ['length', 'disconnect']) {
      d.run.mockImplementationOnce(async (_, emit) => {
        emit('<t id="b0">继续穿过这片区域。</t>')
        if (finish === 'disconnect') throw Error('断流')
        return { finishReason: finish, usage: null }
      })
      expect(await translateSelection(block, d, signal)).toMatchObject({ ok: false })
      expect(await d.store.usage()).toBe(0)
    }
    expect(d.run).toHaveBeenCalledTimes(2)
  })

  it('划词不回放旧词库的缓存，新译文只在服务参数一致时复用', async () => {
    const d = deps()
    // 0.15.15 对本文件中 block、词典和服务生成的真实缓存键。
    await d.store.putCached({
      hash: '6beb6aef9af055315154869a0a3b46bcf1dca8f9c7becd6c5af724ead0ce0ff1',
      text: '继续穿过这片区域。',
      issues: [],
    })
    const signal = new AbortController().signal
    const next = { ...d, engine: async () => ({ ...(await d.engine()), params: 'changed' }) }
    expect(await translateSelection(block, d, signal, 'lookup')).toMatchObject({
      ok: false,
      needsAction: true,
    })
    expect(d.run).not.toHaveBeenCalled()
    expect(await translateSelection(block, d, signal)).toMatchObject({ ok: true, origin: 'engine' })
    expect(await translateSelection(block, next, signal, 'lookup')).toMatchObject({
      ok: false,
      needsAction: true,
    })
    expect(await translateSelection(block, d, signal, 'lookup')).toMatchObject({
      ok: true,
      origin: 'cache',
    })
    expect(d.run).toHaveBeenCalledOnce()
  })
  it('完整选名本地查词，缺阶保留英文。只有主动解释才发送选中名称，结果不进入译文缓存', async () => {
    const d = deps()
    const signal = new AbortController().signal
    const dict: GuideDictionary = {
      ...dictionary,
      locale: 'zh-TW',
      entries: [
        { id: 'r', en: 'Remnant Potency', zh: '痕跡強度', kind: 'gem', tier: 'gray' },
        { id: 'c', en: 'Cyclone', zh: '旋風斬', kind: 'gem', tier: 'gray' },
      ],
      readerNames: [['quest:The Azak Bog', '阿札克泥沼']],
      originalNames: ['Contagion!', '...and I Shall Rage', '[Jewel] Socket'],
    }
    d.dictionary = async () => dict
    for (const [text, zh] of [
      ['Cyclone', '旋風斬'],
      ['The Azak Bog', '阿札克泥沼'],
    ] as const)
      expect(await translateSelection({ ...block, text }, d, signal, 'lookup')).toMatchObject({
        ok: true,
        origin: 'dictionary',
        text: zh,
      })
    const name = { ...block, text: 'Remnant Potency III' }
    const marked: GuideBlock = { ...block, text: 'Veyrith Nox', entities: [[0, 11]] }
    for (const selected of [
      name,
      marked,
      ...(dict.originalNames ?? []).map((text) => ({ ...block, text })),
    ])
      expect(await translateSelection(selected, d, signal)).toMatchObject({
        ok: true,
        origin: 'preserved',
        text: selected.text,
        explainable: true,
      })
    expect(d.run).not.toHaveBeenCalled()
    d.run.mockImplementation(async (_, emit) => {
      emit('可能與殘留物有關，無法確認效果。')
      return { finishReason: 'stop', usage: null }
    })
    const result = await translateSelection(name, d, signal, 'explain')
    expect(result).toMatchObject({
      ok: true,
      origin: 'explanation',
      text: '可能與殘留物有關，無法確認效果。',
    })
    expect(d.run.mock.calls[0]?.[0][0]?.content).toContain('繁體中文')
    expect(d.run.mock.calls[0]?.[0][1]?.content).toBe(name.text)
    expect(await d.store.usage()).toBe(0)
    expect(await translateSelection(name, d, signal, 'lookup')).toMatchObject({
      ok: true,
      text: name.text,
      origin: 'preserved',
    })
    expect(d.run).toHaveBeenCalledOnce()
  })
  it('解释不可绕过禁发范围、用量上限或取消', async () => {
    const d = deps()
    const abort = new AbortController()
    const name: GuideBlock = { ...block, text: 'Veyrith Nox', entities: [[0, 11]] }
    const unsafe: GuideBlock[] = [
      block,
      { ...name, kind: 'verbatim' },
      { ...name, verbatim: [[0, 7]] },
    ]
    for (const b of unsafe) {
      expect((await translateSelection(b, d, abort.signal, 'explain')).ok).toBe(false)
    }
    expect(
      (
        await translateSelection(
          name,
          { ...d, prefs: async () => ({ ...DEFAULT_PREFS, charLimit: 5 }) },
          abort.signal,
          'explain',
        )
      ).ok,
    ).toBe(false)
    abort.abort()
    expect((await translateSelection(name, d, abort.signal, 'explain')).ok).toBe(false)
    expect(d.run).not.toHaveBeenCalled()
  })
  it('普通标题和单词保留翻译入口，词典别名直接本地查到', async () => {
    const d = deps()
    d.dictionary = async () => ({
      ...dictionary,
      entries: [
        {
          id: 'b',
          en: 'Body Armour',
          aliasesEn: ['Body Armor'],
          zh: '胸甲',
          kind: 'keyword',
          tier: 'manual',
        },
      ],
    })
    const signal = new AbortController().signal
    expect(
      await translateSelection({ ...block, text: 'Body Armor' }, d, signal, 'lookup'),
    ).toMatchObject({ ok: true, origin: 'dictionary', text: '胸甲' })
    for (const text of ['Build Overview', 'Hello']) {
      expect(await translateSelection({ ...block, text }, d, signal, 'lookup')).toMatchObject({
        ok: false,
        needsAction: true,
      })
      expect(await translateSelection({ ...block, text }, d, signal, 'explain')).toMatchObject({
        ok: false,
      })
      expect(await translateSelection({ ...block, text }, d, signal)).toMatchObject({
        ok: true,
        origin: 'engine',
      })
    }
    expect(d.run).toHaveBeenCalledTimes(2)
  })
  it('只选名称可解释，选中带动作的短句仍翻译叙述，部分匹配不拆译', async () => {
    const d = deps()
    d.dictionary = async () => ({
      ...dictionary,
      entries: [
        { id: 'c', en: 'Cyclone', zh: '旋风斩', kind: 'gem', tier: 'gray' },
        { id: 's', en: 'Charged Slash', zh: '充能挥砍', kind: 'gem', tier: 'gray' },
      ],
    })
    d.run.mockImplementation(async (_messages, emit) => {
      emit('<t id="b0">使用⟦0⟧</t>')
      return { finishReason: 'stop', usage: null }
    })
    const signal = new AbortController().signal
    for (const [text, zh] of [
      ['Use Cyclone', '使用旋风斩'],
      ['Use Cyclone Pro', '使用Cyclone Pro'],
      ['Use charged slash', '使用充能挥砍'],
    ] as const) {
      expect(await translateSelection({ ...block, text }, d, signal, 'explain')).toMatchObject({
        ok: false,
      })
      expect(await translateSelection({ ...block, text }, d, signal)).toMatchObject({
        ok: true,
        text: zh,
        origin: 'engine',
      })
    }
    expect(d.run).toHaveBeenCalledTimes(3)
  })
  it('共享缓存，第二次不调用模型；词缀零请求', async () => {
    const d = deps()
    const first = await translateSelection(block, d, new AbortController().signal)
    expect(first).toMatchObject({ ok: true, text: '继续穿过这片区域。', origin: 'engine' })
    expect(await translateSelection(block, d, new AbortController().signal)).toMatchObject({
      ok: true,
      origin: 'cache',
    })
    expect(
      await translateSelection(
        { ...block, kind: 'modline', text: '+80 to maximum Life' },
        d,
        new AbortController().signal,
      ),
    ).toMatchObject({ ok: true, origin: 'dictionary', text: '+80 生命上限' })
    expect(d.run).toHaveBeenCalledTimes(1)
  })
  it('无 Key、超偏好上限与不合格协议都明确失败，不自动重试', async () => {
    const d = deps()
    expect(
      await translateSelection(
        block,
        { ...d, engine: async () => null },
        new AbortController().signal,
      ),
    ).toMatchObject({ ok: false })
    expect(d.run).not.toHaveBeenCalled()
    expect(
      await translateSelection(
        { ...block, text: 'Keep moving. '.repeat(100) },
        { ...d, prefs: async () => ({ ...DEFAULT_PREFS, charLimit: 1000 }) },
        new AbortController().signal,
      ),
    ).toMatchObject({ ok: false })
    expect(d.run).not.toHaveBeenCalled()
    d.run.mockImplementation(async (_, onText) => {
      onText('裸文本不能接纳')
      return { finishReason: 'stop', usage: null }
    })
    expect(await translateSelection(block, d, new AbortController().signal)).toMatchObject({
      ok: false,
    })
    expect(d.run).toHaveBeenCalledTimes(1)
    expect(await d.store.usage()).toBe(0)
  })
  it('取消后晚到的输出既不显示也不进入缓存', async () => {
    const d = deps()
    let release!: () => void
    d.run.mockImplementation(async (_, onText) => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      onText('<t id="b0">继续穿过这片区域。</t>')
      return { finishReason: 'stop', usage: null }
    })
    const c = new AbortController()
    const result = translateSelection(block, d, c.signal)
    await vi.waitFor(() => expect(release).toBeTypeOf('function'))
    c.abort()
    release()
    expect(await result).toMatchObject({ ok: false, message: '已取消翻译。' })
    expect(await d.store.usage()).toBe(0)
  })
})

it('混合 br 与多个段落的已知词缀仍全部本地翻译，零请求', async () => {
  document.body.innerHTML =
    '<main><p>+80 to maximum Life<br>+80 to maximum Mana</p><p>+30% to Fire Resistance</p></main>'
  const range = document.createRange()
  range.selectNodeContents(document.querySelector('main') as HTMLElement)
  const b = captureSelection(
    document,
    { href: 'https://example.com/', hostname: 'example.com', pathname: '/' },
    range,
  )
  if (!b) throw Error('应能取得三行选区')
  const known = new Map([
    ['+80 to maximum Life', '+80 生命上限'],
    ['+80 to maximum Mana', '+80 魔力上限'],
    ['+30% to Fire Resistance', '+30% 火焰抗性'],
  ])
  const d = deps()
  const result = await translateSelection(
    b,
    {
      ...d,
      stats: {
        ...d.stats,
        resolve: (text) => ({
          status: known.has(text) ? 'translated' : 'unmatched',
          text: known.get(text) ?? null,
          candidates: [],
        }),
      },
    },
    new AbortController().signal,
  )
  expect(result).toMatchObject({
    ok: true,
    origin: 'dictionary',
    text: '+80 生命上限\n+80 魔力上限\n+30% 火焰抗性',
  })
  expect(d.run).not.toHaveBeenCalled()
})
it('完全透明文字不发送，选择透明祖先内的文本也不发送', () => {
  document.body.innerHTML =
    '<style>.invisible { opacity: 0 }</style><p>Read <span class="invisible">private invisible text</span> instructions.</p>'
  const range = document.createRange()
  range.selectNodeContents(document.querySelector('p') as HTMLElement)
  const loc = { href: 'https://example.com/', hostname: 'example.com', pathname: '/' }
  expect(captureSelection(document, loc, range)?.text).toBe('Read instructions.')
  range.selectNodeContents(document.querySelector('span') as HTMLElement)
  expect(captureSelection(document, loc, range)).toBeNull()
})

it('多个逐字代码块保留尾部换行与类型，不产生模型请求', async () => {
  const b = combineSelection([
    { id: 'a', kind: 'verbatim', text: 'Ctrl+C\n' },
    { id: 'b', kind: 'verbatim', text: 'Ctrl+V\n' },
  ])
  if (!b) throw Error('应能保留代码')
  expect(parseSelectionRequest({ type: 'translate', id: 'r1', block: b })).not.toBeNull()
  const d = deps()
  expect(await translateSelection(b, d, new AbortController().signal)).toMatchObject({
    ok: true,
    origin: 'preserved',
    text: b.text,
  })
  expect(d.run).not.toHaveBeenCalled()
})

it('气泡结果携带术语映射，缓存命中也重新计算标注', async () => {
  const d = deps()
  const withTerm = { ...block, text: 'Use Contagion to clear the area.' }
  d.dictionary = async () => ({
    ...dictionary,
    entries: [{ id: 'gem:C', en: 'Contagion', zh: '瘟疫', kind: 'gem', tier: 'primary' }],
  })
  d.run.mockImplementation(async (messages, onText) => {
    expect(messages[1]?.content).toContain('Use ⟦0⟧ to clear the area.')
    onText('<t id="b0">使用⟦0⟧清理区域。</t>')
    return { finishReason: 'stop', usage: null }
  })
  const first = await translateSelection(withTerm, d, new AbortController().signal)
  expect(first).toMatchObject({
    ok: true,
    terms: [{ start: 2, end: 4, zh: '瘟疫', en: 'Contagion' }],
  })
  const cached = await translateSelection(withTerm, d, new AbortController().signal)
  expect(cached).toMatchObject({
    ok: true,
    origin: 'cache',
    terms: [{ start: 2, end: 4, zh: '瘟疫', en: 'Contagion' }],
  })
  expect(d.run).toHaveBeenCalledTimes(1)
})
it('选中即查只能使用本地数据，不启动模型；显式翻译后可复用缓存', async () => {
  const d = deps()
  const signal = new AbortController().signal
  expect(await translateSelection(block, d, signal, 'lookup')).toMatchObject({
    ok: false,
    needsAction: true,
  })
  expect(d.run).not.toHaveBeenCalled()
  await translateSelection(block, d, signal)
  expect(await translateSelection(block, d, signal, 'lookup')).toMatchObject({
    ok: true,
    origin: 'cache',
  })
  expect(d.run).toHaveBeenCalledTimes(1)
})
it('只有带收件方的翻译和解释可携带用户勾选的免确认', () => {
  const request = {
    type: 'translate',
    id: 'r1',
    block: { id: 'b0', kind: 'paragraph', text: 'An example.' },
    remember: true,
  }
  expect(parseSelectionRequest(request)).toBeNull()
  expect(parseSelectionRequest({ ...request, type: 'lookup', target: 'a' })).toBeNull()
  expect(parseSelectionRequest({ ...request, target: 'a' })).toMatchObject({
    remember: true,
    target: 'a',
  })
})
