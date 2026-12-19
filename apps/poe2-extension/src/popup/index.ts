import { platform, type Settings } from '../platform'
import { DISPLAY_TYPE, isDisplay } from '../protocol'
import { openPopup } from './context'
import { guidePlatform } from './guide-platform'
import { stateIcon } from './icons'
import { ASK_TIMEOUT_MS, type PageProbe, watchPage } from './page-query'
import { pageView } from './page-view'
import './popup.css'

const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!
const enabled = button('#enabled')
const retry = button('#retry')
const reload = button('#reload')
const status = document.querySelector<HTMLElement>('#status')!
const displays = document.querySelector<HTMLElement>('#displays')!
const options = [...displays.querySelectorAll('button')]
const block = document.querySelector<HTMLElement>('#page')!
const hint = block.querySelector<HTMLElement>('.page__hint')!

let shown: Settings | undefined
let probe: PageProbe = { status: 'reading' }
let revision = 0,
  saving = false,
  reading = false,
  reconnected = false
let last = ''
let checked = false
let timer: ReturnType<typeof setTimeout> | undefined

function say(message = '', error = false) {
  status.textContent = message
  status.dataset.tone = error ? 'error' : 'idle'
}
function focusCurrent() {
  const active = options.find((b) => b.getAttribute('aria-pressed') === 'true')
  const target = !enabled.hidden
    ? enabled
    : !displays.hidden
      ? active
      : !reload.hidden
        ? reload
        : document.querySelector<HTMLElement>('#site')
  target?.focus({ preventScroll: true })
}
function render() {
  const view = pageView(probe, shown ?? { enabled: true, bilingual: false })
  const ready =
    probe.status === 'reply' && probe.reply.enabled && (view.kind === 'ok' || view.kind === 'part')
  const off = shown?.enabled === false
  enabled.hidden = !off
  enabled.disabled = saving
  displays.hidden = !shown || off || !ready
  if (shown && !off && view.kind === 'off') say()
  const current = probe.status === 'reply' ? probe.reply.display : undefined
  for (const b of options) {
    b.disabled = saving
    b.setAttribute('aria-pressed', String(b.dataset.display === current))
  }
  const waiting = !!shown && !off && !ready && (view.kind === 'ok' || view.kind === 'part')
  const text = off
    ? '已关闭'
    : waiting
      ? '正在启用…'
      : reconnected && probe.status === 'none'
        ? '仍未连接。刷新前请保存已填写的内容。'
        : view.hint
  const reconnect = probe.status === 'none' && !reconnected
  const action = !!shown && !off && view.action === 'reload'
  const key = JSON.stringify([view.kind, view.scope, text, action, reconnect, !!shown])
  if (last === key) return
  last = key
  const focus = reload === document.activeElement && !action
  block.dataset.kind = view.kind
  block.dataset.scope = view.scope
  block.hidden = !shown || (!off && ready && view.kind === 'ok')
  hint.textContent = text
  const icon = stateIcon(document, view.kind)
  icon.classList.add('page__icon')
  block.querySelector('.page__icon')?.remove()
  if (!off) block.prepend(icon)
  reload.hidden = !action
  reload.disabled = false
  reload.textContent = reconnect ? '重新连接' : '刷新页面'
  if (focus) focusCurrent()
}
// 保存与内容脚本接收设置有先后。每次外部变化至多延迟补查一次。
function check() {
  clearTimeout(timer)
  if (
    !shown ||
    probe.status !== 'reply' ||
    probe.reply.phase !== 'ready' ||
    probe.reply.enabled === shown.enabled ||
    checked
  )
    return
  checked = true
  timer = setTimeout(() => page.refresh(), 300)
}
const page = watchPage((next) => {
  probe = next
  if (next.status === 'reply') reconnected = false
  render()
  check()
})
function refresh() {
  checked = false
  clearTimeout(timer)
  page.refresh()
}
reload.onclick = () => {
  if (reload.disabled || reload.hidden) return
  reload.disabled = true
  if (probe.status === 'none' && !reconnected) {
    reconnected = true
    reload.textContent = '正在连接…'
    page.refresh(true)
  } else
    void page.reload().finally(() => {
      reload.disabled = false
    })
}
window.addEventListener(
  'pagehide',
  () => {
    clearTimeout(timer)
    page.dispose()
  },
  { once: true },
)
platform.subscribe((settings) => {
  const hadFocus = displays.contains(document.activeElement) || document.activeElement === enabled
  revision++
  say()
  retry.hidden = true
  shown = settings
  render()
  refresh()
  if (hadFocus && !saving) focusCurrent()
})
async function read() {
  if (reading) return
  reading = true
  const version = revision
  const focused = document.activeElement === retry
  retry.hidden = true
  say()
  try {
    const stored = await platform.read()
    if (version === revision) shown = stored
    render()
    check()
    if (focused) focusCurrent()
  } catch {
    if (!shown) {
      say('无法读取设置，请重试。', true)
      retry.hidden = false
      if (focused) retry.focus()
    }
  } finally {
    reading = false
  }
}
retry.onclick = () => void read()
void read()

async function save(trigger: HTMLButtonElement) {
  if (!shown || saving || trigger.hidden || trigger.getAttribute('aria-pressed') === 'true') return
  const restore = document.activeElement === trigger
  const version = revision
  const settings = shown
  const active = probe
  saving = true
  say()
  render()
  try {
    if (trigger === enabled) {
      await platform.write({ ...settings, enabled: true })
      if (revision === version) shown = { ...settings, enabled: true }
    } else {
      const display = trigger.dataset.display
      if (displays.hidden || active.status !== 'reply' || !isDisplay(display)) return
      const ok = await platform.ask(
        active.tabId,
        { type: DISPLAY_TYPE, v: 1, display },
        ASK_TIMEOUT_MS,
      )
      if (ok !== true) throw Error()
      if (revision === version && probe === active)
        probe = { ...active, reply: { ...active.reply, display } }
    }
    if (revision === version) refresh()
  } catch {
    if (revision === version) {
      say('未能更改设置，请重试。', true)
      if (trigger !== enabled) page.refresh()
    }
  } finally {
    saving = false
    render()
    if (
      restore &&
      (document.activeElement === document.body || document.activeElement === trigger)
    ) {
      if (trigger !== enabled && !displays.hidden) trigger.focus({ preventScroll: true })
      else focusCurrent()
    }
  }
}
for (const b of [...options, enabled]) b.onclick = () => void save(b)
if (document.querySelector('#current')) void openPopup(document, platform, guidePlatform)
