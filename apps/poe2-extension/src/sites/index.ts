import { sites } from '../guide/sites'
import { platform } from '../platform'
import { readSites, SITES_KEY } from '../selection/sites'
import type { IconName } from '../ui/icons'
import { ask, button, cancelAsk, fail, feedback, make, note, sym } from './controls'
import { about, dataPanel, general, sitePanel, star } from './panels'
import { type Article, article, browser, focus, local, read, tasks } from './platform'
import { originIntent, type Panel, panels, routeOf } from './routes'
import { servicePanel } from './services'
import { createSitesView } from './view'
import './sites.css'

const permissions = browser.permissions
const readRules = async () => readSites((await local.get([SITES_KEY]))[SITES_KEY])
const rules = createSitesView(document, {
  read: readRules,
  write: (sites, base) =>
    navigator.locks.request('selection-sites', async () => {
      // 撤权和其他窗口的修改优先，不能用旧清单把已停用目录重新打开。
      if (JSON.stringify(base) !== JSON.stringify(await readRules())) throw Error('目录已更新')
      await local.set({ [SITES_KEY]: sites })
    }),
  request: (origins) => permissions.request({ origins }),
  contains: (origin) => permissions.contains({ origins: [origin] }),
  remove: (origin) => permissions.remove({ origins: [origin] }),
})
permissions.onRemoved.addListener(() => void rules.refresh())
const directory = rules.root.querySelector<HTMLInputElement>('input[type=url]')!
const icons: Record<Panel, IconName> = {
  general: 'settings',
  service: 'key',
  sites: 'book',
  data: 'lock',
  about: 'info',
}

