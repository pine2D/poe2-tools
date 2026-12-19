import type { GuideDictionary } from '@poe2-tools/guide-core'
import { createGameLexicon, type Term } from '@poe2-tools/l10n-core'
import { clearOriginalHistory, prefsFrom, readerUsageKey } from '../guide/prefs'
import { guideEngine } from '../guide/runtime'
import { translateSelection } from '../guide/selection'
import { guideSite, type Locale, localeOf } from '../guide/sites'
import { createIdbStore } from '../guide/store/idb'
import {
  changedPaths,
  disableRevoked,
  readSites,
  SITES_KEY,
  siteMatches,
  sitePermission,
} from '../selection/sites'
import { openSettings } from '../sites/routes'
import { createSelectionBroker, type SelectionPort, type Sender } from './broker'
import { pool } from './pool'
import { readerBusy, runQuick } from './quick'

interface BackgroundChrome {
  runtime: {
    id: string
    sendMessage(m: object): Promise<unknown>
    getURL(path: string): string
    onMessage: {
      addListener(
        callback: (
          message: unknown,
          sender: Sender,
          reply: (result: unknown) => void,
        ) => boolean | undefined,
      ): void
    }
    onStartup: { addListener(callback: () => void): void }
    onInstalled: { addListener(callback: () => void): void }
    onConnect: { addListener(callback: (port: SelectionPort) => void): void }
  }
  permissions: {
    contains(value: { origins: string[] }): Promise<boolean>
    onRemoved: { addListener(callback: () => void): void }
    onAdded: { addListener(callback: () => void): void }
  }
  storage: {
    onChanged: {
      addListener(
        callback: (
          changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
          area: string,
        ) => void,
      ): void
    }
    local: {
      get(key: string | string[] | null): Promise<Record<string, unknown>>
      getKeys?(): Promise<string[]>
      set(value: Record<string, unknown>): Promise<void>
      remove(keys: string[]): Promise<void>
    }
    session: {
      get(key: string | string[] | null): Promise<Record<string, unknown>>
      getKeys?(): Promise<string[]>
      set(value: Record<string, unknown>): Promise<void>
      remove(key: string | string[]): Promise<void>
    }
  }
  scripting: {
    executeScript(injection: {
      target: { tabId: number; documentIds?: string[] }
      files?: string[]
      args?: string[]
      func?: (() => unknown) | ((name: string) => void)
    }): Promise<Array<{ documentId: string; result?: unknown }>>
  }
  tabs: {
    create(options: { url: string; openerTabId: number }): Promise<unknown>
    query(query: Record<string, never>): Promise<Array<{ id?: number; url?: string }>>
    get(id: number): Promise<{ id?: number; url?: string }>
    sendMessage(id: number, message: unknown, options: { documentId: string }): Promise<unknown>
    onUpdated: {
      addListener(callback: (id: number, change: { status?: string; url?: string }) => void): void
    }
    onRemoved: { addListener(callback: (id: number) => void): void }
  }
}
declare const chrome: BackgroundChrome

