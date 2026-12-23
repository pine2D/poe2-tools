import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildGemsDict, parseRepoeSkillGems } from './gems'

const fixtures = fileURLToPath(new URL('../../fixtures/', import.meta.url))
const read = (file: string): string => readFileSync(`${fixtures}${file}`, 'utf8')
const repoe = parseRepoeSkillGems(JSON.parse(read('repoe-skill-gems-mini.json')))
const meta = { source: 'test', gameVersion: '0.5', fetchedAt: '2026-09-07T00:00:00Z' }

describe('parseRepoeSkillGems', () => {
  it('顶层键即 gameId，display_name 为英文名；base_item 为 null 的只计数', () => {
    expect(repoe.gems).toHaveLength(11)
    expect(repoe.gems[0]).toEqual({
      gameId: 'Metadata/Items/Gems/SkillGemFlameblast',
      name: 'Flameblast',
    })
    expect(repoe.noBaseItem).toBe(1)
  })
  it('拒绝不合法形态并指出位置', () => {
    expect(() => parseRepoeSkillGems([])).toThrow('顶层')
    expect(() => parseRepoeSkillGems({ 'Metadata/X': { base_item: {} } })).toThrow('Metadata/X')
  })
})

it('同名 ID 分别保留原名，跳过占位符，拒绝键冲突', () => {
  const { dict, audit, byId } = buildGemsDict({ ...repoe, meta })
  expect(byId.size).toBe(8)
  expect(byId.get('Metadata/Items/Gem/SkillGemAscendancyUnleash')).toBe('Unleash')
  expect(byId.has('Metadata/Items/Gems/SkillGemAscendancyUnleash')).toBe(false)
  expect(byId.has('Metadata/Items/Gem/SkillGemDntAxeChop')).toBe(false)
  expect(dict.entries).toEqual({})
  expect(dict.originals).toMatchObject({
    SkillGemAscendancyUnleash: 'Unleash',
    SupportGemUnleash: 'Unleash',
  })
  expect(dict.originals).not.toHaveProperty('SkillGemDntAxeChop')
  expect(audit).toEqual({ repoeGems: 11, noBaseItem: 1, skippedPlaceholder: 3, originals: 8 })
  expect(() => buildGemsDict({ ...repoe, meta, gems: [...repoe.gems, ...repoe.gems] })).toThrow(
    '重复宝石',
  )
  expect(() =>
    parseRepoeSkillGems({ X: { base_item: { id: 'Y', display_name: 'Name' } } }),
  ).toThrow('base_item.id')
})
