import { platform, type Settings } from '../platform'
import { setupGuideButton } from './guide-button'
import { guidePlatform } from './guide-platform'
import { stateIcon } from './icons'
import { type PageProbe, watchPage } from './page-query'
import { type PageView, pageView } from './page-view'
import { setupSelectionButton } from './selection-button'
import './popup.css'

function required<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`缺少扩展界面：${selector}`)
  return element
}
const enabled = required<HTMLInputElement>('#enabled')
const bilingual = required<HTMLInputElement>('#bilingual')
const status = required<HTMLElement>('#status')
const retry = required<HTMLButtonElement>('#retry')
// 开关右侧“开启／关闭”（spec §5.13）；测试替身页面没有这些节点时跳过
const enabledState = document.querySelector<HTMLElement>('#enabled-state')
const bilingualState = document.querySelector<HTMLElement>('#bilingual-state')
// 当前页状态块（第三期 A「状态置顶」）；测试替身页面没有时跳过
const pageBlock = document.querySelector<HTMLElement>('#page')
const reloadButton = document.querySelector<HTMLButtonElement>('#reload')

// 设置提示行只管设置本身（计划裁定 9）：平时为空，只说“正在保存…”、读取失败与保存失败；当前页怎样由状态块说
type Tone = 'idle' | 'busy' | 'error'
function say(text: string, tone: Tone) {
  status.textContent = text
  status.dataset.tone = tone
}
// 设置没读到之前（含读取失败）状态字写“未读取”，不假装是“关闭”
let taiwan = false
let settingsLoaded = false
function syncStates() {
  if (!settingsLoaded) {
    if (enabledState) enabledState.textContent = '未读取'
    if (bilingualState) bilingualState.textContent = '未读取'
    return
  }
  if (enabledState) enabledState.textContent = enabled.checked ? '开启' : '关闭'
  // 主开关关闭时对照开关被停用，不再写“开启”
  if (bilingualState)
    bilingualState.textContent = bilingual.disabled ? '已停用' : bilingual.checked ? '开启' : '关闭'
}
// 页脚版本号读自 manifest；测试替身页面没有页脚时跳过
const versionLabel = document.querySelector<HTMLElement>('#version')
if (versionLabel) versionLabel.textContent = `版本 ${platform.version()}`
enabled.disabled = true
bilingual.disabled = true

// ---- 当前页状态 ----
/** 应答里的开关与弹窗已保存的设置不一致时，隔这么久再查一次：内容脚本收到 storage.onChanged 比弹窗晚（裁定 7） */
const ENABLED_RECHECK_MS = 300
let probe: PageProbe = { status: 'reading' }
// 弹窗自己的已保存设置：“简体中文已关闭”以它为准；读到设置之前为 null
let shown: Settings | null = null
let painted = ''
let rechecked = false
let recheckTimer: ReturnType<typeof setTimeout> | undefined

function paint(block: HTMLElement, view: PageView) {
  block.dataset.kind = view.kind
  // 不在 CoE 页面时压缩 CoE 区（复盘 B1-01）：开关保留可用，只隐藏说明、降低行高
  block.dataset.scope = view.scope
  const icon = stateIcon(document, view.kind)
  icon.classList.add('page__icon')
  const previous = block.querySelector('.page__icon')
  if (previous) previous.replaceWith(icon)
  else block.prepend(icon)
  const head = block.querySelector<HTMLElement>('.page__head')
  const word = block.querySelector<HTMLElement>('.page__word')
  const reason = block.querySelector<HTMLElement>('.page__reason')
  const hint = block.querySelector<HTMLElement>('.page__hint')
  if (head) head.hidden = view.word === null
  if (word) word.textContent = view.word ?? ''
  if (reason) reason.textContent = view.reason === null ? '' : ` · ${view.reason}`
  if (hint) hint.textContent = view.hint
  if (reloadButton) {
    const hide = view.action !== 'reload'
    // 按钮带着焦点被隐藏时焦点会掉回 body：先交给“启用简体中文”
    if (hide && document.activeElement === reloadButton && !enabled.disabled)
      enabled.focus({ preventScroll: true })
    reloadButton.hidden = hide
  }
}
function paintPage() {
  if (!pageBlock) return
  // 设置读到之前，“已关闭”只能看应答；读到之后一律用弹窗自己的设置
  const basis: Settings = shown ?? {
    enabled: probe.status === 'reply' ? probe.reply.enabled : true,
    bilingual: false,
  }
  const view = pageView(probe, basis, taiwan)
  const key = JSON.stringify(view)
  // 状态块是 live region：结果没变就不重写，避免读屏在每次重查时重复播报
  if (key === painted) return
  painted = key
  paint(pageBlock, view)
}
function checkEnabled() {
  if (probe.status !== 'reply' || probe.reply.phase !== 'ready' || shown === null) return
  if (probe.reply.enabled === shown.enabled) {
    clearTimeout(recheckTimer)
    return
  }
  // 每个外部触发只补查一次，避免内容脚本迟迟没收到设置变化时连环重查
  if (rechecked) return
  rechecked = true
  recheckTimer = setTimeout(() => page.refresh(), ENABLED_RECHECK_MS)
}
paintPage()
const page = watchPage((next) => {
  probe = next
  checkEnabled()
  paintPage()
})
/** 设置变化（含其他窗口）与本窗保存成功后重查当前页 */
function refreshPage() {
  rechecked = false
  clearTimeout(recheckTimer)
  page.refresh()
}
if (reloadButton) {
  reloadButton.addEventListener('click', () => {
    if (reloadButton.disabled) return
    reloadButton.disabled = true
    // reload() 自己吞掉刷新失败：标签页已关闭时由 page-query 的无应答路径落到“本页没有中文助手”
    void page.reload().finally(() => {
      reloadButton.disabled = false
    })
  })
}
window.addEventListener('pagehide', () => page.dispose())