const json = async <T>(file: string): Promise<T> => {
  const response = await fetch(chrome.runtime.getURL(file))
  if (!response.ok) throw Error('包内词典读取失败')
  return response.json() as Promise<T>
}
const assets = new Map<Locale, ReturnType<typeof readAssets>>()
async function readAssets(locale: Locale) {
  const suffix = locale === 'zh-TW' ? '-tw' : ''
  const [dictionary, stats] = await Promise.all([
    json<GuideDictionary>(`assets/guide-dictionary${suffix}.json`),
    json<{ terms: Term[]; hash: string; ruleVersion: string }>(`assets/guide-stats${suffix}.json`),
  ])
  const lexicon = createGameLexicon(stats.terms)
  return {
    dictionary,
    stats: { hash: stats.hash, ruleVersion: stats.ruleVersion, resolve: lexicon.resolveStat },
  }
}
const grantKey = (tabId: number) => `selection:${tabId}`
const allowedAutomatic = async (url: string) => {
  // 已适配的攻略由阅读器管理，关闭本地汉化后只保留用户主动开启的本页划词。
  if (guideSite(url)) return false
  const sites = readSites((await chrome.storage.local.get(SITES_KEY))[SITES_KEY])
  const site = sites.find((s) => siteMatches(s, url))
  return !!site && chrome.permissions.contains({ origins: [sitePermission(site)] })
}
// 只允许当前已连接的攻略主文档；换页、禁用和断开立即失效。
const guides = new Map<string, SelectionPort>()
const broker = createSelectionBroker({
  guideAllowed(sender) {
    return (
      !!sender.documentId &&
      guides.get(sender.documentId)?.sender?.tab?.id === sender.tab?.id &&
      guides.has(sender.documentId)
    )
  },
  automatic: {
    allowed: allowedAutomatic,
    async getUrl(tabId) {
      const key = `${grantKey(tabId)}:auto`
      const value = (await chrome.storage.session.get(key))[key]
      return typeof value === 'string' ? value : null
    },
    async getPaused(tabId) {
      const key = `${grantKey(tabId)}:paused`
      const value = (await chrome.storage.session.get(key))[key]
      return typeof value === 'string' ? value : null
    },
    async getPath(tabId) {
      const key = grantKey(tabId) + ':path'
      const value = (await chrome.storage.session.get(key))[key]
      return typeof value === 'string' ? value : undefined
    },
    async setPaused(tabId, documentId, path) {
      const scope = grantKey(tabId) + ':path'
      if (path) await chrome.storage.session.set({ [scope]: path })
      else await chrome.storage.session.remove(scope)
      const key = `${grantKey(tabId)}:paused`
      if (documentId) await chrome.storage.session.set({ [key]: documentId })
      else await chrome.storage.session.remove(key)
    },
  },
  extensionId: chrome.runtime.id,
  popupUrl: chrome.runtime.getURL('popup.html'),
  async getGrant(tabId) {
    const key = grantKey(tabId),
      value = (await chrome.storage.session.get(key))[key]
    return typeof value === 'string' ? value : null
  },
  async setGrant(tabId, documentId, automaticUrl) {
    const key = grantKey(tabId)
    if (documentId) await chrome.storage.session.set({ [key]: documentId })
    else await chrome.storage.session.remove(key)
    if (automaticUrl) await chrome.storage.session.set({ [`${key}:auto`]: automaticUrl })
    else await chrome.storage.session.remove(`${key}:auto`)
  },
  async probe(tabId) {
    const [page] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => location.href,
    })
    if (!page || typeof page.result !== 'string') throw Error('页面不可用')
    return { documentId: page.documentId, url: page.result }
  },
  async inject(tabId, documentId) {
    await chrome.scripting.executeScript({
      target: { tabId, documentIds: [documentId] },
      files: ['selection.js'],
    })
  },
  async disable(tabId, documentId) {
    // 撤销 host 权限后不能 executeScript；已注入的隔离脚本仍可接收扩展消息清理。
    await chrome.tabs
      .sendMessage(tabId, { type: 'selection-deactivate' }, { documentId })
      .catch(() => {})
  },
  async run(block, signal, action, expected, remember) {
    const d = await dependencies()
    const engine = await d.engine()
    const host = engine?.host ?? engine?.provider ?? ''
    const receiver =
      host === 'api.deepseek.com'
        ? 'DeepSeek'
        : host === 'generativelanguage.googleapis.com'
          ? 'Google Gemini'
          : host
    const target = JSON.stringify([d.locale, host, (await d.prefs()).serviceId])
    if (action !== 'lookup' && expected !== target)
      return {
        ok: false,
        message: '翻译服务已更换，请重新确认。',
        needsAction: true,
        receiver,
        target,
        setup: !engine,
      }
    const result = await translateSelection(
      block,
      {
        ...d,
        engine: async () =>
          engine && {
            ...engine,
            runner: {
              run: (messages, onText, s) =>
                pool.submit(
                  () => -1,
                  () => engine.runner.run(messages, onText, s),
                  engine.origin,
                ),
            },
          },
      },
      signal,
      action,
    )
    if ((result.ok && result.explainable) || (!result.ok && result.needsAction))
      return { ...result, target, receiver, setup: !engine }
    if (remember && result.ok && (result.origin === 'engine' || result.origin === 'explanation')) {
      // 译文可能在换服或换服务后才送达。只给本次确认的服务写免确认。
      await navigator.locks
        .request('guide-settings', async () => {
          const local = chrome.storage.local
          const current = await local.get(['guideLocale', 'guide'])
          if (
            !signal.aborted &&
            localeOf(current.guideLocale) === d.locale &&
            prefsFrom(current.guide).serviceId === (await d.prefs()).serviceId
          )
            await local.set({ readerSelectionConsent: true })
        })
        .catch(() => {})
    }
    return result
  },
})
let readerStore: ReturnType<typeof createIdbStore> | undefined
let readerCapacity = 0
async function dependencies(selected?: Locale) {
  const locale = selected ?? localeOf((await chrome.storage.local.get('guideLocale')).guideLocale)
  const prefs = prefsFrom((await chrome.storage.local.get('guide')).guide)
  if (!readerStore || readerCapacity !== prefs.cacheLimitMb) {
    readerCapacity = prefs.cacheLimitMb
    readerStore = createIdbStore({
      factory: indexedDB,
      capacityBytes: prefs.cacheLimitMb * 1024 * 1024,
      now: Date.now,
    })
  }
  const store = readerStore
  if (!assets.has(locale))
    assets.set(
      locale,
      readAssets(locale).catch((e) => {
        assets.delete(locale)
        throw e
      }),
    )
  const loaded = assets.get(locale)
  if (!loaded) throw Error()
  const { dictionary, stats } = await loaded
  return {
    dictionary: async () => dictionary,
    stats,
    locale,
    store,
    prefs: async () => prefs,
    engine: () => guideEngine(prefs, store),
    random: () => crypto.randomUUID().replaceAll('-', ''),
  }
}
chrome.runtime.onConnect.addListener((port) => {
  if (!port.name.startsWith('native:')) return broker.connect(port)
  const sender = port.sender
  const site = guideSite(port.name.slice(7))
  if (
    !site ||
    sender?.tab?.id === undefined ||
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    !sender.documentId ||
    !sender.url ||
    new URL(sender.url).origin !== new URL(port.name.slice(7)).origin
  )
    return port.disconnect()
  const docId = sender.documentId
  const tabId = sender.tab.id
  guides.set(docId, port)
  port.onDisconnect.addListener(() => {
    if (guides.get(docId) === port) guides.delete(docId)
  })
  void chrome.storage.local.get('guideMaximum').then((v) => pool.setMaximum(v.guideMaximum))
  void chrome.storage.local
    .get('guideLocale')
    .then(async (settings) => {
      const locale = localeOf(settings.guideLocale)
      const key = await readerUsageKey(tabId, port.name.slice(7))
      const prior = (await chrome.storage.session.get(key))[key]
      const initial =
        typeof prior === 'number' && Number.isSafeInteger(prior) && prior > 0 ? prior : 0
      if (guides.get(docId) !== port) return
      runQuick(port, () => dependencies(locale), site, locale, {
        initial,
        save(used) {
          void chrome.storage.session.set({ [key]: used })
        },
      })
      port.postMessage({ type: 'ready', locale, used: initial })
    })
    .catch(() => port.disconnect())
})
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const m = message as { type?: string } | null
  if (!m || sender.id !== chrome.runtime.id) return
  if (m.type === 'reader-busy' && sender.url?.startsWith(chrome.runtime.getURL(''))) {
    reply({ busy: readerBusy() })
    return
  }
  const fromGuide =
    sender.frameId === 0 && !!sender.documentId && !!sender.url?.startsWith('https://')
  if (fromGuide && sender.tab?.id !== undefined && m.type === 'quick-warm') {
    const site = guideSite(sender.url ?? '')
    if (!site) return
    void chrome.storage.local
      .get('guideDisabled')
      .then(async (v) => {
        if (!Array.isArray(v.guideDisabled) || !v.guideDisabled.includes(site))
          await (await dependencies()).store.usage()
      })
      .then(
        () => reply({ ok: true }),
        () => reply({ ok: false }),
      )
    return true
  }
  if (
    sender.frameId === 0 &&
    sender.documentId &&
    /^https?:\/\//.test(sender.url ?? '') &&
    sender.tab?.id !== undefined &&
    m.type === 'quick-settings'
  ) {
    void openSettings(chrome, sender.tab.id, '#guide', sender.tab.windowId).then(
      () => reply({ ok: true }),
      () => reply({ ok: false }),
    )
    return true
  }
})
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (
    !message ||
    typeof message !== 'object' ||
    !String((message as { type?: string }).type).startsWith('selection-')
  )
    return
  void broker
    .control(message, sender)
    .then(reply, () => reply({ ok: false, message: '划词未启用，请重试。' }))
  return true // Chrome 116 用字面 true 保持异步响应通道。
})
async function clearReaderUsage(id: number) {
  const session = chrome.storage.session
  const keys = session.getKeys ? await session.getKeys() : Object.keys(await session.get(null))
  const prefix = `readerUsage:${id}:`
  const matches = keys.filter((k) => k.startsWith(prefix))
  if (matches.length) await session.remove(matches)
}
chrome.tabs.onRemoved.addListener((id) => {
  void clearReaderUsage(id).catch(() => {})
  void broker.removed(id, true).catch(() => {})
})

