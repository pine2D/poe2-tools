import { describe, expect, it, vi } from 'vitest'
import { resolveConfig, type SettingsValues } from '../src/guide/config'
import { DEFAULT_PREFS, prefsFrom } from '../src/guide/prefs'
import { guideEngine } from '../src/guide/runtime'
import { createMemoryStore } from '../src/guide/store/memory'

const deepseek: SettingsValues = {
  provider: 'deepseek',
  baseUrl: '',
  model: '',
  apiKey: 'sk-1',
  extraBody: '',
  confirmOrigin: false,
}
const custom: SettingsValues = {
  provider: 'custom',
  baseUrl: 'https://a.example/v1',
  model: 'm',
  apiKey: 'k',
  extraBody: '{"top_p":0.9}',
  confirmOrigin: true,
}
const saved = {
  provider: 'custom' as const,
  baseUrl: 'https://a.example/v1',
  origin: 'https://a.example',
  model: 'm',
  apiKey: 'old',
}

it('新用户单篇默认四万字符，保留已保存的两万及自定义限额', () => {
  expect(prefsFrom(undefined).charLimit).toBe(40000)
  expect(prefsFrom({ charLimit: 20000 }).charLimit).toBe(20000)
  expect(prefsFrom({ charLimit: 7654 }).charLimit).toBe(7654)
})

describe('resolveConfig', () => {
  it.each([
    { model: 'override' },
    { messages: [] },
    { stream: 'true' },
    { max_tokens: 512, max_completion_tokens: 256 },
  ])('保存前拦截互斥参数或改写请求的字段 %j', (extra) => {
    expect(resolveConfig({ ...custom, extraBody: JSON.stringify(extra) }, null, [])).toMatchObject({
      ok: false,
    })
  })
  it('请求与复用依据同一份最终参数，允许关闭流式、移除默认值和更换输出上限字段', async () => {
    const store = createMemoryStore({ capacityBytes: 1e6, now: () => 1 })
    await store.putKey({ ...saved, apiKey: 'only-in-header' })
    const load = (extra: Record<string, unknown>, path = '/v1') =>
      guideEngine(
        {
          ...DEFAULT_PREFS,
          provider: 'custom',
          confirmedOrigins: [saved.origin],
          customBaseUrl: saved.origin + path,
          customModel: 'm',
          extraBody: JSON.stringify(extra),
        },
        store,
      )
    const extra = {
      stream: false,
      max_completion_tokens: 512,
      temperature: null,
      extra_body: { x: null },
    }
    const e = await load(extra)
    if (!e) throw Error('未能初始化模型')
    const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ choices: [{ message: { content: '译文' } }] }),
    )
    vi.stubGlobal('fetch', fetchImpl)
    try {
      const messages = [{ role: 'user' as const, content: 'test' }]
      await e.runner.run(messages, vi.fn(), new AbortController().signal)
      expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1].body))).toEqual({
        messages,
        model: 'm',
        stream: false,
        max_completion_tokens: 512,
        extra_body: { x: null },
      })
      expect(e.params).not.toContain('only-in-header')
      expect(e.outputLimit).toBe(512)
      expect(
        (
          await load(
            {
              extra_body: { x: null },
              max_tokens: null,
              temperature: null,
              max_completion_tokens: 512,
              stream: false,
            },
            '/v1/chat/completions',
          )
        )?.params,
      ).toBe(e.params)
      expect((await load(extra, '/other'))?.params).not.toBe(e.params)
      const routed = await load(extra, '/v1?route=small')
      expect(routed?.params).not.toBe(e.params)
      expect(routed?.params).not.toContain('route=small')
      expect(routed?.params).toBe((await load(extra, '/v1/chat/completions?route=small'))?.params)
      expect((await load({ ...extra, stream: true }))?.params).not.toBe(e.params)
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('DeepSeek 用固定地址与模型', () => {
    const r = resolveConfig(deepseek, null, [])
    expect(r.ok && r.config).toEqual({
      provider: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      apiKey: 'sk-1',
    })
  })
  it('自定义接口校验地址、模型与额外参数', () => {
    expect(resolveConfig({ ...custom, baseUrl: 'http://a.example' }, null, []).ok).toBe(false)
    expect(resolveConfig({ ...custom, model: ' ' }, null, []).ok).toBe(false)
    expect(resolveConfig({ ...custom, extraBody: '[1]' }, null, []).ok).toBe(false)
    const r = resolveConfig(custom, null, [])
    expect(r.ok && r.config.extraBody).toEqual({ top_p: 0.9 })
  })
  it('首次使用某个自定义地址必须勾选确认', () => {
    expect(resolveConfig({ ...custom, confirmOrigin: false }, null, [])).toEqual({
      ok: false,
      error: '首次使用这个地址，请勾选确认发送。',
    })
    expect(resolveConfig({ ...custom, confirmOrigin: false }, null, ['https://a.example']).ok).toBe(
      true,
    )
  })
  it('Key 留空时沿用同一来源的旧 Key；换了域名必须重填', () => {
    const same = resolveConfig({ ...custom, apiKey: '', baseUrl: 'https://a.example/v2' }, saved, [
      'https://a.example',
    ])
    expect(same.ok && same.config.apiKey).toBe('old')
    expect(
      resolveConfig({ ...custom, apiKey: '', baseUrl: 'https://b.example/v1' }, saved, [
        'https://b.example',
      ]),
    ).toEqual({ ok: false, error: '请填写 Key。' })
  })
})
