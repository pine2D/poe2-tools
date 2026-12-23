import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { buildStatCatalogs } from './build-stat-catalog'
import { trade2Url } from './config'
import { sha256, stableJson, writeJson } from './util/json'

it('只允许撤回冲突模板，新增命中和冲突不能掩盖其他台服漏译', async () => {
  const root = await mkdtemp(join(tmpdir(), 'poe2-regression-'))
  const output = (locale: string) => join(root, 'data/l10n/stats', `${locale}.json`)
  const date = '2026-12-17'
  try {
    await writeJson(join(root, 'data/dict/_overrides/stat-order.json'), {
      entries: { 'zh-CN': {}, 'zh-TW': {} },
    })
    const conflict = { id: 'duplicate', en: 'Gain # Armour', text: '甲 #' }
    const previous = { entries: [conflict, { id: 'old', en: 'Gain # Mana', text: '獲得 # 魔力' }] }
    for (const locale of ['en', 'zh-CN', 'zh-TW'] as const) {
      const base = join(root, `trade2-${locale}-stats-${date}`)
      const data = {
        result: [
          {
            id: 'explicit',
            label: 'test',
            entries: [
              {
                id: 'explicit.test',
                text: locale === 'en' ? 'Gain # Life' : '獲得 # 生命',
                type: 'explicit',
              },
              ...(locale === 'en' ? ['Gain # Armour'] : ['甲 #', '乙 #']).map((text) => ({
                id: conflict.id,
                text,
                type: 'explicit',
              })),
            ],
          },
        ],
      }
      await writeJson(`${base}.json`, data)
      await writeJson(`${base}.meta.json`, {
        url: trade2Url(locale, 'stats'),
        sha256: sha256(stableJson(data)),
        fetchedAt: date,
        httpStatus: 200,
        ua: 'test',
        lastModified: null,
      })
      if (locale !== 'en')
        await writeJson(output(locale), locale === 'zh-CN' ? { entries: [] } : previous)
    }
    await expect(buildStatCatalogs({ root, cacheDir: root, offline: true })).rejects.toThrow(
      /zh-TW.*Gain 17 Mana/,
    )
    expect(await readFile(output('zh-CN'), 'utf8')).toBe(stableJson({ entries: [] }))
    expect(await readFile(output('zh-TW'), 'utf8')).toBe(stableJson(previous))
    await writeJson(output('zh-TW'), { entries: [conflict] })
    await buildStatCatalogs({ root, cacheDir: root, offline: true })
    const updated = JSON.parse(await readFile(output('zh-TW'), 'utf8'))
    expect(updated.audit.ambiguousIds).toEqual([conflict.id])
    expect(updated.entries).toEqual([
      { id: 'explicit.test', en: 'Gain # Life', text: '獲得 # 生命' },
    ])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
