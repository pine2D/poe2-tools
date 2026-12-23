import { readFileSync } from 'node:fs'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Locale } from '@poe2-tools/build-core'
import { afterEach, describe, expect, it } from 'vitest'
import { type CheckOptions, runCheck } from './check'
import { DICT_DIR, LOCALES, REPO_ROOT, SOURCES_DIR } from './config'

const synthetic = fileURLToPath(new URL('../../../data/fixtures/synthetic/', import.meta.url))
const dirs: string[] = []
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})
async function tempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

// 只改隔离副本，基线和变更后的文件不得来自同一次构建。
async function copyBundle(locale: Locale = 'zh-CN') {
  const dictDir = await tempDir('poe2-check-dict-')
  const local = await tempDir('poe2-check-local-')
  const dir = join(dictDir, locale)
  await cp(join(DICT_DIR, locale), dir, { recursive: true })
  const check = (inputs: Pick<CheckOptions, 'l10nDir' | 'sourcesDir'> = {}) =>
    runCheck({
      locales: [locale],
      dictDir,
      ...inputs,
      fixtureDirs: { synthetic, local },
      log: () => {},
    })
  return { dir, check }
}

describe('runCheck', () => {
  it.each(LOCALES)('%s 的正式词典通过检查并实际回放合成样本', async (locale) => {
    const { check } = await copyBundle(locale)
    const result = await check()
    expect(result.ok).toBe(true)
    expect(result.details[locale]).toMatchObject({ parseError: null, regressions: [] })
    expect(result.details[locale]?.coverage.synthetic).toMatchObject({
      files: 3,
      modCandidates: 21,
    })
    expect(result.details[locale]?.coverage.synthetic?.modTranslated).toBeGreaterThan(0)
  })

  describe.each(LOCALES)('%s 仅保留英文身份', (locale) => {
    it.each([
      ['gems', 'entries', 'SkillGemFireball'],
      ['items', 'bases', 'Phantom Kris'],
      ['items', 'uniques', 'Andvarius'],
    ] as const)('拒绝从 %s.%s 重新引入未核准译名', async (table, field, key) => {
      const { dir, check } = await copyBundle(locale)
      const path = join(dir, table + '.json')
      const data = JSON.parse(await readFile(path, 'utf8'))
      data[field][key] =
        field === 'entries' ? { en: data.originals[key], text: '测试文字' } : '测试文字'
      await writeFile(path, JSON.stringify(data))
      const result = await check()
      expect(result.ok).toBe(false)
      expect(result.details[locale]?.parseError).toContain(table)
    })
    it.each(['gems', 'items'])('英文索引条数不变也不得改动 %s', async (table) => {
      const { dir, check } = await copyBundle(locale)
      const path = join(dir, table + '.json')
      const data = JSON.parse(await readFile(path, 'utf8'))
      const rows = data.originals
      if (table === 'gems')
        [rows.SkillGemFireball, rows.SkillGemArc] = [rows.SkillGemArc, rows.SkillGemFireball]
      else rows.bases[1] = rows.bases[0]
      await writeFile(path, JSON.stringify(data))
      expect((await check()).details[locale]?.parseError).toContain(table)
    })
  })

  it.each(['stats', 'gems', 'items', 'passives', 'ascendancies', 'classes', 'inventories'])(
    '拒绝 %s 与总表版本不符或整表丢失',
    async (table) => {
      const { dir, check } = await copyBundle()
      const path = join(dir, `${table}.json`)
      const data = JSON.parse(await readFile(path, 'utf8'))
      data._meta.gameVersion = '0.9'
      await writeFile(path, JSON.stringify(data))
      expect((await check()).ok).toBe(false)
      await rm(path)
      expect((await check()).ok).toBe(false)
    },
  )

  it('缺少独立基线或英文身份被改写时不能凭条数放行', async () => {
    const { dir, check } = await copyBundle()
    const sourcesDir = await tempDir('poe2-missing-manifest-')
    expect((await check({ sourcesDir })).details['zh-CN']?.parseError).toContain('integrity.json')
    const classes = join(dir, 'classes.json')
    const data = JSON.parse(await readFile(classes, 'utf8'))
    const key = Object.keys(data.entries)[0]
    if (!key) throw Error('缺少职业样本')
    data.entries[key] = 'unverified'
    await writeFile(classes, JSON.stringify(data))
    expect((await check()).details['zh-CN']?.parseError).toContain('classes')
  })

  it('拒绝错服、空缺或有变动的来源，核对各类实际条数', async () => {
    const { dir, check } = await copyBundle()
    const path = join(dir, 'meta.json')
    const original = await readFile(path, 'utf8')
    for (const change of [
      { name: '' },
      { url: 'https://example.invalid/list' },
      { sha256: '0'.repeat(64) },
      { fetchedAt: null },
      { name: 'poe2db-list-tw-Gem' },
    ]) {
      const meta = JSON.parse(original)
      const row = meta.sources.find((s: { name: string }) => s.name === 'repoe-skill-gems')
      Object.assign(row, change)
      await writeFile(path, JSON.stringify(meta))
      expect((await check()).ok).toBe(false)
    }
    const meta = JSON.parse(original)
    meta.counts.bases++
    meta.counts.uniques--
    await writeFile(path, JSON.stringify(meta))
    expect((await check()).ok).toBe(false)
  })

  it('关闭灰区时核对天赋没有残留，英文索引仍须齐全', async () => {
    const { dir, check } = await copyBundle()
    const path = join(dir, 'meta.json')
    const meta = JSON.parse(await readFile(path, 'utf8'))
    await rm(join(dir, 'passives.json'))
    meta.audit.passives = null
    meta.counts.passives = 0
    await writeFile(path, JSON.stringify(meta))
    expect((await check()).ok).toBe(false)
    meta.sources = meta.sources.filter((s: { name: string }) => !s.name.startsWith('passive-'))
    await writeFile(path, JSON.stringify(meta))
    expect((await check()).ok).toBe(true)
    await rm(join(dir, 'items.json'))
    expect((await check()).ok).toBe(false)
  })

  it('扩展词缀和静态表必须匹配本服来源和原有配对', async () => {
    const { check } = await copyBundle()
    const l10n = await tempDir('poe2-check-l10n-')
    const files = ['stats/zh-CN.json', 'static-names.zh-CN.json']
    for (const file of files) await cp(join(REPO_ROOT, 'data/l10n', file), join(l10n, file))
    expect((await check({ l10nDir: l10n })).ok).toBe(true)
    for (const file of files) {
      const path = join(l10n, file)
      const raw = await readFile(path, 'utf8')
      const data = JSON.parse(raw)
      data._meta.sources[1].locale = 'zh-TW'
      await writeFile(path, JSON.stringify(data))
      expect((await check({ l10nDir: l10n })).ok).toBe(false)
      const wrongVersion = JSON.parse(raw)
      wrongVersion._meta.gameVersion = '0.9'
      await writeFile(path, JSON.stringify(wrongVersion))
      expect((await check({ l10nDir: l10n })).ok).toBe(false)
      const changed = JSON.parse(raw)
      const [a, b] = changed.entries
      if (Array.isArray(a)) [a[1], b[1]] = [b[1], a[1]]
      else [a.text, b.text] = [b.text, a.text]
      await writeFile(path, JSON.stringify(changed))
      expect((await check({ l10nDir: l10n })).ok).toBe(false)
      await writeFile(path, raw)
    }
  })

  it('拒绝把同一天赋的标题写作宝石名或把配对移给同名普通宝石', async () => {
    const { dir, check } = await copyBundle('zh-TW')
    const file = join(dir, 'grantedGems.json')
    const source = await readFile(file, 'utf8')
    const data = JSON.parse(source)
    data.entries['Metadata/Items/Gem/SkillGemAscendancyInfuseWeapon'].text = JSON.parse(
      await readFile(join(dir, 'passives.json'), 'utf8'),
    ).entries.AscendancyHuntress1Notable6.text
    await writeFile(file, JSON.stringify(data))
    expect((await check()).ok).toBe(false)
    const other = JSON.parse(source)
    const gems = other.entries
    gems['Metadata/Items/Gems/SkillGemLeylines'] =
      gems['Metadata/Items/Gem/SkillGemAscendancyLeylines']
    delete gems['Metadata/Items/Gem/SkillGemAscendancyLeylines']
    await writeFile(file, JSON.stringify(other))
    expect((await check()).ok).toBe(false)
    await rm(file)
    expect((await check()).ok).toBe(false)
  })

  it('天赋条数不变也必须与核准快照逐项一致，缺表同样失败', async () => {
    const { dir, check } = await copyBundle()
    const file = join(dir, 'passives.json')
    const data = JSON.parse(await readFile(file, 'utf8'))
    const key = Object.keys(data.entries)[0]
    if (!key) throw Error('缺少天赋样本')
    data.entries[key].text += '（测试）'
    await writeFile(file, JSON.stringify(data))
    expect((await check()).ok).toBe(false)
    await rm(file)
    expect((await check()).ok).toBe(false)
  })

  it('错服标题、主树基线缺行或导出标识失效时离线检查失败', async () => {
    const { check } = await copyBundle()
    const sourcesDir = await tempDir('poe2-check-sources-')
    await cp(join(SOURCES_DIR, 'integrity.json'), join(sourcesDir, 'integrity.json'))
    const pin = 'passives.json'
    const name = 'passives.zh-CN.json'
    const readSource = (file: string) => JSON.parse(readFileSync(join(SOURCES_DIR, file), 'utf8'))
    const manifest = readSource(pin)
    const snapshot = readSource(name)
    const write = async () => {
      await writeFile(join(sourcesDir, pin), JSON.stringify(manifest))
      await writeFile(join(sourcesDir, name), JSON.stringify(snapshot))
      return (await check({ sourcesDir })).ok
    }
    expect(await write()).toBe(true)
    const hash = Object.keys(snapshot.entries)[0]
    if (!hash) throw Error('缺少天赋样本')
    const first = snapshot.entries[hash]
    snapshot.entries[hash] = [first[0], first[1], '测试改动']
    expect(await write()).toBe(false)
    delete snapshot.entries[hash]
    expect(await write()).toBe(false)
    snapshot.entries[hash] = first
    manifest.reference.blob = 'a'.repeat(40)
    expect(await write()).toBe(false)
  })

  it('词典被削弱后覆盖率低于基线 → 失败', async () => {
    const { dir, check } = await copyBundle()
    const path = join(dir, 'stats.json')
    const stats = JSON.parse(await readFile(path, 'utf8'))
    stats.entries = []
    await writeFile(path, JSON.stringify(stats), 'utf8')
    const result = await check()
    expect(result.ok).toBe(false)
    expect(result.details['zh-CN']?.regressions).toHaveLength(1)
  })

  it('词典文件结构不对 → 失败并给出解析错误', async () => {
    const { dir, check } = await copyBundle()
    await writeFile(join(dir, 'stats.json'), '{"entries":[]}', 'utf8')
    const result = await check()
    expect(result.ok).toBe(false)
    expect(result.details['zh-CN']?.parseError).toContain('stats')
  })

  it('词典文件不是合法 JSON → 失败并给出解析错误，不抛裸异常', async () => {
    const { dir, check } = await copyBundle()
    await writeFile(join(dir, 'stats.json'), '{not json', 'utf8')
    const result = await check()
    expect(result.ok).toBe(false)
    expect(result.details['zh-CN']?.parseError).toContain('stats.json')
  })

  it('没有词典文件的 locale → 失败', async () => {
    const dictDir = await tempDir('poe2-check-empty-')
    const local = await tempDir('poe2-check-local-')
    const result = await runCheck({
      locales: ['zh-TW'],
      dictDir,
      fixtureDirs: { synthetic, local },
      log: () => {},
    })
    expect(result.ok).toBe(false)
    expect(result.details['zh-TW']?.parseError).toContain('zh-TW')
  })
})
