import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { buildStatCatalogs } from './build-stat-catalog'
import { trade2Url } from './config'
import { sha256, stableJson, writeJson } from './util/json'

it('新命中不抵消台服漏译，双服源文件都保持原样', async () => {
  const root = await mkdtemp(join(tmpdir(), 'poe2-regression-'))
  const empty = { 'zh-CN': [], 'zh-TW': [] }
  const output = (locale: string) => join(root, 'data/l10n/stats', `${locale}.json`)
  const date = '2026-12-17'
  try {
    await writeJson(join(root, 'data/dict/_overrides/stat-order.json'), {
      entries: { 'zh-CN': {}, 'zh-TW': {} },
    })
    await writeJson(join(root, 'data/l10n/stat-decisions.json'), { entries: empty })
    const previous = { entries: [{ id: 'old', en: 'Gain # Mana', text: '獲得 # 魔力' }] }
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
            ],
          },
        ],
      }
      await writeJson(`${base}.json`, data)
      await writeJson(`${base}.meta.json`, {
        url: trade2Url(locale, 'stats'),
        sha256: sha256(stableJson(data)),
        fetchedAt: date,
      })
      if (locale !== 'en')
        await writeJson(output(locale), locale === 'zh-CN' ? { entries: [] } : previous)
    }
    await expect(buildStatCatalogs({ root, cacheDir: root, offline: true })).rejects.toThrow(
      /zh-TW.*Gain 17 Mana/,
    )
    expect(await readFile(output('zh-CN'), 'utf8')).toBe(stableJson({ entries: [] }))
    expect(await readFile(output('zh-TW'), 'utf8')).toBe(stableJson(previous))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
