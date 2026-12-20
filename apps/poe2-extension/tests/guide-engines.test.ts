// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import {
  classifyStatus,
  EngineError,
  endpoint,
  requestParams,
  streamChat,
} from '../src/guide/engines/openai'
import { DEEPSEEK, deepseekPeak, estimateCost } from '../src/guide/engines/presets'
import { withRetry } from '../src/guide/engines/retry'
import { testService } from '../src/guide/settings'

const sse = (events: string[]) =>
  new Response(
    new ReadableStream({
      start(c) {
        for (const e of events) c.enqueue(new TextEncoder().encode(e))
        c.close()
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  )
const cfg = { ...DEEPSEEK, apiKey: 'sk-secret-123456' }
const msgs = [{ role: 'user' as const, content: 'hi' }]

it.each([
  ['<s id="b1">火焰伤害</s>', 'stop', 'ok'],
  ['<s id="b1">火焰傷害</t>', 'stop', 'ok'],
  ['<s id="b1">Fire Damage</s>', 'stop', 'translation-format'],
  ['<t id="b1">译文</t>', 'stop', 'translation-format'],
  ['<t id="b1">火焰伤害</t>', 'length', 'output-limit'],
])('连接测试复用正文分段检查，失败也只发一次 %#', async (content, finish, expected) => {
  const fetch = vi.fn(async () =>
    Response.json({ choices: [{ message: { content }, finish_reason: finish }] }),
  )
  vi.stubGlobal('fetch', fetch)
  try {
    const test = testService(
      { ...cfg, provider: 'custom', baseUrl: 'https://example.invalid' },
      new AbortController().signal,
    )
    if (expected === 'ok') await expect(test).resolves.toBe('连接正常。')
    else await expect(test).rejects.toMatchObject({ kind: expected })
    expect(fetch).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
  }
})
const okEvent = 'data: {"choices":[{"delta":{"content":"译文"}}]}\n\n'

describe('endpoint', () => {
  it('按路径补全自定义网关地址，保留路由查询参数', () => {
    const result = 'https://x.example/v1/chat/completions?route=small'
    expect(endpoint('https://x.example/v1/?route=small#ignored')).toBe(result)
    expect(endpoint(result)).toBe(result)
  })
  it('补全或保留 /chat/completions', () => {
    expect(endpoint('https://api.deepseek.com')).toBe('https://api.deepseek.com/chat/completions')
    expect(endpoint('https://x.example/v1/')).toBe('https://x.example/v1/chat/completions')
    expect(endpoint('https://x.example/v1/chat/completions')).toBe(
      'https://x.example/v1/chat/completions',
    )
  })
})

describe('streamChat', () => {
  it.each(['json', 'sse'])('%s 明确达到输出上限时区分空正文、拒答和格式错误', async (format) => {
    const onText = vi.fn()
    const read = (content: unknown, finish: string, refusal?: string) =>
      streamChat(cfg, msgs, {
        signal: new AbortController().signal,
        onText,
        fetchImpl: async () => {
          const data = {
            choices: [
              {
                [format === 'json' ? 'message' : 'delta']: {
                  content,
                  refusal,
                  reasoning_content: '不可显示',
                },
                finish_reason: finish,
              },
            ],
          }
          return format === 'json'
            ? Response.json(data)
            : sse([`data: ${JSON.stringify(data)}\n\ndata: [DONE]\n\n`])
        },
      })
    await expect(read(null, 'length')).rejects.toMatchObject({
      kind: 'output-limit',
      message: expect.stringContaining('输出上限'),
    })
    await expect(read('', 'stop')).rejects.toMatchObject({ kind: 'empty' })
    await expect(read(null, 'length', 'refusal')).rejects.toMatchObject({ kind: 'refused' })
    await expect(read(['bad'], 'length')).rejects.toMatchObject({ kind: 'bad-request' })
    expect(onText).not.toHaveBeenCalled()
  })
  it.each(
    [null, ['不要'], { choices: 'bad' }, { choices: [{ delta: { content: ['不要'] } }] }].map(
      (broken) => ({ broken }),
    ),
  )('不跨过损坏的正文事件继续拼接 %#', async ({ broken }) => {
    const onText = vi.fn()
    await expect(
      streamChat(cfg, msgs, {
        signal: new AbortController().signal,
        onText,
        fetchImpl: async () =>
          sse([okEvent, `data: ${JSON.stringify(broken)}\n\n`, okEvent, 'data: [DONE]\n\n']),
      }),
    ).rejects.toMatchObject({ kind: 'bad-request' })
    expect(onText).toHaveBeenCalledTimes(1)
  })
  it.each([
    () => Response.json({ candidates: [{ content: '意外格式' }] }),
    () => Response.json(null),
    () => Response.json({ choices: [{ message: { content: '   ' } }] }),
    () => Response.json({ error: { message: 'sensitive-provider-message' } }),
    () => sse(['data: {"choices":[{"delta":{"reasoning_content":"推理"}}]}\n\ndata: [DONE]\n\n']),
    () => sse(['data: [DONE]\n\n']),
    () => sse(['data: {"error":{"message":"sensitive-provider-message"}}\n\n']),
  ])('不兼容的成功响应转为不可自动重试的错误 %#', async (response) => {
    await expect(
      streamChat(cfg, msgs, {
        signal: new AbortController().signal,
        onText: vi.fn(),
        fetchImpl: async () => response(),
      }),
    ).rejects.toMatchObject({
      kind: 'bad-request',
      message: expect.not.stringContaining('sensitive-provider-message'),
    })
  })
  it('按需删除自定义服务的两个默认字段，保留零值参数', async () => {
    let body: Record<string, unknown> = {}
    await streamChat(
      {
        ...cfg,
        provider: 'custom',
        baseUrl: 'https://third.example',
        extraBody: { temperature: 0, max_tokens: null, stream: null },
      },
      msgs,
      {
        signal: new AbortController().signal,
        onText: vi.fn(),
        fetchImpl: async (_, init) => {
          body = JSON.parse(String(init?.body))
          return Response.json({ choices: [{ message: { content: '译文' } }] })
        },
      },
    )
    expect(body).toEqual({ model: cfg.model, messages: msgs, temperature: 0 })
  })
  it('Gemini 兼容流跨字节、跨行返回时，结束前就能显示正文', async () => {
    const onText = vi.fn()
    let stream!: ReadableStreamDefaultController<Uint8Array>
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(c) {
          stream = c
        },
      }),
      { headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
    )
    const task = streamChat(
      {
        ...cfg,
        provider: 'custom',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
        model: 'gemini-4-hydrogen',
      },
      msgs,
      {
        signal: new AbortController().signal,
        onText,
        fetchImpl: async (_, init) => {
          expect(JSON.parse(String(init?.body)).stream).toBe(true)
          return response
        },
      },
    )
    const push = (s: string) => {
      for (const b of new TextEncoder().encode(s)) stream.enqueue(Uint8Array.of(b))
    }
    try {
      push(': 心跳\r\n\r\ndata: {"choices":\r\ndata: [{"delta":{"content":"第一段"}}]}\r\n\r\n')
      await vi.waitFor(() => expect(onText).toHaveBeenCalledWith('第一段'))
      push('data: {"choices":[{"delta":{"content":"第二段"}}]}\r\n\r\n')
    } finally {
      push('data: [DONE]\r\n\r\n')
      await task
    }
    expect(onText.mock.calls).toEqual([['第一段'], ['第二段']])
  })
  it('拼接流式增量，返回结束原因与用量；DeepSeek 关闭思考', async () => {
    const fetchImpl = vi.fn(async () =>
      sse([
        'data: {"choices":[{"delta":{"content":"<t id=\\"b1\\">你"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"好</t>"},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":5}}\n\n',
        'data: [DONE]\n\n',
      ]),
    )
    let text = ''
    const r = await streamChat(cfg, msgs, {
      signal: new AbortController().signal,
      onText: (d) => (text += d),
      fetchImpl,
    })
    expect(text).toBe('<t id="b1">你好</t>')
    expect(r).toEqual({ finishReason: 'stop', usage: { prompt: 12, completion: 5 } })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.deepseek.com/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-secret-123456')
    // 不跟随重定向：Key 只发往配置的地址
    expect(init.redirect).toBe('error')
    const body = JSON.parse(String(init.body))
    expect(body).toMatchObject({
      model: 'deepseek-flash',
      stream: true,
      temperature: 0.2,
      thinking: { type: 'disabled' },
    })
  })
  it('自定义接口不带 thinking，合并额外参数', async () => {
    const fetchImpl = vi.fn(async () => sse([okEvent, 'data: [DONE]\n\n']))
    await streamChat(
      {
        provider: 'custom',
        baseUrl: 'https://x.example/v1',
        model: 'm',
        apiKey: 'k',
        extraBody: { top_p: 0.9 },
      },
      msgs,
      { signal: new AbortController().signal, onText: () => {}, fetchImpl },
    )
    const body = JSON.parse(
      String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body),
    )
    expect(body.thinking).toBeUndefined()
    expect(body.top_p).toBe(0.9)
  })
  it('非流式 JSON 响应也能取到正文', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: '<t id="a">一</t>' }, finish_reason: 'length' }],
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        ),
    )
    let text = ''
    const r = await streamChat(cfg, msgs, {
      signal: new AbortController().signal,
      onText: (d) => (text += d),
      fetchImpl,
    })
    expect(text).toBe('<t id="a">一</t>')
    expect(r.finishReason).toBe('length')
  })
  it('非流式响应格式不兼容和中途取消分别处理', async () => {
    const bad = vi.fn(
      async () =>
        new Response('not json', { status: 200, headers: { 'content-type': 'application/json' } }),
    )
    await expect(
      streamChat(cfg, msgs, {
        signal: new AbortController().signal,
        onText: () => {},
        fetchImpl: bad,
      }),
    ).rejects.toMatchObject({ kind: 'bad-request' })
    const ac = new AbortController()
    const aborted = vi.fn(async () => {
      const res = new Response('{}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
      res.json = async () => {
        ac.abort()
        throw new DOMException('aborted', 'AbortError')
      }
      return res
    })
    await expect(
      streamChat(cfg, msgs, { signal: ac.signal, onText: () => {}, fetchImpl: aborted }),
    ).rejects.toMatchObject({ kind: 'aborted' })
  })
  it('网络失败与取消', async () => {
    const fail = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(
      streamChat(cfg, msgs, {
        signal: new AbortController().signal,
        onText: () => {},
        fetchImpl: fail,
      }),
    ).rejects.toMatchObject({ kind: 'network' })
    const ac = new AbortController()
    ac.abort()
    await expect(
      streamChat(cfg, msgs, { signal: ac.signal, onText: () => {}, fetchImpl: fail }),
    ).rejects.toMatchObject({ kind: 'aborted' })
  })
  it('超时与用户取消分开提示', async () => {
    const ac = new AbortController()
    const slow = vi.fn(async () => {
      ac.abort(new DOMException('signal timed out', 'TimeoutError'))
      throw new DOMException('signal timed out', 'TimeoutError')
    })
    await expect(
      streamChat(cfg, msgs, { signal: ac.signal, onText: () => {}, fetchImpl: slow }),
    ).rejects.toMatchObject({ kind: 'timeout', message: '连接超时' })
  })
  it('服务地址发生跳转时拒绝发送，归类为网络错误', async () => {
    const redirected = vi.fn(async () => {
      throw new TypeError('fetch failed', { cause: new Error('unexpected redirect') })
    })
    await expect(
      streamChat(cfg, msgs, {
        signal: new AbortController().signal,
        onText: () => {},
        fetchImpl: redirected,
      }),
    ).rejects.toMatchObject({ kind: 'network', message: '服务地址发生跳转，已拒绝发送' })
    // fetch 实现没有遵守 redirect 选项时也不读取跳转后的响应
    const followed = vi.fn(async () => {
      const res = sse(['data: [DONE]\n\n'])
      Object.defineProperty(res, 'redirected', { value: true })
      return res
    })
    await expect(
      streamChat(cfg, msgs, {
        signal: new AbortController().signal,
        onText: () => {},
        fetchImpl: followed,
      }),
    ).rejects.toMatchObject({ kind: 'network', message: '服务地址发生跳转，已拒绝发送' })
  })
})

