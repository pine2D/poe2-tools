import type { Provider } from './engines/openai'

export async function localDigest(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

// 同一篇攻略的阶段、刷新、前进和后退共用额度；会话中只保存摘要和累计字数。
export async function readerUsageKey(tabId: number, page: string) {
  const url = new URL(page)
  const path = url.origin + url.pathname.replace(/\/+$/, '')
  const hash = await localDigest(path)
  return `readerUsage:${tabId}:${hash}`
}

// 旧版本会把攻略网址写进键名。升级只移除这组偏好，旧 Chrome 没有 getKeys。
export async function clearOriginalHistory(local: {
  getKeys?(): Promise<string[]>
  get(key: null): Promise<Record<string, unknown>>
  remove(keys: string[]): Promise<void>
}) {
  const keys = local.getKeys ? await local.getKeys() : Object.keys(await local.get(null))
  const legacy = keys.filter((key) => key.startsWith('readerOriginal:'))
  if (legacy.length) await local.remove(legacy)
}

// 保存在 chrome.storage.local 的 guide 键：只放非敏感偏好，CoE 内容脚本只关心 settings 键。
export interface GuidePrefs {
  introSeen: boolean
  noticeVersion: string | null
  charLimit: number
  cacheLimitMb: number
  provider: Provider
  customBaseUrl: string
  customModel: string
  extraBody: string
  confirmedOrigins: string[]
  serviceId?: string
}

export const DEFAULT_PREFS: GuidePrefs = {
  introSeen: false,
  noticeVersion: null,
  charLimit: 40000,
  cacheLimitMb: 50,
  provider: 'deepseek',
  customBaseUrl: '',
  customModel: '',
  extraBody: '',
  confirmedOrigins: [],
}

export const LIMIT_RANGES = {
  charLimit: [1000, 200000],
  cacheLimitMb: [5, 500],
} as const

/** 交互保存必须拒绝非法值；仅读取旧配置时允许回退默认值。 */
export function limitError(name: keyof typeof LIMIT_RANGES, value: number): string | null {
  const [min, max] = LIMIT_RANGES[name]
  return Number.isInteger(value) && value >= min && value <= max
    ? null
    : `请输入 ${min}–${max} 之间的整数。`
}

const int = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback
const text = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback)

export function prefsFrom(value: unknown): GuidePrefs {
  const v = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  return {
    introSeen: v.introSeen === true,
    noticeVersion: typeof v.noticeVersion === 'string' ? v.noticeVersion : null,
    charLimit: int(v.charLimit, ...LIMIT_RANGES.charLimit, DEFAULT_PREFS.charLimit),
    cacheLimitMb: int(v.cacheLimitMb, ...LIMIT_RANGES.cacheLimitMb, DEFAULT_PREFS.cacheLimitMb),
    provider: v.provider === 'custom' ? 'custom' : 'deepseek',
    customBaseUrl: text(v.customBaseUrl, ''),
    customModel: text(v.customModel, ''),
    extraBody: text(v.extraBody, ''),
    ...(typeof v.serviceId === 'string' ? { serviceId: v.serviceId } : {}),
    confirmedOrigins: Array.isArray(v.confirmedOrigins)
      ? v.confirmedOrigins.filter((o): o is string => typeof o === 'string')
      : [],
  }
}
