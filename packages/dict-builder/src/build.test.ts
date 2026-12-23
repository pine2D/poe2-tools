import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { runBuild } from './build'
import type { FetchLike } from './cache'
import { REPOE_SKILL_GEMS_URL, SOURCES_DIR, trade2Url } from './config'
import { fixtureBodies } from './testing/fakeBodies'

const fixtures = fileURLToPath(new URL('../fixtures/', import.meta.url))
const overridesDir = fileURLToPath(new URL('../../../data/dict/_overrides/', import.meta.url))
const synthetic = fileURLToPath(new URL('../../../data/fixtures/synthetic/', import.meta.url))
const read = (file: string): string => readFileSync(`${fixtures}${file}`, 'utf8')

const dirs: string[] = []
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})
async function tempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

// 按 URL 提供迷你响应的假 fetch；zhStats 可替换以模拟数据变化，omit 里的 URL 返回 404
function fakeFetch(
  zhStats: string,
  omit: readonly string[] = [],
): { fetchImpl: FetchLike; calls: string[] } {
  const calls: string[] = []
  const bodies = fixtureBodies(read, zhStats)
  // 除小样本外，模拟完整英文来源与主树记录一致。实际配对另由原始响应独立核验。
  const gems = JSON.parse(read('repoe-skill-gems-mini.json'))
  const source = JSON.parse(readFileSync(join(SOURCES_DIR, 'passives.zh-TW.json'), 'utf8'))
  for (const [, , id, en] of source.grants.rows)
    gems[id] ??= { base_item: { id, display_name: en } }
  bodies.set(REPOE_SKILL_GEMS_URL, JSON.stringify(gems))
  for (const url of omit) bodies.delete(url)
  const fetchImpl: FetchLike = async (url) => {
    calls.push(url)
    const body = bodies.get(url)
    return {
      ok: body !== undefined,
      status: body === undefined ? 404 : 200,
      text: async () => body ?? '',
      headers: { get: () => null },
    }
  }
  return { fetchImpl, calls }
}

async function options(
  fetchImpl: FetchLike,
  today: string,
  extra: Partial<Parameters<typeof runBuild>[0]> = {},
) {
  const cacheDir = await tempDir('poe2-build-cache-')
  const dictDir = extra.dictDir ?? (await tempDir('poe2-build-dict-'))
  const local = await tempDir('poe2-build-local-')
  return {
    locales: ['zh-CN', 'zh-TW'] as const,
    offline: false,
    allowRegression: false,
    allowGray: true,
    today,
    now: `${today}T00:00:00.000Z`,
    cacheDir,
    dictDir,
    overridesDir,
    sourcesDir: SOURCES_DIR,
    fixtureDirs: { synthetic, local },
    fetchImpl,
    log: () => {},
    ...extra,
  }
}

