import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// 只接受已按 GGG 1.0.0 逐个核对过编号、节点 ID 和英文名的两份快照。
// 摘要涵盖完整输入文件，不能把不同服、其他版本或编辑过的表当作本次核对结果。
const snapshots = {
  'zh-CN': '08333e0c63e26c70e9eff177b4c430d03f737b3bf4a670e5c495faf2c2475a6d',
  'zh-TW': '76cf56428dfbdce2bd56dfd20a2fa0cf8b62d330681684f3805df7b75f2867a1',
}

export function projectPassives(base, snapshot, locale) {
  const { source, reference, nodes } = snapshot
  const { gameVersion } = base._meta
  if (snapshot.locale !== locale || reference.tag !== `${gameVersion}.0`)
    throw new Error(`${locale} 天赋快照与词库的语言或版本不符`)
  const originals = { ...base.originals }
  const entries = {}
  const hashes = new Set()
  const ids = new Set()
  for (const { hash, id, gggName, gggSection, webEnglish, name, status } of nodes) {
    if (
      !Number.isSafeInteger(hash) ||
      hashes.has(hash) ||
      ids.has(id) ||
      gggSection !== 'nodes' ||
      !Object.hasOwn(originals, id) ||
      gggName !== originals[id] ||
      webEnglish !== gggName
    )
      throw new Error(`${locale} 天赋节点无法对应英文主树：${id}`)
    hashes.add(hash)
    ids.add(id)
    if (status !== '有标题' || !name) continue
    // 仅还原游戏链接的可见文字，不用同名节点、词缀或替换天赋补缺。
    const text = name.replace(/\[[^|\]]+\|([^\]]+)\]/g, '$1').trim()
    if (!/\p{Script=Han}/u.test(text) || /占位|佔位|\[|\]/.test(text)) continue
    entries[id] = { en: gggName, text }
    delete originals[id]
  }
  return {
    _meta: {
      locale,
      source: source.page,
      fetchedAt: source.fetchedAt,
      sourceSha256: source.sha256,
      clientPatch: source.clientPatch,
      reference,
      gameVersion,
      tier: 'gray',
      count: Object.keys(entries).length,
    },
    entries,
    originals,
  }
}

// 只有本地开发站和单独构建的解压版扩展读取此表。标准构建始终读入库表。
export async function localPassiveFile(root, locale) {
  const standard = `data/dict/${locale}/passives.json`
  const personal = `data/dict/local/${locale}/passives.json`
  if (!existsSync(join(root, personal))) return null
  const base = JSON.parse(await readFile(join(root, standard), 'utf8'))
  const { _meta, originals, entries } = JSON.parse(await readFile(join(root, personal), 'utf8'))
  if (
    _meta.locale !== locale ||
    _meta.gameVersion !== base._meta.gameVersion ||
    Object.keys(base.originals).length !==
      Object.keys(entries).length + Object.keys(originals).length ||
    Object.entries(base.originals).some(([id, en]) => (entries[id]?.en ?? originals[id]) !== en)
  )
    throw new Error(`${locale} 本机天赋词库与当前版本不符，请重新导入或移走 ${personal}`)
  return personal
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const input = process.argv[2]
  if (!input) throw new Error('请指定两服天赋快照所在目录')
  const dict = fileURLToPath(new URL('../../../data/dict/', import.meta.url))
  const tables = []
  for (const [locale, sha] of Object.entries(snapshots)) {
    const raw = await readFile(join(input, `${locale}.json`))
    if (createHash('sha256').update(raw).digest('hex') !== sha)
      throw new Error(`${locale} 文件与已核对的快照不一致，未导入`)
    const base = JSON.parse(await readFile(join(dict, locale, 'passives.json'), 'utf8'))
    tables.push(projectPassives(base, JSON.parse(raw.toString('utf8')), locale))
  }
  for (const table of tables) {
    const { locale, count } = table._meta
    const dest = join(dict, 'local', locale)
    await mkdir(dest, { recursive: true, mode: 0o700 })
    await writeFile(join(dest, 'passives.json'), `${JSON.stringify(table, null, 2)}\n`, {
      mode: 0o600,
    })
    console.log(
      `${locale} 本机天赋词库已导入 ${count} 条，保留英文 ${Object.keys(table.originals).length} 条`,
    )
  }
}