async function open() {
  const self = await browser.tabs.getCurrent()
  let source = self?.openerTabId,
    original: Article | undefined
  let hash = location.hash,
    revision = 0,
    busy: Article[] = []
  let current:
    | {
        root: HTMLElement
        dirty?: () => boolean
        abort?: () => void
        updateTasks?: (locked: boolean) => void
        refreshAccess?: ReturnType<typeof servicePanel>['refreshAccess']
      }
    | undefined
  const recent = new Map<number, Article>()
  let visiting: Article | undefined
  const nav = make('nav', { 'aria-label': '设置分类' })
  const sidebar = make('aside', {}, make('div', { class: 'brand' }, star(), 'PoE2 中文助手'), nav)
  const title = make('h1', { tabindex: '-1' })
  const back = button('', goBack, 'link sourceReturn')
  back.hidden = true
  const split = make('div', { class: 'split', 'aria-hidden': 'true' }, make('i'))
  const body = make('div', { class: 'body' })
  const paper = make(
    'section',
    { class: 'paper', 'aria-label': '设置中心' },
    back,
    make('header', {}, title),
    split,
    feedback,
    body,
  )
  const footer = document.querySelector<HTMLElement>('footer')!
  const info = about(footer)
  footer.querySelector('p')?.remove()
  footer.hidden = false
  document.body.replaceChildren(make('main', { class: 'settingsFrame' }, sidebar, paper))
  for (const id of Object.keys(panels) as Panel[]) {
    const link = make('a', { href: '#' + id }, sym(icons[id]), panels[id])
    link.onclick = (event) => {
      event.preventDefault()
      go('#' + id)
    }
    nav.append(link)
  }
  const dirty = () => !!current?.dirty?.()
  function leave(next: () => void) {
    ask(
      split,
      '放弃未保存的修改？',
      '已保存的设置会保留。正在进行的测试将取消。',
      '放弃修改',
      next,
      { risk: true },
    )
  }
  const go = (next: string) => {
    if (next === hash || next === '#' + routeOf(hash)) return
    if (dirty()) leave(() => void render(next).catch(fail))
    else void render(next).catch(fail)
  }
  async function origin(id?: number) {
    source = id
    original = undefined
    back.hidden = true
    if (id === undefined || id === self?.id) return
    const tab = await browser.tabs.get(id).catch(() => undefined)
    if (!tab) return
    original = await article(id)
    let name = '原网页'
    if (original) name = original.title || sites[original.site][0] + ' 攻略'
    else if (tab.url?.startsWith('https://beta.craftofexile.com/')) name = 'Craft of Exile'
    else if (tab.url?.startsWith('https://')) name = new URL(tab.url).hostname
    else if (tab.url && !tab.url.startsWith('http:')) return
    back.replaceChildren(sym('previous'), make('span', {}, '返回' + name))
    back.title = '返回' + name
    back.hidden = false
  }
  async function visit(item: Article, handle = false) {
    const live = await article(item.id, handle ? item.stamp : undefined)
    if (live?.stamp !== item.stamp) {
      recent.delete(item.id)
      if (item === original) back.hidden = true
      throw Error('这篇攻略已关闭或切换。')
    }
    if (handle) visiting = item
    await focus(item.id)
  }
  async function goBack() {
    if (source === undefined || back.hidden) return
    if (original) await visit(original)
    else await focus(source)
  }
  function taskList(message: string, stopped = false) {
    const list = make('div', { class: stopped ? 'taskList recent' : 'taskList' })
    const items = stopped
      ? [...recent.values()].filter((r) => !busy.some((b) => b.id === r.id))
      : busy
    list.dataset.message = message
    if (!items.length) {
      list.hidden = true
      return list
    }
    list.append(make('strong', {}, message))
    for (const item of items) {
      const b = button(
        '',
        async () => {
          try {
            await visit(item, !stopped)
          } finally {
            if (stopped && !recent.has(item.id)) {
              b.remove()
              list.hidden = !list.querySelector('button')
            }
          }
        },
        'task',
      )
      const label = stopped
        ? '已停止'
        : item.ending
          ? '正在收尾'
          : item.ask
            ? '待确认'
            : item.paused
              ? '已暂停'
              : '翻译中'
      b.disabled = !!item.ending && !stopped
      b.dataset.tab = String(item.id)
      b.append(
        make('span', {}, item.title || sites[item.site][0]),
        make('span', {}, label + ' · ' + item.done + ' / ' + item.total, sym('next')),
      )
      list.append(b)
    }
    return list
  }
  let timer = 0,
    checkId = 0
  async function check(force = false) {
    const id = ++checkId
    clearTimeout(timer)
    if (document.hidden && !force) return
    const active = await tasks()
    if (id !== checkId) return
    const changed = !!busy.length !== !!active.length
    const update = JSON.stringify(active) !== JSON.stringify(busy)
    busy = active
    for (const b of busy) if (!b.ending) recent.delete(b.id)
    if (changed || force) current?.updateTasks?.(!!busy.length)
    if (update || force) {
      for (const list of body.querySelectorAll<HTMLElement>('.taskList[data-message]')) {
        const index = [...list.querySelectorAll('button')].findIndex(
          (b) => b === document.activeElement,
        )
        const next = taskList(list.dataset.message ?? '', list.classList.contains('recent'))
        list.replaceWith(next)
        if (index >= 0) next.querySelectorAll('button')[index]?.focus({ preventScroll: true })
      }
    }
    if (busy.length && !document.hidden)
      timer = window.setTimeout(() => void check().catch(fail), 1800)
  }
  async function render(next: string, initial = false) {
    cancelAsk()
    const token = ++revision
    const active = routeOf(next)
    const state = await read()
    if (token !== revision) return
    current?.abort?.()
    note('')
    hash = next
    if (next !== location.hash) history.replaceState(null, '', location.pathname + next)
    for (const link of nav.querySelectorAll('a')) {
      if (link.hash === '#' + active) link.setAttribute('aria-current', 'page')
      else link.removeAttribute('aria-current')
    }
    title.textContent = panels[active]
    document.title = panels[active] + ' · PoE2 中文助手'
    switch (active) {
      case 'general':
        current = general(state, taskList)
        break
      case 'service':
        current = servicePanel({
          initial: state,
          tasks: taskList,
          recent: () => taskList('刚刚停止的攻略', true),
          goSites: () => go('#native'),
          dirtyGuard: leave,
          backAfterSave: async () => {
            if (hash === '#guide' && !back.hidden) await goBack()
          },
        })
        break
      case 'data':
        current = await dataPanel(state, taskList)
        break
      case 'about':
        current = { root: info }
        break
      case 'sites': {
        rules.reset()
        if (next === '#add' && source === undefined) rules.add()
        if (next === '#add' && source !== undefined) {
          const tab = await browser.tabs.get(source).catch(() => undefined)
          rules.add(tab?.url)
        }
        const initialUrl = directory.value
        current = {
          ...(await sitePanel(state, rules.root, taskList, () => go('#service'))),
          dirty: () => !!directory.value && directory.value !== initialUrl,
        }
      }
    }
    if (token !== revision) return
    body.replaceChildren(current.root)
    if (active !== 'service' && active !== 'about') body.append(taskList('刚刚停止的攻略', true))
    if (!initial) title.focus({ preventScroll: true })
    window.scrollTo(0, 0)
    await check(true)
    if (next === '#trigger') body.querySelector<HTMLInputElement>('input:checked')?.focus()
    if (next === '#coe') body.querySelector<HTMLElement>('#coe-assistant')?.focus()
    if (next === '#add') directory.focus()
    if (next === '#sites') rules.root.scrollIntoView({ block: 'start' })
  }
  await origin(source)
  await render(location.hash, true)
  browser.tabs.onActivated.addListener(({ tabId }) => {
    if (tabId === self?.id) void check(true).catch(fail)
  })
  browser.tabs.onRemoved.addListener((id) => {
    if (id === source) back.hidden = true
    recent.delete(id)
    const list = body.querySelector<HTMLElement>('.recent')
    list?.querySelector('[data-tab="' + id + '"]')?.remove()
    if (list && !list.querySelector('button')) list.hidden = true
    if (visiting?.id === id) visiting = undefined
    if (busy.some((a) => a.id === id)) void check().catch(fail)
  })
  window.addEventListener('hashchange', () => {
    const next = location.hash
    history.replaceState(null, '', location.pathname + hash)
    go(next)
  })
  window.addEventListener('beforeunload', (e) => {
    if (dirty()) e.preventDefault()
  })
  window.addEventListener('pagehide', () => {
    current?.abort?.()
    clearTimeout(timer)
  })
  platform.subscribe(({ enabled }) =>
    body.querySelector('#coe-assistant')?.setAttribute('aria-checked', String(enabled)),
  )
  let accessRevision = 0
  async function refresh() {
    const panel = current,
      id = ++accessRevision
    if (!panel?.refreshAccess) return
    const state = await read()
    if (id === accessRevision && current === panel) panel.refreshAccess(state)
  }
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && SITES_KEY in changes) void rules.refresh()
    if (
      area === 'local' &&
      [
        'guideAuto',
        'guideDisabled',
        'readerConsent',
        'readerGuideConsent',
        'readerSelectionConsent',
        'pausedGuideSites',
      ].some((key) => key in changes)
    )
      void refresh().catch(fail)
  })
  window.addEventListener('focus', () => {
    void refresh().catch(fail)
    void check().catch(fail)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(timer)
      return
    }
    void check().catch(fail)
    void refresh().catch(fail)
  })
  browser.runtime.onMessage.addListener((m, s, reply) => {
    if (s.id !== browser.runtime.id || self?.id === undefined) return
    const returning = m.type === 'return-options' && visiting && s.tab?.id === visiting.id
    if (
      !returning &&
      (m.type !== 'focus-options' || !s.url?.startsWith(browser.runtime.getURL('')))
    )
      return
    const tab = self.id
    void (async () => {
      if (returning && visiting) {
        if (m.stopped) recent.set(visiting.id, visiting)
        visiting = undefined
      }
      if (originIntent({ dirty: dirty(), returning: !!returning }) === 'replace') {
        await origin(m.openerTabId)
        await render(m.hash)
      } else {
        if (!returning && dirty()) {
          const hint = make('div', { class: 'toast', role: 'status' }, '已保留未保存的修改')
          document.body.append(hint)
          setTimeout(() => hint.remove(), 3000)
        }
        await refresh()
        await check(true)
      }
      await focus(tab)
    })().then(
      () => reply(true),
      (e) => {
        fail(e)
        reply(false)
      },
    )
    return true
  })
}
void open().catch(() =>
  document.body.prepend(make('p', { role: 'alert' }, '无法读取设置，请重新打开扩展选项。')),
)
