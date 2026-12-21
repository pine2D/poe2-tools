// 按固定提交手动更新。普通构建和校验只读入库索引。
import { join } from 'node:path'
import { fetchCached } from './cache'
import { CACHE_DIR, OVERRIDES_DIR, REPO_ROOT, trade2Url, USER_AGENT } from './config'
import {
  buildEquipment,
  EQUIPMENT_COMMIT,
  EQUIPMENT_FILES,
  EQUIPMENT_SOURCE_SHA256,
  EQUIPMENT_VERSION,
} from './equipment'
import { readJson, sha256, writeJson } from './util/json'

const versions = (await readJson(join(OVERRIDES_DIR, 'versions.json'))) as Record<string, string>
if (['en', 'zh-CN', 'zh-TW'].some((locale) => versions[locale] !== EQUIPMENT_VERSION))
  throw new Error('装备来源与词典目标版本不同，请先复核 PoB2 提交')

const manual = (await readJson(join(REPO_ROOT, 'data/l10n/coe-beta/affix-names.zh-CN.json'))) as {
  entries: { id: string }[]
}
const sources = new Map<string, string>()
const options = {
  cacheDir: CACHE_DIR,
  today: new Date().toISOString().slice(0, 10),
  offline: process.argv.includes('--offline'),
  ua: USER_AGENT,
  ext: 'lua',
  minIntervalMs: 320,
}
for (const path of EQUIPMENT_FILES) {
  const url = `https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/${EQUIPMENT_COMMIT}/src/Data/${path}.lua`
  const { body, meta } = await fetchCached(
    `equipment-${EQUIPMENT_COMMIT.slice(0, 12)}-${path.replaceAll('/', '-')}`,
    url,
    options,
  )
  if (meta.url !== url || meta.sha256 !== sha256(body)) throw new Error(`装备缓存不匹配 ${path}`)
  sources.set(path, body)
}
const sourceSha256 = sha256(
  JSON.stringify([...sources].map(([path, body]) => [path, sha256(body)])),
)
if (sourceSha256 !== EQUIPMENT_SOURCE_SHA256)
  throw new Error(`装备来源发生变化，请复核全部原始文件 ${sourceSha256}`)
const url = trade2Url('en', 'items')
const items = await fetchCached('trade2-en-items', url, {
  ...options,
  ext: 'json',
  minIntervalMs: 1500,
})
const tradeItemsSha256 = sha256(items.body)
if (items.meta.url !== url || items.meta.sha256 !== tradeItemsSha256)
  throw new Error('交易站物品缓存不匹配')
for (const locale of ['zh-CN', 'zh-TW']) {
  const meta = (await readJson(join(REPO_ROOT, 'data/dict', locale, 'meta.json'))) as {
    sources: { name: string; sha256: string }[]
  }
  if (!meta.sources.some((s) => s.name === 'trade2-en-items' && s.sha256 === tradeItemsSha256))
    throw new Error(`请先同步 ${locale} 物品词典与交易站快照`)
}
const data = buildEquipment(
  sources,
  manual.entries.map((entry) => entry.id),
  JSON.parse(items.body),
)
const _meta = {
  tier: 'primary',
  source: 'PathOfBuildingCommunity/PathOfBuilding-PoE2',
  commit: EQUIPMENT_COMMIT,
  gameVersion: EQUIPMENT_VERSION,
  sourceSha256,
  tradeItemsSha256,
  sha256: sha256(JSON.stringify(data)),
}
await writeJson(join(REPO_ROOT, 'data/equipment/signatures.json'), { _meta, ...data })
console.log(
  `装备索引 ${_meta.gameVersion}，双手基底 ${data.twoHandNoOffhandBases.length}，多行词缀 ${Object.keys(data.explicitMulti).length}，多行固有 ${data.implicitMulti.length}，手工词缀身份 ${data.affixes.length}`,
)
