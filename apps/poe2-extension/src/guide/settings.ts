import { createTagSplitter } from '@poe2-tools/guide-core'
import { type EngineConfig, EngineError, streamChat } from './engines/openai'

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
