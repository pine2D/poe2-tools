import { type GuideBlock, type PreparedBlock, translatedTerms } from '@poe2-tools/guide-core'
import { type SelectionResult, selectionDocument } from '../selection/protocol'
import { type ControllerDeps, createController } from './controller'

type SelectionDeps = Omit<ControllerDeps, 'extract' | 'page' | 'view'>
/** 无 DOM 的单段入口。沿用完整准备、词典路由、缓存、接纳、用量与取消机制。 */
export async function translateSelection(
  block: GuideBlock,
  deps: SelectionDeps,
  signal: AbortSignal,
  localOnly = false,
): Promise<SelectionResult> {
  const outcome: { result: Extract<SelectionResult, { ok: true }> | null } = { result: null }
  let prepared: readonly PreparedBlock[] = []
  let setup = false,
    usage = '',
    error = '没有收到合格译文，请重试。'
  const noop = () => {}
  const controller = createController({
    ...deps,
    extract: async () => ({ ok: true, doc: selectionDocument(block) }),
    view: {
      showDocument: (_doc, blocks) => {
        prepared = blocks
      },
      clearDocument: noop,
      setStageState: noop,
      setBusy: noop,
      setReady: noop,
      setProgress: noop,
      setPageState: noop,
      setTranslation: (id, text, origin, issues) => {
        outcome.result = {
          ok: true,
          text,
          origin,
          issues,
          usage,
          terms: translatedTerms(text, prepared.find((b) => b.id === id)?.terms ?? []),
        }
      },
      setBlockState: (_, state, message) => {
        if (state === 'skipped')
          outcome.result = {
            ok: true,
            text: block.text,
            origin: 'preserved',
            issues: [],
            usage,
            ...(message ? { message } : {}),
          }
        if (state === 'failed' || state === 'missing')
          error = message ?? '模型未返回合格译文，请重试。'
      },
      setBanner: (kind, message) => {
        if (kind === 'setup') {
          setup = true
          error = '请点扩展图标，打开“翻译与划词设置”并配置服务。'
        } else if (kind === 'error' || kind === 'info') error = message
      },
      setUsage: (text) => {
        usage = text
      },
      ask: async () => {
        error = '选中文字超过设置的字符上限，请缩小选区或在翻译设置中调整。'
        return false
      },
    },
  })
  const cancel = () => controller.stop()
  signal.addEventListener('abort', cancel, { once: true })
  try {
    if (!signal.aborted) await controller.start('selection')
    if (localOnly && !signal.aborted && !outcome.result)
      return { ok: false, needsAction: true, setup, message: setup ? '配置翻译服务' : '翻译' }
    if (!signal.aborted && !outcome.result && !setup) await controller.begin()
    if (signal.aborted) return { ok: false, message: '已取消翻译。' }
    return outcome.result ? { ...outcome.result, usage } : { ok: false, message: error }
  } finally {
    signal.removeEventListener('abort', cancel)
    controller.stop()
  }
}
