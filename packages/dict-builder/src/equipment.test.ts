import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { REPO_ROOT } from './config'
import { EQUIPMENT_COMMIT, EQUIPMENT_SOURCE_SHA256, EQUIPMENT_VERSION } from './equipment'
import { sha256 } from './util/json'

function data(path: string) {
  return JSON.parse(readFileSync(join(REPO_ROOT, 'data', path), 'utf8'))
}

it('装备识别表与固定提交、两服词典和人工前后缀同步', () => {
  const { _meta, ...index } = data('equipment/signatures.json')
  expect(_meta).toMatchObject({
    tier: 'primary',
    gameVersion: EQUIPMENT_VERSION,
    commit: EQUIPMENT_COMMIT,
    sourceSha256: EQUIPMENT_SOURCE_SHA256,
    sha256: sha256(JSON.stringify(index)),
  })
  for (const locale of ['zh-CN', 'zh-TW']) {
    expect(data(`dict/${locale}/items.json`)._meta.gameVersion).toBe(_meta.gameVersion)
    expect(data(`dict/${locale}/meta.json`).sources).toContainEqual(
      expect.objectContaining({ name: 'trade2-en-items', sha256: _meta.tradeItemsSha256 }),
    )
  }
  const entries = data('l10n/coe-beta/affix-names.zh-CN.json').entries
  expect(index.affixes).toHaveLength(entries.length)
  for (const { id, kind, en } of entries)
    expect(index.affixes).toContainEqual({ id, kind, name: en })
  const names = Object.values(index.serleBases).flat()
  expect(new Set(names).size).toBe(names.length)
})
