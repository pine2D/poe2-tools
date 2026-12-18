import { guideChrome } from '../guide/chrome'
import { el } from '../guide/dom'
import { serviceSettings } from '../guide/settings'
import { sites as guideSites, localeOf } from '../guide/sites'
import { createIdbStore } from '../guide/store/idb'

import { readSites, SITES_KEY } from '../selection/sites'
import { createSitesView } from './view'
import '../guide/guide.css'
import './sites.css'

declare const chrome: {
  storage: {
    local: {
      get(key: string): Promise<Record<string, unknown>>
      set(value: Record<string, unknown>): Promise<void>
    }
  }
  permissions: {
    request(value: { origins: string[] }): Promise<boolean>
    contains(value: { origins: string[] }): Promise<boolean>
    remove(value: { origins: string[] }): Promise<boolean>
    onRemoved: { addListener(fn: () => void): void }
  }
}
const view = createSitesView(document, {
  read: async () => readSites((await chrome.storage.local.get(SITES_KEY))[SITES_KEY]),
  write: (sites) => chrome.storage.local.set({ [SITES_KEY]: sites }),
  request: (origins) => chrome.permissions.request({ origins }),
  contains: (origin) => chrome.permissions.contains({ origins: [origin] }),
  remove: (origin) => chrome.permissions.remove({ origins: [origin] }),
})
document.body.append(view.root)
chrome.permissions.onRemoved.addListener(() => {
  void view.refresh()
})

async function showOptions() {
  const prefs = await guideChrome.readPrefs()
  const store = createIdbStore({
    factory: indexedDB,
    capacityBytes: prefs.cacheLimitMb * 1024 * 1024,
    now: Date.now,
  })
  const fromGuide = location.hash === '#guide'
  const back = el(document, 'button', { class: 'pt-btn', type: 'button', hidden: true }, '返回攻略')
  back.onclick = () => window.close()
  const { settings, fillSettings } = serviceSettings(store, guideChrome.writePrefs, {
    standalone: true,
    loaded() {},
    cleared() {
      back.hidden = true
    },
    close() {},
    async saved() {
      back.hidden = !fromGuide
    },
  })
  const service = settings.root
  service.classList.add('sites-settings')
  service.querySelector('.settings-actions')?.append(back)
  const nav = el(document, 'nav', { 'aria-label': '扩展设置', class: 'options-nav' })
  const native = el(document, 'section', { class: 'native-settings sites-settings' })
  const read = async (key: string) => (await chrome.storage.local.get(key))[key]
  const write = (key: string, value: unknown) => chrome.storage.local.set({ [key]: value })
  const locale = el(
    document,
    'select',
    { 'aria-label': '翻译语言' },
    el(document, 'option', { value: 'zh-CN' }, '国服简体'),
    el(document, 'option', { value: 'zh-TW' }, '台服繁体'),
  )
  locale.value = localeOf(await read('guideLocale'))
  locale.onchange = () => void write('guideLocale', locale.value)
  const limit = el(
    document,
    'select',
    { 'aria-label': '最大并发请求数' },
    ...[1, 2, 3, 4, 5, 6].map((n) => el(document, 'option', { value: String(n) }, String(n))),
  )
  limit.value = String((await read('guideMaximum')) ?? 6)
  limit.onchange = () => void write('guideMaximum', Number(limit.value))
  native.append(
    el(document, 'label', {}, '翻译语言 ', locale),
    el(document, 'label', {}, '最大并发请求数 ', limit),
  )
  const usage = el(document, 'p')
  async function refreshUsage() {
    usage.textContent = `译文缓存 ${((await store.usage()) / 1048576).toFixed(2)} MB`
  }
  await refreshUsage()
  native.append(usage)
  for (const [site, [name]] of Object.entries(guideSites)) {
    const local = el(document, 'input', { type: 'checkbox' })
    const auto = el(document, 'input', { type: 'checkbox' })
    const list = async (key: string) => ((await read(key)) ?? []) as string[]
    async function set(key: string, on: boolean) {
      const values = new Set(await list(key))
      if (on) values.add(site)
      else values.delete(site)
      await write(key, [...values])
    }
    local.checked = !(await list('guideDisabled')).includes(site)
    auto.checked = (await list('guideAuto')).includes(site)
    auto.disabled = !local.checked
    local.onchange = async () => {
      auto.disabled = !local.checked
      if (!local.checked) {
        auto.checked = false
        await set('guideAuto', false)
      }
      await set('guideDisabled', !local.checked)
    }
    auto.onchange = () => {
      if (
        auto.checked &&
        !confirm(`自动将 ${name} 攻略正文发送到所选翻译服务，可能产生费用。开启自动翻译？`)
      ) {
        auto.checked = false
        return
      }
      void set('guideAuto', auto.checked)
    }
    const clear = el(document, 'button', { type: 'button', class: 'pt-btn' }, '清除缓存')
    clear.onclick = async () => {
      if (confirm(`清除 ${name} 的攻略译文缓存？`)) {
        await store.clearCache(site)
        await refreshUsage()
      }
    }
    native.append(
      el(
        document,
        'div',
        {},
        el(document, 'strong', {}, name),
        el(document, 'label', {}, local, '本地汉化'),
        el(document, 'label', {}, auto, '自动 AI 翻译'),
        clear,
      ),
    )
  }
  const sections = [
    ['native', '攻略汉化', native],
    ['service', '翻译服务与 Key', service],
    ['sites', '自动划词站点', view.root],
  ] as const
  for (const [id, title] of sections) nav.append(el(document, 'a', { href: `#${id}` }, title))
  const select = () => {
    const current =
      location.hash === '#sites' ? 'sites' : location.hash === '#native' ? 'native' : 'service'
    for (const [id, , root] of sections) {
      const active = current === id
      root.hidden = !active
      const link = nav.querySelector(`a[href="#${id}"]`)
      if (active) link?.setAttribute('aria-current', 'page')
      else link?.removeAttribute('aria-current')
    }
  }
  await fillSettings()
  document.body.prepend(nav, service, native)
  select()
  window.addEventListener('hashchange', select)
  window.addEventListener('beforeunload', (e) => {
    if (service.querySelector('.unsaved-service:not([hidden]),.unsaved-limits:not([hidden])'))
      e.preventDefault()
  })
}
view.root.hidden = location.hash !== '#sites'
void showOptions().catch(() => {
  view.root.hidden = false
  document.body.prepend(
    el(document, 'p', { role: 'alert' }, '无法读取翻译服务设置，请重新打开扩展选项。'),
  )
})
