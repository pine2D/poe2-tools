import { createGameLexicon, type Term } from '@poe2-tools/l10n-core'
import { pageStatus } from '../adapters/coe-beta/context'
import type { ItemOriginals } from '../adapters/coe-beta/import'
import { defaults, platform } from '../platform'
import { type Display, PAGE_STATE_TYPE, type PageStateReply } from '../protocol'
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
let mode: '' | Display = ''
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
  const data = (await response.json()) as {
    schemaVersion: number
    locale: string
    terms: Term[]
    originals?: ItemOriginals
  }
  if (data.schemaVersion !== 1 || data.locale !== 'zh-CN') throw new Error('扩展词典版本不兼容')
  step = 'other'
  let locale = await platform.locale()
  let terms = realmTerms(data.terms, locale)
  let lexicon = createGameLexicon(terms)
  // 更换显示只恢复替换过的文字。搜索和导入各保留当前输入、焦点及撤回记录。
  let display: Display = 'chinese'
  const layers: (() => void)[] = []
  const tools: (() => void)[] = []
  const clear = (stack: (() => void)[]) => {
    for (const stop of stack.splice(0).reverse()) stop()
  }
  function detach() {
    counters = []
    clear(layers)
    clear(tools)
    mode = ''
  }
  // 非英文状态下原站衬线层未挂载：语言提示自己持有 L1 子集，标题与“关闭”才能用固定衬线
  const languageNotice = createLanguageNotice(document, { holdFont: () => holdSerifFont(document) })
  const reconcile = () => {
    try {
      if (phase === 'failed') return
      const status = pageStatus(document, location.href)
      languageNotice.update(settings.enabled && status === 'english-required')
      const next = status === 'supported' && settings.enabled ? display : ''
      if (next === mode) return
      counters = []
      clear(layers)
      mode = next
      if (!next) {
        clear(tools)
        return
      }
      if (next !== 'english') {
        const both = next === 'bilingual'
        layers.push(attachSerif(document))
        layers.push(attachInstructionLayout(document))
        if (both) layers.push(attachModifierLayout(document))
        const taiwan = locale === 'zh-TW'
        layers.push(attachPageLabels(document, both, taiwan))
        const text = attachTextLayer(document, lexicon, both, taiwan)
        layers.push(text)
        layers.push(attachAttributeLayer(document, lexicon, both, taiwan))
        const stats = attachStatLayer(document, lexicon, both, taiwan)
        layers.push(stats)
        counters = [text.count, stats.count]
      }
      if (!tools.length) {
        // 英文显示只卸载原站样式，装备转换面板仍使用自己的标题字体。
        tools.push(holdSerifFont(document))
        tools.push(attachSearch(document, lexicon))
        tools.push(attachImport(document, terms, data.originals))
      }
    } catch (error) {
      detach()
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
    detach()
    locale = value
    terms = realmTerms(data.terms, locale)
    lexicon = createGameLexicon(terms)
    if (ready) reconcile()
  })
  const initial = await platform.read()
  step = 'other'
  if (!changedDuringRead) settings = initial
  display = initial.display ?? (settings.bilingual ? 'bilingual' : 'chinese')
  ready = true
  let saving = false
  platform.onDisplay(async (choice) => {
    if (saving || !mode || phase !== 'ready' || pageStatus(document, location.href) !== 'supported')
      return false
    saving = true
    try {
      await platform.prefer(choice)
      display = choice
      reconcile()
      return mode === choice
    } catch {
      return false
    } finally {
      saving = false
    }
  })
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
