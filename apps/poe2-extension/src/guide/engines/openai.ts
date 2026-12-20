import type { ChatMessage } from '@poe2-tools/guide-core'
import { REQUEST_PARAMS } from './presets'
import { readSse } from './sse'

export type Provider = 'deepseek' | 'custom'

export interface EngineConfig {
  provider: Provider
  baseUrl: string
  model: string
  apiKey: string
  extraBody?: Record<string, unknown>
}

export interface ChunkResult {
  finishReason: string | null
  usage: { prompt: number; completion: number } | null
}

export type EngineErrorKind =
  | 'auth'
  | 'balance'
  | 'rate'
  | 'network'
  | 'timeout'
  | 'server'
  | 'bad-request'
  | 'translation-format'
  | 'unsupported-effort'
  | 'empty'
  | 'output-limit'
  | 'refused'
  | 'aborted'

export class EngineError extends Error {
  kind: EngineErrorKind
  retryAfterMs: number | null
  constructor(kind: EngineErrorKind, message: string, retryAfterMs: number | null = null) {
    super(message)
    this.name = 'EngineError'
    this.kind = kind
    this.retryAfterMs = retryAfterMs
  }
}

export function endpoint(baseUrl: string): string {
  const url = new URL(baseUrl)
  const path = url.pathname.replace(/\/+$/, '')
  url.pathname = path.endsWith('/chat/completions') ? path : `${path}/chat/completions`
  url.hash = ''
  return url.href
}

export function extraBodyError(extra: Record<string, unknown>) {
  if ('model' in extra || 'messages' in extra)
    return '请在模型栏填写模型名，并从额外参数中移除 model 和 messages。'
  if (extra.max_tokens != null && extra.max_completion_tokens != null)
    return 'max_tokens 和 max_completion_tokens 只能设置一个。'
  if (extra.stream != null && typeof extra.stream !== 'boolean')
    return 'stream 请填写 true、false 或 null。'
  return null
}

function hasReasoning(extra: Record<string, unknown>) {
  return ['reasoning_effort', 'reasoning', 'thinking', 'enable_thinking', 'extra_body'].some(
    (key) => Object.hasOwn(extra, key),
  )
}

// 设置测试、划词和正文使用相同的默认值。顶层 null 表示不发送，嵌套对象原样交给服务。
export function requestParams(
  cfg: EngineConfig,
  omitDefaultEffort = false,
): Record<string, unknown> {
  const extra = cfg.extraBody ?? {}
  const error = extraBodyError(extra)
  if (error) throw new EngineError('bad-request', error)
  const preset = cfg.provider === 'deepseek' && !hasReasoning(extra)
  const low =
    cfg.provider === 'custom' &&
    !omitDefaultEffort &&
    !hasReasoning(extra) &&
    !Object.hasOwn(extra, 'temperature')
  const params: Record<string, unknown> = {
    stream: true,
    max_tokens: REQUEST_PARAMS.max_tokens,
    ...(preset ? { temperature: REQUEST_PARAMS.temperature, thinking: { type: 'disabled' } } : {}),
    ...(low ? { reasoning_effort: 'low' } : {}),
    ...extra,
  }
  if (params.max_completion_tokens != null) delete params.max_tokens
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== null))
}

// 有的服务商会在错误信息里回显部分 Key，展示前一律抹掉。
export function redact(text: string, apiKey: string): string {
  let out = text
  if (apiKey) out = out.split(apiKey).join('***')
  return out.replace(/sk-[A-Za-z0-9_-]{4,}/g, 'sk-***')
}

function retryAfterMs(value: string | null): number | null {
  if (!value) return null
  const seconds = Number(value)
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)
  const date = Date.parse(value)
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now())
}

export function classifyStatus(
  status: number,
  retryAfter: string | null,
  body: string,
  apiKey: string,
): EngineError {
  if (status === 401 || status === 403) return new EngineError('auth', 'Key 无效或没有权限')
  if (status === 402) return new EngineError('balance', '账户余额不足')
  if (status === 429)
    return new EngineError('rate', '请求太频繁，稍后重试', retryAfterMs(retryAfter))
  if (status === 504) return new EngineError('timeout', '网关超时（504），请稍后重试。')
  if (status === 408) return new EngineError('timeout', '请求超时（408），请稍后重试。')
  if (status >= 500) return new EngineError('server', `服务暂时不可用（${status}）`)
  let message = body
  try {
    const json = JSON.parse(body) as { error?: { message?: unknown } }
    if (typeof json.error?.message === 'string') message = json.error.message
  } catch {}
  return new EngineError(
    'bad-request',
    `请求被拒绝（${status}）：${redact(message, apiKey).slice(0, 200)}`,
  )
}