describe('classifyStatus', () => {
  it('按状态码分类，错误信息不含 Key', () => {
    expect(classifyStatus(401, null, '', 'k').kind).toBe('auth')
    expect(classifyStatus(403, null, '', 'k').kind).toBe('auth')
    expect(classifyStatus(402, null, '', 'k').kind).toBe('balance')
    const rate = classifyStatus(429, '3', '', 'k')
    expect([rate.kind, rate.retryAfterMs]).toEqual(['rate', 3000])
    expect(classifyStatus(503, null, '', 'k').kind).toBe('server')
    const bad = classifyStatus(
      400,
      null,
      '{"error":{"message":"Incorrect key sk-secret-123456 for model"}}',
      'sk-secret-123456',
    )
    expect(bad.kind).toBe('bad-request')
    expect(bad.message).not.toContain('sk-secret')
  })
})

describe('withRetry', () => {
  it('429 等待后只重试一次', async () => {
    const sleep = vi.fn(async () => {})
    const run = vi
      .fn()
      .mockRejectedValueOnce(new EngineError('rate', 'x', 3000))
      .mockResolvedValueOnce('ok')
    await expect(withRetry(run, sleep)).resolves.toBe('ok')
    expect(sleep).toHaveBeenCalledWith(3000, undefined)
    const always = vi.fn().mockRejectedValue(new EngineError('rate', 'x', null))
    await expect(withRetry(always, sleep)).rejects.toMatchObject({ kind: 'rate' })
    expect(sleep).toHaveBeenLastCalledWith(5000, undefined)
    const auth = vi.fn().mockRejectedValue(new EngineError('auth', 'x'))
    await expect(withRetry(auth, sleep)).rejects.toMatchObject({ kind: 'auth' })
    expect(auth).toHaveBeenCalledTimes(1)
  })
  it('Retry-After 超过 60 秒直接停止，不等待', async () => {
    const sleep = vi.fn(async () => {})
    const run = vi.fn().mockRejectedValue(new EngineError('rate', 'x', 61_000))
    await expect(withRetry(run, sleep)).rejects.toMatchObject({
      kind: 'rate',
      message: '请求太频繁，服务要求等待 61 秒（超过 60 秒），已停止，请稍后再试',
    })
    expect(sleep).not.toHaveBeenCalled()
    expect(run).toHaveBeenCalledTimes(1)
    const edge = vi.fn().mockRejectedValueOnce(new EngineError('rate', 'x', 60_000))
    edge.mockResolvedValueOnce('ok')
    await expect(withRetry(edge, sleep)).resolves.toBe('ok')
    expect(sleep).toHaveBeenCalledWith(60_000, undefined)
  })
  it('等待期间停止立即生效，不再重试', async () => {
    const ac = new AbortController()
    const sleep = vi.fn(() => new Promise<void>(() => {}))
    const run = vi.fn().mockRejectedValue(new EngineError('rate', 'x', 30_000))
    const pending = withRetry(run, sleep, ac.signal)
    await vi.waitFor(() => expect(sleep).toHaveBeenCalled())
    ac.abort()
    await expect(pending).rejects.toMatchObject({ kind: 'aborted' })
    expect(run).toHaveBeenCalledTimes(1)
  })
})

