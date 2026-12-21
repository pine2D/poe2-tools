import type { Site } from '../guide/sites'
import { createIdbStore } from '../guide/store/idb'
import {
  type Catalogue,
  type Change,
  catalogue,
  type Profile,
  siteAccess,
  transition,
} from './profiles'

export interface Article {
  id: number
  site: Site
  title: string
  stamp: string
  done: number
  total: number
  active: boolean
  paused: boolean
  ending?: boolean
  ask: boolean
}
interface Message {
  type: string
  openerTabId: number
  hash: string
  stopped?: boolean
}
interface Tab {
  id?: number
  windowId: number
  openerTabId?: number
  url?: string
}
declare const chrome: {
  tabs: {
    getCurrent(): Promise<Tab | undefined>
    get(id: number): Promise<Tab>
    query(value: object): Promise<Tab[]>
    update(id: number, patch: { active: true }): Promise<Tab>
    sendMessage(id: number, m: object): Promise<Article | undefined>
    onRemoved: { addListener(fn: (id: number) => void): void }
    onActivated: { addListener(fn: (active: { tabId: number }) => void): void }
  }
  windows: { update(id: number, patch: { focused: true }): Promise<unknown> }
  runtime: {
    id: string
    getURL(path: string): string
    sendMessage(message: { type: 'reader-busy' }): Promise<{ busy: boolean } | undefined>
    getManifest(): { version: string }
    onMessage: {
      addListener(
        fn: (
          m: Message,
          s: { id: string; url?: string; tab?: Tab },
          reply: (v: boolean) => void,
        ) => boolean | undefined,
      ): void
    }
  }
  storage: {
    onChanged: { addListener(fn: (changes: Record<string, unknown>, area: string) => void): void }
    local: {
      get(key: string[]): Promise<Record<string, unknown>>
      set(items: object): Promise<void>
    }
  }
  permissions: {
    request(value: { origins: string[] }): Promise<boolean>
    contains(value: { origins: string[] }): Promise<boolean>
    remove(value: { origins: string[] }): Promise<boolean>
    onRemoved: { addListener(fn: () => void): void }
  }
}
export const browser = chrome
export const local = chrome.storage.local
export const store: ReturnType<typeof createIdbStore> = createIdbStore({
  factory: indexedDB,
  capacityBytes: 0,
  now: Date.now,
})
const keys = [
  'guide',
  'guideLocale',
  'guideDisabled',
  'guideAuto',
  'readerConsent',
  'readerGuideConsent',
  'readerSelectionConsent',
  'readerSelection',
  'readerAlt',
  'readerHiddenAll',
  'readerHidden',
  'readerFull',
  'guideMaximum',
  'selectionSites',
  'pausedGuideSites',
]
export async function read() {
  const [{ key, others }, values] = await Promise.all([store.profiles(), local.get(keys)])
  return { catalog: catalogue(key, others as Profile[], values), values }
}
export type Snapshot = Awaited<ReturnType<typeof read>>
export async function focus(id: number) {
  const tab = await chrome.tabs.update(id, { active: true })
  await chrome.windows.update(tab.windowId, { focused: true })
}
export async function article(id: number, stamp?: string) {
  const info = await chrome.tabs
    .sendMessage(id, { action: stamp ? 'reader-return' : 'reader-summary', stamp })
    .catch(() => undefined)
  return info?.stamp ? { ...info, id } : undefined
}
export async function tasks() {
  const tabs = await chrome.tabs.query({})
  const rows = await Promise.all(tabs.map((t) => (t.id === undefined ? undefined : article(t.id))))
  return rows.filter((v): v is Article => !!(v?.active || v?.paused || v?.ask))
}
export async function idle() {
  if ((await tasks()).length) throw Error('请先处理未结束的攻略。')
  const state = await chrome.runtime.sendMessage({ type: 'reader-busy' }).catch(() => null)
  if (state?.busy) throw Error('请先停止攻略翻译，或等翻译结束后再试。')
  if (state?.busy !== false) throw Error('无法确认翻译进度，请重新打开设置。')
}
const identity = (c: Catalogue) => JSON.stringify([c.locale, c.active, c.others, c.disabled])
// 跨页只同步站点和授权。配置本身被别处替换时仍由写入锁拒绝覆盖。
export function refreshPermissions(shown: Catalogue, next: Catalogue) {
  const config = (profile: Profile | null) => profile && { ...profile, grants: undefined }
  if (
    shown.locale !== next.locale ||
    JSON.stringify([config(shown.active), shown.others.map(config)]) !==
      JSON.stringify([config(next.active), next.others.map(config)])
  )
    return false
  shown.active = next.active
  shown.others = next.others
  shown.disabled = next.disabled
  return true
}
export function withSettings(shown: Catalogue, apply: (fresh: Catalogue) => Promise<void>) {
  return navigator.locks.request('guide-settings', async () => {
    const { catalog } = await read()
    if (identity(shown) !== identity(catalog)) throw Error('设置有更新，请重新打开设置后再试。')
    await apply(catalog)
  })
}
export function setLocalSite(shown: Catalogue, site: string, enabled: boolean, restore: boolean) {
  return withSettings(shown, async (catalog) => {
    if (!enabled) await idle()
    const next = siteAccess(catalog, site, enabled, restore)
    const access = next.active?.grants?.[next.locale]
    await store.replaceProfiles(next.active, next.others)
    try {
      await local.set({
        guideDisabled: next.disabled,
        guideAuto: access?.automatic ?? [],
        pausedGuideSites: access?.paused ?? [],
      })
    } catch (error) {
      await store.replaceProfiles(catalog.active, catalog.others)
      throw error
    }
  })
}
export function changeService(shown: Catalogue, change: Change) {
  return withSettings(shown, async (catalog) => {
    const next = transition(catalog, change)
    if (next.publish) await idle()
    // 活动版本与偏好必须配对。写入失败时还原原记录，阅读器拒用不一致的版本。
    await store.replaceProfiles(next.active, next.others)
    if (!next.publish) return
    try {
      if (change.kind === 'erase') await store.clearCache()
      await local.set({
        ...next.publish,
        ...(change.kind === 'erase'
          ? { readerClearRevision: crypto.randomUUID(), pausedGuideSites: [] }
          : {}),
      })
    } catch (error) {
      await store.replaceProfiles(catalog.active, catalog.others)
      throw error
    }
  })
}