describe('runBuild', () => {
  it('仅有列表和交易站同组关系时保留英文，天赋单独从核准快照读取', async () => {
    const { fetchImpl, calls } = fakeFetch(read('trade2-stats-zh-CN.json'))
    const opts = await options(fetchImpl, '2026-09-07')
    expect((await runBuild(opts)).ok).toBe(true)
    const dir = join(opts.dictDir, 'zh-CN')
    const table = async (file: string) => JSON.parse(await readFile(join(dir, file), 'utf8'))
    const gems = await table('gems.json')
    expect(gems.entries).toEqual({})
    expect(gems.originals).toMatchObject({
      SkillGemFlameblast: 'Flameblast',
      SkillGemAscendancyUnleash: 'Unleash',
      SupportGemUnleash: 'Unleash',
    })
    const items = await table('items.json')
    expect(items).toMatchObject({ bases: {}, uniques: {} })
    expect(items.originals.bases).toContain('Cryptic Crown')
    expect(items.originals.uniques).toContain('Mjölner')
    expect((await table('passives.json'))._meta.count).toBeGreaterThan(0)
    expect(calls.some((url) => url.includes('poe2db.tw'))).toBe(false)
    expect(calls.filter((url) => url.endsWith('/items'))).toEqual([trade2Url('en', 'items')])
  })

  it('英文索引只有同名同尾段、完整 ID 不同时不写入台服', async () => {
    const { fetchImpl } = fakeFetch(read('trade2-stats-zh-CN.json'))
    const opts = await options(async (url, init) => {
      const res = await fetchImpl(url, init)
      if (url !== REPOE_SKILL_GEMS_URL) return res
      const body = (await res.text()).replaceAll(
        'Metadata/Items/Gem/SkillGemAscendancyLeylines',
        'Metadata/Items/Gems/SkillGemAscendancyLeylines',
      )
      return { ...res, text: async () => body }
    }, '2026-09-07')
    expect(await runBuild(opts)).toMatchObject({ ok: false, skipped: ['zh-TW'] })
    await expect(readFile(join(opts.dictDir, 'zh-TW', 'passives.json'))).rejects.toMatchObject({
      code: 'ENOENT',
    })
  })

  it('生成两套词典与 meta', async () => {
    const { fetchImpl, calls } = fakeFetch(read('trade2-stats-zh-CN.json'))
    const opts = await options(fetchImpl, '2026-09-07')
    const result = await runBuild(opts)
    expect(result).toEqual({ ok: true, regressions: {}, skipped: [] })
    for (const locale of ['zh-CN', 'zh-TW']) {
      const dir = join(opts.dictDir, locale)
      const stats = JSON.parse(await readFile(join(dir, 'stats.json'), 'utf8'))
      expect(stats.entries).toHaveLength(4)
      expect(stats._meta.tier).toBe('primary')
      const passives = JSON.parse(await readFile(join(dir, 'passives.json'), 'utf8'))
      const manifest = JSON.parse(
        await readFile(join(SOURCES_DIR, `passives.${locale}.json`), 'utf8'),
      )
      const nodes = Object.keys(manifest.entries).length
      expect(Object.keys(passives.entries).length + Object.keys(passives.originals).length).toBe(
        nodes,
      )
      expect(calls.some((url) => url.includes('passive') || url.includes('wegame'))).toBe(false)
      const gems = JSON.parse(await readFile(join(dir, 'gems.json'), 'utf8'))
      expect(gems._meta).toMatchObject({ tier: 'primary', count: 0 })
      const items = JSON.parse(await readFile(join(dir, 'items.json'), 'utf8'))
      expect(items._meta).toMatchObject({ tier: 'primary', count: 0 })
      const ascendancies = JSON.parse(await readFile(join(dir, 'ascendancies.json'), 'utf8'))
      expect(Object.keys(ascendancies.entries)).toHaveLength(27)
      expect(
        JSON.parse(await readFile(join(dir, 'classes.json'), 'utf8')).entries.Witch,
      ).toBeDefined()
      expect(
        JSON.parse(await readFile(join(dir, 'inventories.json'), 'utf8')).entries.Charm1,
      ).toBeDefined()
      const meta = JSON.parse(await readFile(join(dir, 'meta.json'), 'utf8'))
      expect(meta.locale).toBe(locale)
      expect(meta.builtAt).toBe('2026-09-07T00:00:00.000Z')
      expect(meta.counts).toEqual({
        stats: 4,
        passives: Object.keys(passives.entries).length,
        ...(locale === 'zh-TW' && { grantedGems: 90 }),
        gems: 0,
        bases: 0,
        uniques: 0,
        ascendancies: 27,
        classes: 10,
        inventories: 14,
      })
      expect(meta.audit.stats.placeholderMismatch).toEqual(['explicit.stat_charm_slot#0'])
      expect(meta.audit.stats.multiPlaceholderIds).toBeUndefined()
      expect(meta.audit.stats.literalNumberIds).toBeUndefined()
      expect(meta.audit.stats.literalSkipped).toBeUndefined()
      const review = JSON.parse(
        await readFile(join(dir, '_review', 'multi-placeholder.json'), 'utf8'),
      )
      expect(review.entries.map((e: { key: string }) => e.key)).toEqual(['explicit.stat_recover#0'])
      const literalReview = JSON.parse(
        await readFile(join(dir, '_review', 'literal-number.json'), 'utf8'),
      )
      expect(literalReview.entries.map((e: { key: string }) => e.key)).toEqual([
        'explicit.stat_literal#0',
      ])
      expect(literalReview.entries[0].en).toBe('Recover #% of Life every 4 seconds')
      expect(meta.coverage.synthetic).toMatchObject({
        files: 3,
        modCandidates: 21,
        modTranslated: 2,
        namesTranslated: 0,
      })
      expect(meta.coverage.synthetic.rate).toBeCloseTo(2 / 21, 10)
      expect(meta.coverage.local).toBeNull()
      expect(meta.sources.map((s: { name: string }) => s.name)).toContain(`trade2-${locale}-stats`)
      // 当前三服均为 1.0，不应有跨版本 join 或其他告警。
      expect(meta.warnings).toEqual([])
      // 小样本原有 8 个对象。新加的 90 个授予物中，1 个已在小样本里。
      expect(meta.audit.gems.originals).toBe(8 + 90 - 1)
      expect(meta.audit.items).toEqual({ bases: 8, uniques: 4 })
      expect(meta.sources.map((s: { name: string }) => s.name)).toContain('trade2-en-items')
    }
    const zhCN = JSON.parse(await readFile(join(opts.dictDir, 'zh-CN', 'meta.json'), 'utf8'))
    expect(zhCN.gameVersion).toBe('1.0')
    expect(zhCN.leagueName).toBe('测试联盟')
    const zhTW = JSON.parse(await readFile(join(opts.dictDir, 'zh-TW', 'meta.json'), 'utf8'))
    expect(zhTW.gameVersion).toBe('1.0')
    expect(zhTW.leagueName).toBeNull()
    // 每个 URL 只请求一次
    expect(new Set(calls).size).toBe(calls.length)
  })

  it('离线模式复用缓存，不发请求', async () => {
    const first = fakeFetch(read('trade2-stats-zh-CN.json'))
    const opts = await options(first.fetchImpl, '2026-09-07')
    await runBuild(opts)
    const second = fakeFetch(read('trade2-stats-zh-CN.json'))
    const result = await runBuild({
      ...opts,
      fetchImpl: second.fetchImpl,
      offline: true,
      today: '2026-09-09',
    })
    expect(result.ok).toBe(true)
    expect(second.calls).toEqual([])
  })

  it('缺少标题来源时保留已生成的词库，不用全英文表覆盖', async () => {
    const opts = await options(fakeFetch(read('trade2-stats-zh-CN.json')).fetchImpl, '2026-09-07')
    await runBuild(opts)
    const file = join(opts.dictDir, 'zh-CN', 'passives.json')
    const before = await readFile(file, 'utf8')
    const empty = await tempDir('poe2-missing-titles-')
    const result = await runBuild({ ...opts, offline: true, sourcesDir: empty })
    expect(result.skipped).toEqual(['zh-CN', 'zh-TW'])
    expect(result.ok).toBe(false)
    expect((await runBuild({ ...opts, sourcesDir: empty, allowRegression: true })).ok).toBe(false)
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it('覆盖率回归时不写文件，--allow-regression 放行', async () => {
    const good = fakeFetch(read('trade2-stats-zh-CN.json'))
    const opts = await options(good.fetchImpl, '2026-09-07')
    await runBuild(opts)
    // 去掉所有分组里的 stat_life（explicit 与 fractured 译文相同，只删一组会被另一组顶上）后，合成样本命中从 2/21 降到 0/21
    const degraded = JSON.parse(read('trade2-stats-zh-CN.json'))
    for (const group of degraded.result) {
      group.entries = group.entries.filter((e: { id: string }) => !e.id.endsWith('.stat_life'))
    }
    const bad = fakeFetch(JSON.stringify(degraded))
    const blocked = await runBuild({ ...opts, fetchImpl: bad.fetchImpl, today: '2026-09-08' })
    expect(blocked.ok).toBe(false)
    expect(Object.keys(blocked.regressions)).toEqual(['zh-CN', 'zh-TW'])
    const untouched = JSON.parse(await readFile(join(opts.dictDir, 'zh-CN', 'stats.json'), 'utf8'))
    expect(untouched.entries).toHaveLength(4)

    const allowed = await runBuild({
      ...opts,
      fetchImpl: bad.fetchImpl,
      today: '2026-09-08',
      allowRegression: true,
    })
    expect(allowed.ok).toBe(true)
    const rewritten = JSON.parse(await readFile(join(opts.dictDir, 'zh-CN', 'stats.json'), 'utf8'))
    expect(rewritten.entries).toHaveLength(3)
  })

  it('关闭灰区移除天赋和授予宝石，继续生成两个英文索引', async () => {
    const { fetchImpl } = fakeFetch(read('trade2-stats-zh-CN.json'))
    const opts = await options(fetchImpl, '2026-09-07')
    await runBuild(opts)
    const dir = join(opts.dictDir, 'zh-CN')
    const grants = join(opts.dictDir, 'zh-TW', 'grantedGems.json')
    expect(JSON.parse(await readFile(grants, 'utf8'))._meta.count).toBe(90)
    const before = await readFile(join(dir, 'gems.json'), 'utf8')
    const second = fakeFetch(read('trade2-stats-zh-CN.json'))
    const result = await runBuild({
      ...opts,
      fetchImpl: second.fetchImpl,
      today: '2026-09-08',
      allowGray: false,
      sourcesDir: join(dir, 'missing'),
    })
    expect(result.ok).toBe(true)
    await expect(readFile(grants)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(join(dir, 'passives.json'))).rejects.toMatchObject({ code: 'ENOENT' })
    expect(JSON.parse(await readFile(join(dir, 'gems.json'), 'utf8')).originals).toEqual(
      JSON.parse(before).originals,
    )
    expect(JSON.parse(await readFile(join(dir, 'items.json'), 'utf8')).originals.bases).toContain(
      'Iron Ring',
    )
    expect(second.calls).toContain(trade2Url('en', 'items'))
    const meta = JSON.parse(await readFile(join(dir, 'meta.json'), 'utf8'))
    expect(meta.audit.passives).toBeNull()
    expect(meta.sources).toHaveLength(4)
  })

  it('缺少英文身份来源时不能覆盖原表，不能用列表页回填', async () => {
    const { fetchImpl } = fakeFetch(read('trade2-stats-zh-CN.json'))
    const opts = await options(fetchImpl, '2026-09-07')
    await runBuild(opts)
    const file = join(opts.dictDir, 'zh-CN', 'meta.json')
    const before = await readFile(file, 'utf8')
    const second = fakeFetch(read('trade2-stats-zh-CN.json'), [trade2Url('en', 'items')])
    await expect(
      runBuild({ ...opts, fetchImpl: second.fetchImpl, today: '2026-09-08' }),
    ).rejects.toThrow('404')
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it('单服未核准的天赋不影响另一服，失败服不写半成品', async () => {
    const { fetchImpl } = fakeFetch(read('trade2-stats-zh-CN.json'))
    const sourcesDir = await tempDir('poe2-passives-')
    for (const name of ['passives.json', 'passives.zh-TW.json'])
      await writeFile(join(sourcesDir, name), await readFile(join(SOURCES_DIR, name)))
    const opts = await options(fetchImpl, '2026-09-07', { sourcesDir })
    expect(await runBuild(opts)).toMatchObject({ ok: false, skipped: ['zh-CN'] })
    await expect(readFile(join(opts.dictDir, 'zh-CN', 'items.json'))).rejects.toMatchObject({
      code: 'ENOENT',
    })
    expect(
      JSON.parse(await readFile(join(opts.dictDir, 'zh-TW', 'meta.json'), 'utf8')).counts.passives,
    ).toBeGreaterThan(0)
  })
})

it('英文与目标服版本不一致时在发请求和写词典前停止', async () => {
  const { fetchImpl, calls } = fakeFetch('')
  const dir = await tempDir('poe2-versions-')
  await writeFile(
    join(dir, 'versions.json'),
    JSON.stringify({ en: '1.0', 'zh-CN': '1.0', 'zh-TW': '0.5' }),
  )
  await expect(
    runBuild(await options(fetchImpl, '2026-09-07', { overridesDir: dir })),
  ).rejects.toThrow('不同版本')
  expect(calls).toEqual([])
})