const REDIRECTED = '服务地址发生跳转，已拒绝发送'

// 只识别明确指向该字段的参数拒绝，不能因普通 400 或响应中回显了请求就再发一次。
function rejectsEffort(detail: string) {
  let message = detail
  try {
    const body = JSON.parse(detail)
    const error = body?.error ?? body
    if (error?.param) return error.param === 'reasoning_effort'
    if (typeof error?.message !== 'string') return false
    message = error.message
  } catch {
    // 部分兼容接口直接返回纯文本。
  }
  const text = message.slice(0, 512).replace(/["'`]/g, '').replace(/\s+/g, ' ')
  return (
    /(?:unsupported|unknown|unrecognized|does not support|不支持)\s*(?:parameter|argument|field|value|参数)?\s*[:：]?\s*\breasoning_effort\b/i.test(
      text,
    ) ||
    /\breasoning_effort\b(?:\s*=\s*low\b)?\s*(?:is\s+)?(?:unsupported|not supported|not allowed|不支持)/i.test(
      text,
    )
  )
}

// 信号已中止时：超时与服务端限流分别处理，用户停止按已停止
function abortedError(signal: AbortSignal): EngineError {
  const reason: unknown = signal.reason
  return reason instanceof DOMException && reason.name === 'TimeoutError'
    ? new EngineError('timeout', '连接超时')
    : new EngineError('aborted', '已停止')
}

// redirect: 'error' 拒绝跳转时 fetch 只抛 TypeError；能从信息或 cause 认出跳转时单独提示
function isRedirectFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const cause: unknown = (error as { cause?: unknown }).cause
  const text = `${error.message} ${cause instanceof Error ? cause.message : String(cause ?? '')}`
  return /redirect/i.test(text)
}

export interface StreamOptions {
  signal: AbortSignal
  onText: (delta: string) => void
  fetchImpl?: typeof fetch
  omitDefaultEffort?: boolean
}

interface Choice {
  delta?: { content?: unknown; refusal?: unknown }
  message?: { content?: unknown; refusal?: unknown }
  finish_reason?: unknown
}

// 拒绝可能和部分译文一起返回。已闭合的前段仍有效，后续内容不能按漏译自动补发。
function checkRefusal(choice: Choice | undefined) {
  if (
    choice?.finish_reason === 'content_filter' ||
    choice?.message?.refusal ||
    choice?.delta?.refusal
  )
    throw new EngineError('refused', '翻译服务拒绝了这批内容。')
}
interface Payload {
  error?: unknown
  choices?: Choice[]
  usage?: { prompt_tokens?: number; completion_tokens?: number }
}

const incompatible = () =>
  new EngineError('bad-request', '无法识别翻译服务的回复格式，请核对接口地址和请求参数。')

// 只有服务明确结束了生成，才区分空回复和输出截断。推理内容不能充当译文。
function noText(reason: unknown) {
  if (reason === 'length')
    return new EngineError(
      'output-limit',
      '服务达到输出上限，未返回译文。请调高输出上限或降低推理强度。',
    )
  if (reason === 'stop') return new EngineError('empty', '翻译服务返回了空内容，请稍后重试。')
  return new EngineError('bad-request', '没有收到译文，请检查模型和请求参数。')
}

const usageOf = (p: Payload): ChunkResult['usage'] => {
  const prompt = p.usage?.prompt_tokens
  const completion = p.usage?.completion_tokens
  return typeof prompt === 'number' &&
    typeof completion === 'number' &&
    Number.isSafeInteger(prompt) &&
    Number.isSafeInteger(completion) &&
    prompt >= 0 &&
    completion >= 0
    ? { prompt, completion }
    : null
}

export async function streamChat(
  cfg: EngineConfig,
  messages: readonly ChatMessage[],
  opts: StreamOptions,
): Promise<ChunkResult> {
  const controller = new AbortController()
  const cancel = () => controller.abort(opts.signal.reason)
  let timeout = '连接超时'
  const expire = () => controller.abort(new DOMException(timeout, 'TimeoutError'))
  if (opts.signal.aborted) cancel()
  opts.signal.addEventListener('abort', cancel, { once: true })
  // 响应头和心跳都不是译文。首段最多等到请求发起后两分钟，再按正文增量计时。
  const firstDeadline = Date.now() + 120000
  const deadline = setTimeout(expire, 180000)
  let idle = setTimeout(expire, 75000)
  const reset = (receivedText: boolean) => {
    timeout = receivedText ? '接收译文超时，请稍后重试。' : '等待译文超时，请稍后重试。'
    clearTimeout(idle)
    idle = setTimeout(expire, receivedText ? 45000 : Math.max(0, firstDeadline - Date.now()))
  }
  try {
    return await requestChat(cfg, messages, { ...opts, signal: controller.signal }, reset)
  } catch (error) {
    if (controller.signal.aborted && !opts.signal.aborted) throw new EngineError('timeout', timeout)
    throw error
  } finally {
    clearTimeout(deadline)
    clearTimeout(idle)
    opts.signal.removeEventListener('abort', cancel)
  }
}

async function requestChat(
  cfg: EngineConfig,
  messages: readonly ChatMessage[],
  opts: StreamOptions,
  reset: (receivedText: boolean) => void,
): Promise<ChunkResult> {
  const fetchImpl = opts.fetchImpl ?? fetch
  const params = requestParams(cfg, opts.omitDefaultEffort)
  const body = { ...params, model: cfg.model, messages }
  if (opts.signal.aborted) throw abortedError(opts.signal)
  let res: Response
  try {
    res = await fetchImpl(endpoint(cfg.baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body),
      signal: opts.signal,
      // 不跟随重定向：Key 与正文只发往用户配置的地址
      redirect: 'error',
    })
  } catch (error) {
    if (opts.signal.aborted) throw abortedError(opts.signal)
    throw new EngineError(
      'network',
      isRedirectFailure(error) ? REDIRECTED : '网络错误、请求被浏览器拦截，或服务地址发生跳转',
    )
  }
  // fetch 实现没有遵守 redirect 选项时，同样不读取跳转后的响应
  reset(false)
  if (res.redirected || res.type === 'opaqueredirect') {
    void res.body?.cancel().catch(() => {})
    throw new EngineError('network', REDIRECTED)
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    if (opts.signal.aborted) throw abortedError(opts.signal)
    if (
      (res.status === 400 || res.status === 422) &&
      params.reasoning_effort === 'low' &&
      !Object.hasOwn(cfg.extraBody ?? {}, 'reasoning_effort') &&
      rejectsEffort(detail)
    )
      throw new EngineError(
        'unsupported-effort',
        '接口不支持低推理，请在请求参数中将 reasoning_effort 设为 null。',
      )
    throw classifyStatus(res.status, res.headers.get('retry-after'), detail, cfg.apiKey)
  }

  if (!res.headers.get('content-type')?.toLowerCase().includes('text/event-stream') || !res.body) {
    let json: Payload
    try {
      json = (await res.json()) as Payload
    } catch (error) {
      if (opts.signal.aborted) throw abortedError(opts.signal)
      if (error instanceof SyntaxError) throw incompatible()
      throw new EngineError('network', '连接中断')
    }
    if (json?.error || !Array.isArray(json?.choices)) throw incompatible()
    const choice = json.choices?.[0]
    const content = choice?.message?.content
    if (typeof content === 'string' && content.trim()) opts.onText(content)
    // 同一条响应可以先有完整译段，随后拒绝余下内容。由分段器只接收已闭合部分。
    checkRefusal(choice)
    if (!choice?.message || (content != null && typeof content !== 'string')) throw incompatible()
    if (!content?.trim()) throw noText(choice.finish_reason)
    return {
      finishReason: typeof choice?.finish_reason === 'string' ? choice.finish_reason : null,
      usage: usageOf(json),
    }
  }

  let finishReason: string | null = null
  let usage: ChunkResult['usage'] = null
  let received = false
  try {
    const done = await readSse(res.body, (data) => {
      let json: Payload
      try {
        json = JSON.parse(data) as Payload
      } catch {
        // 忽略坏帧会把前后两个残句拼成另一句话。心跳注释已由 SSE 层过滤。
        throw incompatible()
      }
      if (
        !json ||
        typeof json !== 'object' ||
        Array.isArray(json) ||
        json.error ||
        (json.choices !== undefined && !Array.isArray(json.choices))
      )
        throw incompatible()
      const choice = json.choices?.[0]
      const delta = choice?.delta?.content
      if (typeof delta === 'string' && delta) {
        if (delta.trim()) {
          received = true
          reset(true)
        }
        opts.onText(delta)
      }
      checkRefusal(choice)
      if (delta != null && typeof delta !== 'string') throw incompatible()
      if (typeof choice?.finish_reason === 'string') finishReason = choice.finish_reason
      if (json.usage !== undefined) usage = usageOf(json)
    })
    // 有的兼容接口省略 DONE，但提供结束原因。两者都没有时不能把截断当作正常漏段。
    if (opts.signal.aborted || (!done && !finishReason)) throw Error()
  } catch (error) {
    if (error instanceof EngineError) throw error
    throw opts.signal.aborted ? abortedError(opts.signal) : new EngineError('network', '连接中断')
  }
  if (!received) throw noText(finishReason)
  return { finishReason, usage }
}