describe('presets', () => {
  it('高峰时段（工作日 UTC 01–04、06–10）与费用估算', () => {
    expect(deepseekPeak(new Date('2026-10-07T02:00:00Z'))).toBe(true)
    expect(deepseekPeak(new Date('2026-10-07T05:00:00Z'))).toBe(false)
    expect(deepseekPeak(new Date('2026-10-10T02:00:00Z'))).toBe(false) // 周六
    expect(estimateCost(1_000_000, 1_000_000, false).usd).toBeCloseTo(0.75)
    expect(estimateCost(1_000_000, 1_000_000, true).usd).toBeCloseTo(1.5)
  })
})

it('用量字段缺失或非法时不补零，保持未知供调用方保守估算', async () => {
  for (const usage of [
    { prompt_tokens: 10 },
    { completion_tokens: 2 },
    { prompt_tokens: -1, completion_tokens: 2 },
    { prompt_tokens: '10', completion_tokens: 2 },
  ]) {
    const r = await streamChat(cfg, msgs, {
      signal: new AbortController().signal,
      onText: () => {},
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
            usage,
          }),
          { headers: { 'content-type': 'application/json' } },
        ),
    })
    expect(r.usage).toBeNull()
  }
})

it('最后一帧用量不完整时不沿用早先帧的旧计数', async () => {
  const body =
    okEvent +
    'data: {"choices":[],"usage":{"prompt_tokens":10,"completion_tokens":1}}\n\ndata: {"choices":[{"finish_reason":"stop"}],"usage":{"prompt_tokens":10}}\n\ndata: [DONE]\n\n'
  const r = await streamChat(cfg, msgs, {
    signal: new AbortController().signal,
    onText: () => {},
    fetchImpl: async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
  })
  expect(r.usage).toBeNull()
})

