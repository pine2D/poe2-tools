import { resolveConfig } from './config'
import type { EngineHandle } from './controller'
import { endpoint, requestParams, streamChat } from './engines/openai'
import { DEEPSEEK, deepseekPeak, estimateCost, REQUEST_PARAMS } from './engines/presets'
import { type GuidePrefs, localDigest } from './prefs'
import { keyForConfig } from './store/keys'
import type { GuideStore } from './store/types'

export async function guideEngine(
  prefs: GuidePrefs,
  store: GuideStore,
): Promise<EngineHandle | null> {
  const record = await store.getKey()
  if (record?.revision !== prefs.serviceId) return null
  const baseUrl = record?.revision
    ? record.baseUrl
    : prefs.provider === 'custom'
      ? prefs.customBaseUrl
      : DEEPSEEK.baseUrl
  const apiKey = keyForConfig(record, baseUrl)
  if (!record || !apiKey) return null
  const resolved = resolveConfig(
    {
      provider: prefs.provider,
      baseUrl,
      model: record.revision ? record.model : prefs.customModel,
      editPreset: !!record.revision,
      apiKey,
      extraBody: record.extraBody ?? prefs.extraBody,
      confirmOrigin: false,
    },
    record,
    prefs.confirmedOrigins,
  )
  if (!resolved.ok) return null
  const cfg = resolved.config
  const params = requestParams(cfg)
  const limit = params.max_completion_tokens ?? params.max_tokens
  const url = new URL(endpoint(cfg.baseUrl))
  return {
    provider: cfg.provider,
    model: cfg.model,
    // 同一网关可按路径或查询参数分流，只共享摘要，不把完整地址传给调度器。
    params: await localDigest(
      JSON.stringify([
        url.href,
        Object.keys(params)
          .sort()
          .map((k) => [k, params[k]]),
      ]),
    ),
    host: url.host,
    origin: url.origin,
    outputLimit:
      typeof limit === 'number' && Number.isSafeInteger(limit) && limit > 0
        ? limit
        : REQUEST_PARAMS.max_tokens,
    runner: {
      run: (messages, onText, signal, options) =>
        streamChat(cfg, messages, { ...options, signal, onText }),
    },
    costText: (prompt, completion) => {
      if (cfg.provider !== 'deepseek' || cfg.model !== DEEPSEEK.model) return '费用以服务商账单为准'
      const peak = deepseekPeak(new Date())
      return `估算 ¥${estimateCost(prompt, completion, peak).cny.toFixed(4)}${peak ? '（高峰价）' : ''}`
    },
  }
}
