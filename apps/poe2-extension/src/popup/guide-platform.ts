import type { PopupState } from '../extract/popup-state'
import { type GuidePrefs, prefsFrom } from '../guide/prefs'
import { openSettings } from '../sites/routes'

// 只给弹窗用：不放进 platform.ts，否则 CoE 的 content.js 会把攻略翻译代码一起打包，产物字节随之改变。
interface GuideChromeApi {
  permissions: { contains(options: { origins: string[] }): Promise<boolean> }
  runtime: {
    sendMessage(message: unknown): Promise<{ ok: boolean; enabled?: boolean; message?: string }>
  }
  storage: {
    local: {
      get(key: string | string[]): Promise<Record<string, unknown>>
      set(value: Record<string, unknown>): Promise<void>
    }
  }
  tabs: {
    create(options: { url: string; openerTabId: number }): Promise<unknown>
    sendMessage(
      id: number,
      m: object,
    ): Promise<{
      ok: boolean
      url?: string
      active?: boolean
      original?: boolean
      paused?: boolean
    }>
    query(info: {
      active: boolean
      currentWindow: boolean
    }): Promise<{ id?: number; url?: string }[]>
  }
}
declare const chrome: GuideChromeApi

export const guidePlatform = {
  startup: () =>
    chrome.storage.local.get(['guideLocale', 'guide', 'settings', 'selectionSites', 'guideAuto']),
  hasSite: (origin: string) => chrome.permissions.contains({ origins: [origin] }),
  openAdd: (openerTabId: number) => openSettings(chrome, openerTabId, '#add'),
  openSettings: (id: number, hash: string) => openSettings(chrome, id, hash),
  selection: (tabId: number, action: 'status' | 'enable' | 'disable') =>
    chrome.runtime.sendMessage({ type: `selection-${action}`, tabId }),
  /** 当前活动标签页地址；没有 activeTab 授权或拿不到时为 undefined */
  activeUrl: async (): Promise<string | undefined> => {
    try {
      const [tab] = (await chrome.tabs?.query({ active: true, currentWindow: true })) ?? []
      if (tab?.url || tab?.id === undefined) return tab?.url
      // 浏览器未给弹窗活动页地址时，只询问已注入的攻略脚本。
      return (await chrome.tabs.sendMessage(tab.id, { action: 'guide-location' }))?.url
    } catch {
      return undefined
    }
  },
  command: (id: number, path: string, action: string) =>
    chrome.tabs.sendMessage(id, { action, path }),
  popup: (
    id: number,
    path: string,
    action: string,
    stamp?: string,
    remember?: boolean,
  ): Promise<PopupState> =>
    chrome.tabs.sendMessage(id, { popup: true, action, path, stamp, remember }),
  read: async (key: string) => (await chrome.storage.local.get(key))[key],
  write: (key: string, value: unknown) => chrome.storage.local.set({ [key]: value }),
  readGuidePrefs: async (): Promise<GuidePrefs> =>
    prefsFrom((await chrome.storage.local.get('guide')).guide),
  writeGuidePrefs: (prefs: GuidePrefs): Promise<void> => chrome.storage.local.set({ guide: prefs }),
}
