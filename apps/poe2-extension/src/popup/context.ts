import { ORB_1A_32_SVG_BODY } from '@poe2-tools/ui-theme/motif'
import { guideSite, type Locale, localeOf, sites } from '../guide/sites'
import type { platform } from '../platform'
import {
  normalizeSite,
  readSites,
  SITES_KEY,
  siteMatches,
  sitePermission,
} from '../selection/sites'
import { icon } from '../ui/icons'
import { setupGuideButton } from './guide-button'
import type { guidePlatform } from './guide-platform'
import { setupSelectionButton } from './selection-button'

export function pageContext(url: string) {
  const guide = guideSite(url)
  if (guide) return { kind: 'guide', guide, title: sites[guide][0] } as const
  const site = normalizeSite(url)
  if (site) return { kind: 'web', title: new URL(site.origin).hostname } as const
  if (url.startsWith('https://beta.craftofexile.com/'))
    return { kind: 'coe', title: 'Craft of Exile' } as const
  return {
    kind: 'restricted',
    title: url.startsWith('chrome:') ? '浏览器内部页' : '当前页面',
  } as const
}

export async function openPopup(
  doc: Document,
  host: typeof platform,
  api: typeof guidePlatform,
  localeChanged: (locale: Locale) => void,
) {
  const win = doc.defaultView!
  const get = <T extends HTMLElement = HTMLElement>(selector: string) =>
    doc.querySelector<T>(selector)!
  // 唯一图形源为仓库内生成工具共用的固定 SVG，不拼接页面、网址或设置内容。
  doc.querySelector('svg')!.innerHTML = ORB_1A_32_SVG_BODY
  get('#options').append(icon(doc, 'settings'))
  get('#site').append(icon(doc, 'next'))
  get('#begin').prepend(icon(doc, 'arrow'))
  get('#restricted p').prepend(icon(doc, 'lock'))
  const error = get('#popup-error')
  const fail = (text: string) => {
    error.hidden = false
    error.textContent = text
    get('#options').hidden = false
  }
  const close = () => win.close()
  async function show(locale: Locale) {
    get('.welcome').hidden = true
    get('#options').hidden = get('#locale').hidden = false
    get('#locale').textContent = locale === 'zh-TW' ? '台服繁体' : '国服简体'
    localeChanged(locale)
    const tab = await host.activeTab()
    const url = tab?.url ?? (await api.activeUrl()) ?? ''
    const ctx = pageContext(url)
    if (tab && api.openSettings)
      doc.addEventListener('click', (event) => {
        const anchor = (event.target as Element).closest<HTMLAnchorElement>('a[href^="sites.html"]')
        if (!anchor || event.defaultPrevented) return
        event.preventDefault()
        void api.openSettings(tab.id, anchor.hash).then(close, () => fail('无法打开设置，请重试。'))
      })
    const site = get<HTMLAnchorElement>('#site')
    const title = get('#current')
    title.textContent = ctx.title
    get('.context').hidden = false
    get('#' + ctx.kind).hidden = false
    site.hidden = ctx.kind === 'restricted' || ctx.kind === 'coe'
    if (ctx.kind === 'guide' && tab) {
      site.href = 'sites.html#native'
      const dispose = await setupGuideButton(
        doc,
        api,
        close,
        tab.id,
        new URL(url).pathname,
        ctx.guide,
      )
      win.addEventListener('pagehide', dispose, { once: true })
    } else if (ctx.kind === 'web' && tab) {
      const [mode, saved] = await Promise.all([api.read('readerSelection'), api.read(SITES_KEY)])
      get('#trigger').textContent =
        mode === 'key' ? '仅快捷键' : mode === 'auto' ? '选中即查本地' : '点击浮标'
      get('#trigger').append(icon(doc, 'next'))
      const always = get<HTMLAnchorElement>('#always')
      const rule = readSites(saved)
        .filter(({ origin, path }) => siteMatches({ origin, path }, url))
        .sort(
          (a, b) => Number(!!a.disabled) - Number(!!b.disabled) || a.path.length - b.path.length,
        )[0]
      if (rule) {
        const granted = await api.hasSite(sitePermission(rule))
        const scope = rule.path === '/' ? '整站' : '本目录'
        always.textContent = granted
          ? scope + (rule.disabled ? '已停用' : '已启用') + ' · 管理'
          : '权限已撤销 · 重新启用'
        always.href = 'sites.html#sites'
      } else {
        always.onclick = (e) => {
          e.preventDefault()
          void api.openAdd(tab.id).then(close, () => fail('无法打开站点设置，请重试。'))
        }
      }
      await setupSelectionButton(
        doc,
        { activeTab: async () => tab, selection: api.selection },
        close,
      )
    }
  }
  try {
    const prefs = await api.startup()
    // 升级前未切过服但已有配置的用户沿用国服默认值。
    if (Object.keys(prefs).length) {
      await show(localeOf(prefs.guideLocale))
      return
    }
    get('.welcome').hidden = false
    const choices = doc.querySelectorAll<HTMLButtonElement>('[data-realm]')
    let selected: Locale = 'zh-CN'
    for (const b of choices)
      b.onclick = () => {
        selected = localeOf(b.dataset.realm)
        for (const other of choices) other.setAttribute('aria-pressed', String(b === other))
      }
    const begin = get<HTMLButtonElement>('#begin')
    begin.onclick = async () => {
      begin.disabled = true
      for (const b of choices) b.disabled = true
      error.hidden = true
      try {
        await api.write('guideLocale', selected)
        await show(selected)
        if (doc.activeElement === doc.body || doc.activeElement === begin) get('#locale').focus()
      } catch {
        begin.disabled = false
        for (const b of choices) b.disabled = false
        fail('未能打开当前页面的设置，请重试。')
      }
    }
  } catch {
    fail('无法读取当前页面，请重新打开弹窗。')
  }
}
