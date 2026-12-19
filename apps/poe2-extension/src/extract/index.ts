import { guideSite } from '../guide/sites'
import { startQuick } from './quick'

// 同站导航可能不会重载文档。换攻略先释放当前页，绝不沿用手动发送授权。
let path = ''
let articleId = crypto.randomUUID()
let session: ReturnType<typeof startQuick> | undefined
function navigate(allowAuto = true, rebuild = false) {
  if (document.readyState === 'loading') return
  if (!rebuild && path === location.pathname) return
  if (path !== location.pathname) articleId = crypto.randomUUID()
  const original = path === location.pathname && session?.original
  session?.close()
  session = undefined
  path = location.pathname
  const site = guideSite(location.href)
  if (site) session = startQuick(site, allowAuto, original)
}
declare const chrome: {
  runtime: {
    sendMessage(m: object): Promise<unknown>
    id: string
    getURL(path: string): string
    onMessage: {
      addListener(
        fn: (
          m: { action: string; path: string; popup?: boolean; stamp?: string; remember?: boolean },
          s: { id: string; url: string },
          reply: (v: unknown) => void,
        ) => void,
      ): void
    }
  }
  storage: {
    onChanged: { addListener(fn: (changes: Record<string, unknown>, area: string) => void): void }
  }
}
chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (s.id === chrome.runtime.id && s.url?.split('#')[0] === chrome.runtime.getURL('sites.html')) {
    const site = guideSite(location.href)
    if (!site || (m.action !== 'reader-summary' && m.action !== 'reader-return')) return
    navigate()
    if (m.action === 'reader-return' && m.stamp === articleId) session?.showReturn()
    const state = session?.popup('status')
    reply({
      site,
      stamp: articleId,
      title: document.title.slice(0, 120),
      paused: state?.paused,
      ending: state?.ending,
      active: state?.active,
      ask: !!state?.offer,
      done: state?.done,
      total: state?.total,
    })
    return
  }
  if (s.id !== chrome.runtime.id || s.url !== chrome.runtime.getURL('popup.html')) return
  if (m.action === 'guide-location') {
    if (guideSite(location.href)) reply({ ok: true, url: location.origin + location.pathname })
    return
  }
  if (m.path !== location.pathname) return
  navigate()
  reply(
    (m.popup ? session?.popup(m.action, m.stamp, m.remember) : session?.command(m.action)) ?? {
      ok: false,
    },
  )
})
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  session?.preferences(changes as Record<string, { newValue?: unknown }>)
  const site = guideSite(location.href)
  const membershipChanged = (key: string) => {
    const change = changes[key] as { oldValue?: unknown; newValue?: unknown } | undefined
    const includes = (value: unknown) => Array.isArray(value) && value.includes(site)
    return includes(change?.oldValue) !== includes(change?.newValue)
  }
  const changed =
    'guideLocale' in changes || 'guide' in changes || 'readerServiceRevision' in changes
  if (
    session &&
    ('readerServiceRevision' in changes || 'guide' in changes) &&
    !('guideLocale' in changes) &&
    !('readerClearRevision' in changes) &&
    !membershipChanged('guideDisabled')
  ) {
    session.refreshService()
    return
  }
  // 自动授权只影响之后打开的攻略，撤销时由当前会话停止跟随。
  if (site && (changed || membershipChanged('guideDisabled'))) navigate(false, true)
})
let timer = 0
function resume() {
  navigate()
  clearInterval(timer)
  timer = window.setInterval(navigate, 650)
}
window.addEventListener('pagehide', () => {
  clearInterval(timer)
  session?.close()
  session = undefined
  path = ''
})
window.addEventListener('pageshow', resume)
if (document.readyState === 'loading') {
  if (guideSite(location.href))
    void chrome.runtime.sendMessage({ type: 'quick-warm' }).catch(() => {})
  document.addEventListener('DOMContentLoaded', resume, { once: true })
} else resume()
