import { createGameLexicon, type Term } from '@poe2-tools/l10n-core'
import { pageStatus } from '../adapters/coe-beta/context'
import { defaults, platform } from '../platform'
import { PAGE_STATE_TYPE, type PageStateReply } from '../protocol'
import { attachAttributeLayer } from './attribute-layer'
import { attachImport } from './import-controller'
import { attachInstructionLayout } from './instruction-layout'
import { createLanguageNotice } from './language-notice'
import { realmTerms } from './locale'
import { attachModifierLayout } from './modifier-layout'
import { attachPageLabels } from './page-labels'
import { snapshot } from './page-state'
import { attachSearch } from './search-controller'
import { attachSerif, holdSerifFont } from './serif'
import { attachStatLayer } from './stat-layer'
import { attachTextLayer } from './text-layer'

type Failure = NonNullable<PageStateReply['error']>
// 弹窗询问当前页状态时读这些变量（第三期裁定 3）；failed 保持到页面刷新。
let phase: PageStateReply['phase'] = 'starting'
let failure: PageStateReply['error'] = null
let step: Failure = 'dictionary'
let settings = { ...defaults }
let mode: '' | 'zh-CN' | 'bilingual' = ''
let counters: readonly (() => number)[] = []

// 必须在 start() 的第一个 await 之前注册：词典或设置读取失败时，弹窗仍能问到“初始化失败”。
platform.answer(PAGE_STATE_TYPE, () =>
  snapshot({
    phase,
    error: failure,
    enabled: settings.enabled,
    mode,
    doc: document,
    href: location.href,
    counters,
  }),
)

function fail(kind: Failure, error: unknown) {
  phase = 'failed'
  failure = kind
  console.error('[PoE2 中文助手]', error instanceof Error ? error.message : '初始化失败')
}

async function start() {
  step = 'dictionary'
  const response = await fetch(platform.resource('assets/dictionary.json'))
  if (!response.ok) throw new Error('无法加载扩展词典')
  const data = (await response.json()) as { schemaVersion: number; locale: string; terms: Term[] }
  if (data.schemaVersion !== 1 || data.locale !== 'zh-CN') throw new Error('扩展词典版本不兼容')
  step = 'other'
  let locale = await platform.locale()
  let terms = realmTerms(data.terms, locale)
  let lexicon = createGameLexicon(terms)
  let stop: (() => void) | undefined
  // 非英文状态下原站衬线层未挂载：语言提示自己持有 L1 子集，标题与“关闭”才能用固定衬线
  const languageNotice = createLanguageNotice(document, { holdFont: () => holdSerifFont(document) })
  const reconcile = () => {
    try {
      const status = pageStatus(document, location.href)
      languageNotice.update(settings.enabled && status === 'english-required')
      const next =
        status === 'supported' && settings.enabled
          ? settings.bilingual
            ? 'bilingual'
            : 'zh-CN'
          : ''
      if (next === mode) return
      stop?.()
      stop = undefined
      mode = next
      if (next) {
        // 逐层累积 stop：任一层抛错时，按逆序撤下已挂上的层（含文档级衬线样式与字体）。
        const stops: (() => void)[] = []
        const teardown = () => {
          counters = []
          for (const stopLayer of stops.splice(0).reverse()) stopLayer()
        }
        stop = teardown
        try {
          stops.push(attachSerif(document))
          stops.push(attachInstructionLayout(document))
          if (settings.bilingual) stops.push(attachModifierLayout(document))
          stops.push(attachPageLabels(document, settings.bilingual, locale === 'zh-TW'))
          const stopText = attachTextLayer(document, lexicon, settings.bilingual)
          stops.push(stopText)
          stops.push(attachAttributeLayer(document, lexicon, settings.bilingual))
          const stopStats = attachStatLayer(document, lexicon, settings.bilingual)
          stops.push(stopStats)
          stops.push(attachSearch(document, lexicon))
          stops.push(attachImport(document, terms))
          counters = [stopText.count, stopStats.count]
        } catch (error) {
          stop = undefined
          teardown()
          throw error
        }
      }
    } catch (error) {
      // MutationObserver 回调里的异常不会进 start() 的 catch；挂层失败记为初始化失败，弹窗提示刷新。
      fail('other', error)
    }
  }
  // 先监听再读取；读取期间到达的变化比初始快照更新。
  let changedDuringRead = false
  let ready = false
  platform.subscribe((value) => {
    changedDuringRead = true
    settings = value
    if (ready) reconcile()
  })
  step = 'settings'
  platform.onLocale((value) => {
    stop?.()
    stop = undefined
    mode = ''
    locale = value
    terms = realmTerms(data.terms, locale)
    lexicon = createGameLexicon(terms)
    if (ready) reconcile()
  })
  const initial = await platform.read()
  step = 'other'
  if (!changedDuringRead) settings = initial
  ready = true
  const observer = new MutationObserver(reconcile)
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'key', 'id'],
  })
  reconcile()
  if (phase === 'starting') phase = 'ready'
}
void start().catch((error) => fail(step, error))
