import { createTagSplitter } from '@poe2-tools/guide-core'
import { guideChrome } from './chrome'
import { resolveConfig } from './config'
import { type EngineConfig, EngineError, streamChat } from './engines/openai'
import { type GuidePrefs, limitError } from './prefs'
import type { GuideStore } from './store/types'
import { createSettingsView } from './view-settings'

export function serviceSettings(
  store: GuideStore,
  savePrefs: (prefs: GuidePrefs, credentialsChanged?: boolean) => Promise<void>,
  options: {
    standalone: boolean
    saved(): Promise<void>
    cleared(): void
    close(): void
    loaded(p: GuidePrefs): void
  },
) {
  const settings = createSettingsView(
    document,
    {
      async onSave(values) {
        const prefs = await guideChrome.readPrefs()
        const previous = await store.getKey()
        const resolved = resolveConfig(values, previous, prefs.confirmedOrigins)
        if (!resolved.ok) return resolved.error
        const changed =
          previous?.apiKey !== resolved.record.apiKey ||
          previous.baseUrl !== resolved.record.baseUrl
        await guideChrome.requireIdle()
        await store.putKey(resolved.record)
        await savePrefs(
          {
            ...prefs,
            provider: values.provider,
            customBaseUrl:
              values.provider === 'custom' ? resolved.config.baseUrl : prefs.customBaseUrl,
            customModel: values.provider === 'custom' ? resolved.config.model : prefs.customModel,
            extraBody: values.extraBody,
            confirmedOrigins: [...new Set([...prefs.confirmedOrigins, resolved.origin])],
          },
          changed,
        )
        await options.saved()
        return null
      },
      async onSaveLimits(charLimit, cacheLimitMb) {
        const error = limitError('charLimit', charLimit) ?? limitError('cacheLimitMb', cacheLimitMb)
        if (error) throw new Error(error)
        await guideChrome.requireIdle()
        await savePrefs({ ...(await guideChrome.readPrefs()), charLimit, cacheLimitMb })
      },
      async onTest(values, signal) {
        const prefs = await guideChrome.readPrefs()
        const resolved = resolveConfig(values, await store.getKey(), prefs.confirmedOrigins)
        if (signal.aborted) throw signal.reason
        if (!resolved.ok) throw new Error(resolved.error)
        return testService(resolved.config, signal)
      },
      async onClearCache() {
        await store.clearCache()
      },
      async onClearAll() {
        await guideChrome.requireIdle()
        await store.clearAll()
        const prefs = await guideChrome.readPrefs()
        await savePrefs(
          {
            ...prefs,
            confirmedOrigins: [],
            customBaseUrl: '',
            customModel: '',
            extraBody: '',
          },
          true,
        )
        options.cleared()
      },
      onRefresh: () => fillSettings(),
      onClose: options.close,
    },
    options.standalone,
  )

  const fillSettings = async () => {
    const prefs = await guideChrome.readPrefs()
    options.loaded(prefs)
    settings.fill(
      {
        provider: prefs.provider,
        baseUrl: prefs.customBaseUrl,
        model: prefs.customModel,
        extraBody: prefs.extraBody,
      },
      { charLimit: prefs.charLimit, cacheLimitMb: prefs.cacheLimitMb },
      !!(await store.getKey()),
      await store.usage(),
      prefs.confirmedOrigins,
    )
  }
  return { settings, fillSettings }
}

export async function testService(config: EngineConfig, signal: AbortSignal) {
  try {
    let translated = false
    const splitter = createTagSplitter([{ id: 'b1', protectedText: 'Fire Damage' }], (_, text) => {
      translated = text !== '译文' && /^[^<>]*\p{Script=Han}[^<>]*$/u.test(text)
    })
    const result = await streamChat(
      config,
      [
        {
          role: 'user',
          content:
            'Translate Fire Damage into Simplified Chinese. Reply only with <t id="b1">译文</t>.',
        },
      ],
      {
        signal,
        onText: splitter.push,
      },
    )
    if (result.finishReason === 'length')
      throw new EngineError('output-limit', '测试译文被截断，请调高输出上限或降低推理强度。')
    if (!translated)
      throw new EngineError(
        'translation-format',
        '服务已响应，但未按格式返回中文译文。请重试或更换模型。',
      )
    return '连接正常。'
  } catch (error) {
    if (signal.aborted) throw signal.reason
    throw error
  }
}
