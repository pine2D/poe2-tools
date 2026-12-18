import { guideSite } from '../guide/sites'
import { startQuick } from './quick'

// 同站导航可能不会重载文档。换攻略先释放当前页，绝不沿用手动发送授权。
let path = ''
let session: ReturnType<typeof startQuick> | undefined
function navigate(allowAuto = true, rebuild = false) {
  if (document.readyState === 'loading') return
  if (!rebuild && path === location.pathname) return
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
          m: { action: string; path: string },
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
  if (s.id !== chrome.runtime.id || s.url !== chrome.runtime.getURL('popup.html')) return
  if (m.action === 'guide-location') {
    if (guideSite(location.href)) reply({ ok: true, url: location.origin + location.pathname })
    return
  }
  if (m.path !== location.pathname) return
  navigate()
  reply(session?.command(m.action) ?? { ok: false })
})
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  session?.preferences(changes as Record<string, { newValue?: unknown }>)
  if (
    'guideLocale' in changes ||
    'guideAuto' in changes ||
    'guide' in changes ||
    'guideDisabled' in changes
  ) {
    navigate(!('guideLocale' in changes || 'guide' in changes), true)
  }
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
