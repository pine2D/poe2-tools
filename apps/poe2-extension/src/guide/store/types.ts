import type { Issue } from '@poe2-tools/guide-core'
import type { Provider } from '../engines/openai'

// 阅读器只取当前服务。旧记录没有 revision，升级后首次修改再写入。
export interface KeyRecord {
  provider: Provider
  baseUrl: string
  origin: string
  model: string
  apiKey: string
  revision?: string
  extraBody?: string
}

// 缓存只存哈希与译文，不存原文。
export interface CachedTranslation {
  hash: string
  text: string
  issues: Issue[]
}

export interface GuideStore {
  getKey(): Promise<KeyRecord | null>
  putKey(record: KeyRecord): Promise<void>
  deleteKey(): Promise<void>
  /** 试查历史候选时不刷新淘汰时间。 */
  getCachedBatch?(hashes: string[], refresh?: boolean): Promise<(CachedTranslation | null)[]>
  getCached(hash: string): Promise<CachedTranslation | null>
  putCached(entry: CachedTranslation): Promise<void>
  usage(): Promise<number>
  clearCache(site?: string): Promise<void>
  clearAll(): Promise<void>
}

export const entrySize = (e: CachedTranslation) =>
  (e.hash.length + e.text.length + JSON.stringify(e.issues).length) * 2 + 64