it('服务发出 DONE 但保持连接时立即结束并释放流', async () => {
  const cancel = vi.fn()
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode(`${okEvent}data: [DONE]\n\n`))
    },
    cancel,
  })
  await streamChat(cfg, msgs, {
    signal: new AbortController().signal,
    onText: vi.fn(),
    fetchImpl: async () =>
      new Response(stream, { headers: { 'content-type': 'text/event-stream' } }),
  })
  expect(cancel).toHaveBeenCalledOnce()
}, 500)

function delayedStream() {
  let write = (_text: string) => {}
  const onText = vi.fn()
  const task = streamChat(cfg, msgs, {
    signal: new AbortController().signal,
    onText,
    fetchImpl: async (_, init) =>
      new Response(
        new ReadableStream({
          start(controller) {
            init?.signal?.addEventListener('abort', () => controller.error(init.signal?.reason))
            write = (text) => controller.enqueue(new TextEncoder().encode(text))
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } },
      ),
  })
  return {
    task,
    onText,
    delta: (s: string) =>
      write(`data: ${JSON.stringify({ choices: [{ delta: { content: s } }] })}\n\n`),
    done: () => write('data: [DONE]\n\n'),
    ping: () => write(': waiting\n\n'),
  }
}

it('缺少结束标记和结束原因的流按断线处理，有结束原因时兼容无 DONE 的服务', async () => {
  const run = (reason?: string) =>
    streamChat(cfg, msgs, {
      signal: new AbortController().signal,
      onText: vi.fn(),
      fetchImpl: async () =>
        sse([
          `data: ${JSON.stringify({
            choices: [{ delta: { content: '部分译文' }, finish_reason: reason }],
          })}\n\n`,
        ]),
    })
  await expect(run()).rejects.toMatchObject({ kind: 'network' })
  await expect(run('stop')).resolves.toMatchObject({ finishReason: 'stop' })
})
it('响应头到达后第 81 秒才有正文仍可交付，心跳不影响首段时限', async () => {
  vi.useFakeTimers()
  try {
    const s = delayedStream()
    const result = expect(s.task).resolves.toMatchObject({ finishReason: null })
    await vi.advanceTimersByTimeAsync(81000)
    s.delta('第一段')
    s.done()
    await result
    expect(s.onText).toHaveBeenCalledWith('第一段')
  } finally {
    vi.useRealTimers()
  }
})
it.each(['first', 'idle', 'total'])('只有实际正文能续期，始终遵守截止时间 %s', async (mode) => {
  vi.useFakeTimers()
  try {
    const s = delayedStream()
    const failed = expect(s.task).rejects.toMatchObject({
      kind: 'timeout',
      message: mode === 'first' ? '等待译文超时，请稍后重试。' : '接收译文超时，请稍后重试。',
    })
    if (mode === 'first') {
      for (let i = 0; i < 4; i++) {
        s.ping()
        s.delta('')
        await vi.advanceTimersByTimeAsync(30000)
      }
    } else if (mode === 'idle') {
      s.delta('第一段')
      await vi.advanceTimersByTimeAsync(40000)
      s.ping()
      await vi.advanceTimersByTimeAsync(5000)
    } else {
      for (let i = 0; i < 6; i++) {
        s.delta('一')
        await vi.advanceTimersByTimeAsync(30000)
      }
    }
    await failed
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})

it('没有收到响应头时结束请求并提示连接超时', async () => {
  vi.useFakeTimers()
  try {
    const task = streamChat(cfg, msgs, {
      signal: new AbortController().signal,
      onText: vi.fn(),
      fetchImpl: async (_, init) =>
        new Promise<Response>((_, reject) =>
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
        ),
    })
    const result = expect(task).rejects.toMatchObject({ kind: 'timeout', message: '连接超时' })
    await vi.advanceTimersByTimeAsync(75000)
    await result
  } finally {
    vi.useRealTimers()
  }
})

it.each([408, 504])('HTTP %i 视为超时，不自动重发已交付网关的请求', (status) => {
  const error = classifyStatus(status, null, '', '')
  expect(error.kind).toBe('timeout')
  expect(error.message).toContain(status === 504 ? '网关超时' : '请求超时')
})

it('自定义接口默认低推理并省略温度，手动配置优先，不依赖模型名称', async () => {
  for (const [host, extraBody, expected] of [
    ['generativelanguage.googleapis.com', {}, 'low'],
    ['generativelanguage.googleapis.com', { reasoning_effort: 'high' }, 'high'],
    ['generativelanguage.googleapis.com', { reasoning_effort: null }, undefined],
    ['generativelanguage.googleapis.com', { extra_body: { google: {} } }, undefined],
    ['example.com', {}, 'low'],
    ['example.com', { thinking: { type: 'disabled' } }, undefined],
    ['example.com', { reasoning: { effort: 'high' } }, undefined],
    ['example.com', { enable_thinking: false }, undefined],
    ['example.com', { temperature: 0 }, undefined],
    ['example.com', { reasoning_effort: 'high' }, 'high'],
    ['example.com', { reasoning_effort: null }, undefined],
  ] as const) {
    let body: Record<string, unknown> = {}
    await streamChat(
      {
        provider: 'custom',
        apiKey: 'test',
        model: 'any-translation-model',
        baseUrl: `https://${host}/v1beta/openai/`,
        extraBody,
      },
      msgs,
      {
        signal: new AbortController().signal,
        onText: () => {},
        fetchImpl: async (_, init) => {
          body = JSON.parse(String(init?.body))
          return sse([okEvent, 'data: [DONE]\n\n'])
        },
      },
    )
    expect(body.reasoning_effort).toBe(expected)
    expect(body.temperature).toBe('temperature' in extraBody ? extraBody.temperature : undefined)
  }
})

it('显式推理设置不与服务自带的思考开关或温度叠加', () => {
  const params = requestParams({ ...cfg, extraBody: { reasoning_effort: 'medium' } })
  expect(params.reasoning_effort).toBe('medium')
  expect(params).not.toHaveProperty('thinking')
  expect(params).not.toHaveProperty('temperature')
})

it.each([
  [400, 'Unsupported parameter: reasoning_effort', {}, 'unsupported-effort'],
  [422, 'reasoning_effort is not supported', {}, 'unsupported-effort'],
  [400, "reasoning_effort='low' is not supported for this model.", {}, 'unsupported-effort'],
  [400, "reasoning_effort='high' is not supported", {}, 'bad-request'],
  [400, 'Unsupported parameter: reasoning_effort', { reasoning_effort: 'low' }, 'bad-request'],
  [400, 'Unsupported parameter: response_format', {}, 'bad-request'],
  [400, "Unsupported parameter: top_p. Request reasoning_effort='low'", {}, 'bad-request'],
  [400, 'Unsupported parameter: top_p. Input {"reasoning_effort":"low"}', {}, 'bad-request'],
  [400, "Unknown parameter: 'reasoning_effort'", {}, 'unsupported-effort'],
  [400, 'Invalid request', {}, 'bad-request'],
  [504, 'Unsupported parameter: reasoning_effort', {}, 'timeout'],
] as const)(
  '只在明确拒绝自动低推理时允许兼容处理 %i %s %j',
  async (status, message, extraBody, kind) => {
    const fetchImpl = vi.fn(async () => Response.json({ error: { message } }, { status }))
    await expect(
      streamChat({ ...cfg, provider: 'custom', extraBody }, msgs, {
        signal: new AbortController().signal,
        onText: vi.fn(),
        fetchImpl,
      }),
    ).rejects.toMatchObject({ kind })
    expect(fetchImpl).toHaveBeenCalledOnce()
  },
)

it.each([
  [{ message: "reasoning_effort='low' is not supported" }, 'unsupported-effort'],
  [{ message: 'Unknown parameter: reasoning_effort', param: 'tools' }, 'bad-request'],
  [{ message: 'Unsupported parameter: tools', input: { reasoning_effort: 'low' } }, 'bad-request'],
  [
    { error: { message: 'Invalid tools' }, message: 'Unsupported parameter: reasoning_effort' },
    'bad-request',
  ],
  [{ message: 'Invalid request', param: 'reasoning_effort' }, 'unsupported-effort'],
  [{ message: 42 }, 'bad-request'],
] as const)('从接口明确的错误字段判断默认低推理是否被拒绝 %#', async (body, kind) => {
  const fetchImpl = vi.fn(async () => Response.json(body, { status: 422 }))
  await expect(
    streamChat({ ...cfg, provider: 'custom' }, msgs, {
      signal: new AbortController().signal,
      onText: vi.fn(),
      fetchImpl,
    }),
  ).rejects.toMatchObject({ kind })
  expect(fetchImpl).toHaveBeenCalledOnce()
})
