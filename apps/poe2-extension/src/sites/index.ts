import { guideChrome } from '../guide/chrome'
import { el } from '../guide/dom'
import { serviceSettings } from '../guide/settings'
import { sites as guideSites, localeOf } from '../guide/sites'
import { createIdbStore } from '../guide/store/idb'

import { normalizeSite, readSites, SITES_KEY, siteKey } from '../selection/sites'
import { createSitesView } from './view'
import '../guide/guide.css'
import './sites.css'

declare const chrome: {
  runtime: { getManifest(): { version: string } }
  tabs: {
    getCurrent(): Promise<{ openerTabId?: number } | undefined>
    get(id: number): Promise<{ url?: string }>
  }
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
document.body.prepend(view.root)
const version = document.querySelector('#version')
if (version) version.textContent = '版本 ' + chrome.runtime.getManifest().version
// 用户选择“始终启用”后只预填来源路径。查询串和片段不进入设置地址或历史。
async function prefill() {
  const opener = (await chrome.tabs.getCurrent())?.openerTabId
  if (opener === undefined) return
  const site = normalizeSite((await chrome.tabs.get(opener)).url ?? '')
  const input = view.root.querySelector<HTMLInputElement>('input[type=url]')
  if (!site || !input || input.value || location.hash !== '#add') return
  input.value = siteKey(site)
  if (document.activeElement === document.body) input.focus()
}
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
  const back = el(
    document,
    'button',
    { class: 'pt-btn', type: 'button', hidden: !fromGuide },
    '返回攻略',
  )
  back.onclick = () => window.close()
  const { settings, fillSettings } = serviceSettings(store, guideChrome.writePrefs, {
    standalone: true,
    loaded() {},
    cleared() {},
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
  const note = el(document, 'p', { role: 'status', class: 'choice-message' })
  function choices(
    title: string,
    values: string[][],
    selected: string,
    save: (value: string) => Promise<void>,
    requiresIdle = false,
  ) {
    const box = el(document, 'div', { role: 'group', 'aria-label': title, class: 'choices' })
    for (const [value, label] of values) {
      if (!label || !value) continue
      const button = el(
        document,
        'button',
        { type: 'button', 'aria-pressed': String(value === selected) },
        label,
      )
      button.onclick = async () => {
        if (box.ariaBusy === 'true' || button.getAttribute('aria-pressed') === 'true') return
        box.ariaBusy = 'true'
        note.textContent = ''
        try {
          if (requiresIdle) {
            try {
              await guideChrome.requireIdle()
            } catch (e) {
              note.textContent = (e as Error).message
              return
            }
          }
          await save(value)
          for (const item of box.children)
            item.setAttribute('aria-pressed', String(item === button))
        } catch {
          note.textContent = '未能保存' + title + '，请重试。'
        } finally {
          box.removeAttribute('aria-busy')
        }
      }
      box.append(button)
    }
    return el(document, 'div', { class: 'option-row' }, el(document, 'strong', {}, title), box)
  }
  native.append(
    el(document, 'h1', {}, '攻略汉化'),
    choices(
      '游戏服务器',
      [
        ['zh-CN', '国服简体'],
        ['zh-TW', '台服繁体'],
      ],
      localeOf(await read('guideLocale')),
      (v) => write('guideLocale', v),
      true,
    ),
    choices(
      '最大并发请求数',
      [1, 2, 3, 4, 5, 6].map((n) => [String(n), String(n)]),
      String((await read('guideMaximum')) ?? 6),
      (v) => write('guideMaximum', Number(v)),
    ),
    choices(
      '划词方式',
      [
        ['flag', '点击浮标'],
        ['auto', '选中即查本地'],
        ['key', '仅快捷键'],
      ],
      String((await read('readerSelection')) ?? 'flag'),
      (v) => write('readerSelection', v),
    ),
    note,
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
    local.setAttribute('aria-label', name + ' 本地汉化')
    auto.setAttribute('aria-label', name + ' 自动 AI 翻译')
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
    clear.setAttribute('aria-label', '清除 ' + name + ' 缓存')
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
      location.hash === '#sites' || location.hash === '#add'
        ? 'sites'
        : location.hash === '#native'
          ? 'native'
          : 'service'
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
  if (location.hash === '#add') void prefill().catch(() => {})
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