chrome.tabs.onUpdated.addListener((id, change) => {
  // pushState 在 Chrome 也会带 loading。先校验文档和路径，不能把阶段切换当成刷新。
  if (change.url || change.status === 'complete')
    void chrome.tabs
      .get(id)
      .then((tab) => refreshTab(tab))
      .catch(() => {})
  else if (change.status === 'loading') void broker.removed(id).catch(() => {})
})

const refreshTab = async (
  tab: { id?: number; url?: string },
  changed?: (url: string) => boolean,
) => {
  if (typeof tab.id !== 'number') return
  const key = grantKey(tab.id)
  const saved = await chrome.storage.session.get([key, key + ':auto', key + ':path'])
  if (
    saved[key] ||
    saved[key + ':auto'] ||
    (tab.url && saved[key + ':path']) ||
    (tab.url && (await allowedAutomatic(tab.url)))
  )
    await broker.automatic(tab.id, changed)
}
const refreshAutomatic = (changed?: (url: string) => boolean) => {
  void chrome.tabs
    .query({})
    .then((tabs) => Promise.all(tabs.map((tab) => refreshTab(tab, changed).catch(() => {}))))
    .catch(() => {})
}
chrome.runtime.onStartup.addListener(refreshAutomatic)
chrome.runtime.onInstalled.addListener(() => {
  void clearOriginalHistory(chrome.storage.local).catch(() => {})
  refreshAutomatic()
})
// 只在规则写入后注入，避免授权对话框刚关闭就激活同主机的其他旧目录。
chrome.permissions.onRemoved.addListener(() => {
  refreshAutomatic()
  void navigator.locks
    .request('selection-sites', async () => {
      const local = chrome.storage.local
      const sites = readSites((await local.get(SITES_KEY))[SITES_KEY])
      const next = await disableRevoked(sites, (origin) =>
        chrome.permissions.contains({ origins: [origin] }),
      )
      if (next.some((s, i) => s !== sites[i])) await local.set({ [SITES_KEY]: next })
    })
    .catch(() => {})
})
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && 'guideMaximum' in changes)
    void chrome.storage.local.get('guideMaximum').then((v) => pool.setMaximum(v.guideMaximum))
  if (area === 'local' && changes[SITES_KEY]) {
    const changed = changedPaths(changes[SITES_KEY])
    refreshAutomatic((url) => !guideSite(url) && changed(url))
  }
})
