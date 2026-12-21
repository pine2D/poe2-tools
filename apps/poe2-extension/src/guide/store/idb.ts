import { type CachedTranslation, entrySize, type GuideStore, type KeyRecord } from './types'

// 扩展来源（chrome-extension://<id>）的 IndexedDB：网页与内容脚本都在页面来源下，读不到这里。
const DB = 'poe2-guide'
const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })

interface Row extends CachedTranslation {
  size: number
  lastUsed: number
}

// 仅设置页管理备用服务。活动记录仍用旧键，升级无需重建数据库或拷贝凭据。
interface SettingsStore extends GuideStore {
  profiles(): Promise<{ key: KeyRecord | null; others: KeyRecord[] }>
  replaceProfiles(key: KeyRecord | null, others: KeyRecord[]): Promise<void>
  cacheSizes(): Promise<Map<string, number>>
  trim(capacity: number): Promise<void>
}

export function createIdbStore(options: {
  factory: IDBFactory
  capacityBytes: number
  now: () => number
}): SettingsStore {
  let opened: Promise<IDBDatabase> | null = null
  const db = () => {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const r = options.factory.open(DB, 1)
      r.onupgradeneeded = () => {
        const d = r.result
        d.createObjectStore('meta')
        d.createObjectStore('cache', { keyPath: 'hash' }).createIndex('lastUsed', 'lastUsed')
      }
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    return opened
  }

  const usageIn = async (meta: IDBObjectStore) =>
    ((await req(meta.get('usage'))) as number | undefined) ?? 0

  return {
    async profiles() {
      const meta = (await db()).transaction('meta').objectStore('meta')
      const [key, others] = await Promise.all([req(meta.get('key')), req(meta.get('others'))])
      return { key: key ?? null, others: others ?? [] }
    },
    async replaceProfiles(key, others) {
      const tx = (await db()).transaction('meta', 'readwrite')
      const meta = tx.objectStore('meta')
      if (key) meta.put(key, 'key')
      else meta.delete('key')
      meta.put(others, 'others')
      await done(tx)
    },
    async cacheSizes() {
      const sizes = new Map<string, number>()
      const tx = (await db()).transaction('cache')
      const request = tx.objectStore('cache').openCursor()
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) return
        const row = cursor.value as Row
        const site = row.hash.split(':')[0] ?? ''
        sizes.set(site, (sizes.get(site) ?? 0) + row.size)
        cursor.continue()
      }
      await done(tx)
      return sizes
    },
    async trim(capacity) {
      const tx = (await db()).transaction(['cache', 'meta'], 'readwrite')
      const meta = tx.objectStore('meta')
      let used = await usageIn(meta)
      if (used > capacity) {
        const request = tx.objectStore('cache').index('lastUsed').openCursor()
        request.onsuccess = () => {
          const cursor = request.result
          if (!cursor || used <= capacity) {
            meta.put(Math.max(used, 0), 'usage')
            return
          }
          used -= (cursor.value as Row).size
          cursor.delete()
          cursor.continue()
        }
      }
      await done(tx)
    },
    async getKey() {
      const tx = (await db()).transaction('meta')
      return ((await req(tx.objectStore('meta').get('key'))) as KeyRecord | undefined) ?? null
    },
    async putKey(record) {
      const tx = (await db()).transaction('meta', 'readwrite')
      tx.objectStore('meta').put(record, 'key')
      await done(tx)
    },
    async deleteKey() {
      const tx = (await db()).transaction('meta', 'readwrite')
      tx.objectStore('meta').delete('key')
      await done(tx)
    },
    async getCachedBatch(hashes, refresh = true) {
      if (!hashes.length) return []
      const tx = (await db()).transaction('cache', refresh ? 'readwrite' : 'readonly')
      const store = tx.objectStore('cache')
      const completed = done(tx)
      const now = options.now()
      const rows = hashes.map(async (hash) => {
        const row = (await req(store.get(hash))) as Row | undefined
        if (!row) return null
        if (refresh) store.put({ ...row, lastUsed: now })
        return { hash: row.hash, text: row.text, issues: row.issues }
      })
      const [values] = await Promise.all([Promise.all(rows), completed])
      return values
    },
    async getCached(hash) {
      const tx = (await db()).transaction('cache', 'readwrite')
      const store = tx.objectStore('cache')
      const row = (await req(store.get(hash))) as Row | undefined
      if (!row) return null
      row.lastUsed = options.now()
      store.put(row)
      await done(tx)
      return { hash: row.hash, text: row.text, issues: row.issues }
    },
    async putCached(entry) {
      const tx = (await db()).transaction(['cache', 'meta'], 'readwrite')
      const cache = tx.objectStore('cache')
      const meta = tx.objectStore('meta')
      let used = await usageIn(meta)
      const old = (await req(cache.get(entry.hash))) as Row | undefined
      if (old) used -= old.size
      const row: Row = { ...entry, size: entrySize(entry), lastUsed: options.now() }
      cache.put(row)
      used += row.size
      if (used > options.capacityBytes) {
        const target = options.capacityBytes * 0.9
        const cursorReq = cache.index('lastUsed').openCursor()
        await new Promise<void>((resolve, reject) => {
          cursorReq.onerror = () => reject(cursorReq.error)
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result
            if (!cursor || used <= target) return resolve()
            const victim = cursor.value as Row
            if (victim.hash !== row.hash) {
              used -= victim.size
              cursor.delete()
            }
            cursor.continue()
          }
        })
      }
      meta.put(used, 'usage')
      await done(tx)
    },
    async usage() {
      const tx = (await db()).transaction('meta')
      return usageIn(tx.objectStore('meta'))
    },
    async clearCache(site) {
      const tx = (await db()).transaction(['cache', 'meta'], 'readwrite')
      const cache = tx.objectStore('cache')
      const meta = tx.objectStore('meta')
      if (site) {
        let bytes = await usageIn(meta)
        const cursor = cache.openCursor(IDBKeyRange.bound(`${site}:`, `${site}:~`))
        cursor.onsuccess = () => {
          const row = cursor.result
          if (!row) {
            meta.put(Math.max(0, bytes), 'usage')
            return
          }
          bytes -= (row.value as Row).size
          row.delete()
          row.continue()
        }
      } else {
        cache.clear()
        meta.put(0, 'usage')
      }
      await done(tx)
    },
    async clearAll() {
      const tx = (await db()).transaction(['cache', 'meta'], 'readwrite')
      tx.objectStore('cache').clear()
      tx.objectStore('meta').clear()
      await done(tx)
    },
  }
}