// ---- 设置 ----
let latest: Settings | null = null
let revision = 0
let receive = (_settings: Settings) => {}
platform.subscribe((settings) => {
  latest = settings
  revision++
  receive(settings)
  refreshPage()
})
let loading = false
let ready = false
// 读取失败的延时报错；新一轮读取开始时取消，避免旧错误盖住随后成功的读取
let failTimer: ReturnType<typeof setTimeout> | undefined
function readSettings() {
  if (loading || ready) return
  loading = true
  clearTimeout(failTimer)
  const retryHadFocus = document.activeElement === retry
  retry.hidden = true
  say('', 'idle')
  void platform
    .read()
    .then((settings) => {
      ready = true
      settingsLoaded = true
      let saved = latest ?? settings
      let saving = false
      function render() {
        enabled.checked = saved.enabled
        bilingual.checked = saved.bilingual
        enabled.disabled = false
        bilingual.disabled = !saved.enabled
        syncStates()
        shown = saved
        paintPage()
        // 应答可能先于设置读取到达：此时才能比较开关并安排补查
        checkEnabled()
      }
      render()
      // 重试按钮带着焦点被隐藏时，把焦点交给“启用简体中文”
      if (retryHadFocus && !enabled.disabled) enabled.focus({ preventScroll: true })
      receive = (current) => {
        saved = current
        if (saving) return
        render()
      }
      for (const input of [enabled, bilingual]) {
        input.addEventListener('change', async () => {
          syncStates()
          const next = { enabled: enabled.checked, bilingual: bilingual.checked }
          const restoreFocus = document.activeElement === input
          const startedAt = revision
          saving = true
          enabled.disabled = true
          bilingual.disabled = true
          say('正在保存…', 'busy')
          let stored = false
          try {
            await platform.write(next)
            if (revision === startedAt) saved = next
            stored = true
            say('', 'idle')
          } catch {
            say('未保存，已恢复原设置。请再次操作重试。', 'error')
          } finally {
            saving = false
            render()
            // Chrome禁用当前控件会丢失焦点；不覆盖用户已转移到其他控件的焦点。
            if (restoreFocus && document.activeElement === document.body) {
              const target = input.disabled ? enabled : input
              target.focus({ preventScroll: true })
            }
          }
          // 保存成功不说话：状态块随后重查当前页，由它的变化代替“已保存”（裁定 9）
          // 保存会触发 storage.onChanged，订阅里已经重查过一次，这里不再重复
          if (stored && revision === startedAt) refreshPage()
        })
      }
    })
    .catch(() => {
      syncStates()
      retry.hidden = false
      if (retryHadFocus) retry.focus({ preventScroll: true })
      // 先清空再写，连续失败时状态行内容虽相同也会被读屏重新播报
      failTimer = setTimeout(() => say('无法读取设置，请重试。', 'error'), 50)
    })
    .finally(() => {
      loading = false
    })
}
retry.addEventListener('click', readSettings)
readSettings()

// 攻略翻译入口独立运行，失败不影响上面的 CoE 状态与设置
void setupGuideButton(
  document,
  {
    activeTab: () => platform.activeTab(),
    ...guidePlatform,
  },
  () => window.close(),
).catch(() => {})

void setupSelectionButton(
  document,
  { activeTab: () => platform.activeTab(), selection: guidePlatform.selection },
  () => window.close(),
).catch(() => {})

// 切换台服后，CoE 开关描述也跟随当前词库。
if (document.querySelector('#enabled-label'))
  void guidePlatform
    .read('guideLocale')
    .then((locale) => {
      if (locale !== 'zh-TW') return
      taiwan = true
      paintPage()
      const label = document.querySelector('#enabled-label')
      const description = document.querySelector('#enabled-desc')
      if (label) label.textContent = '启用繁体中文'
      if (description) description.textContent = '台服术语显示与中文搜索'
    })
    .catch(() => {})
