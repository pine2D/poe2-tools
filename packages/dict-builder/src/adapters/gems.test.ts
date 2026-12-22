import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildGemsDict, parseRepoeSkillGems } from './gems'
import { parseListPage } from './poe2dbList'

const fixtures = fileURLToPath(new URL('../../fixtures/', import.meta.url))
const read = (file: string): string => readFileSync(`${fixtures}${file}`, 'utf8')
const repoe = parseRepoeSkillGems(JSON.parse(read('repoe-skill-gems-mini.json')))
const en = parseListPage(read('poe2db-list-gem-us.html'), 'gem').names
const cn = parseListPage(read('poe2db-list-gem-cn.html'), 'gem').names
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

describe('buildGemsDict', () => {
  it('复核只适用于同服同版本、同 ID 和原始双语名，来源改名后重新走阶数核对', () => {
    const title = (
      locale: 'zh-TW' | 'zh-CN',
      version = '1.0',
      text = '痕跡強度 II',
      id = 'SupportGemInterludeThree',
    ) =>
      buildGemsDict({
        locale,
        gems: [{ gameId: `Metadata/Items/Gem/${id}`, name: 'Remnant Potency III' }],
        noBaseItem: 0,
        en: new Map([['Remnant_Potency_III', 'Remnant Potency III']]),
        target: new Map([['Remnant_Potency_III', text]]),
        meta: { ...meta, gameVersion: version },
      }).dict.entries[id]?.text
    expect(title('zh-TW')).toBe('痕跡強度 III')
    expect(title('zh-CN')).toBe('Remnant Potency III')
    expect(title('zh-TW', '1.1')).toBe('Remnant Potency III')
    expect(title('zh-TW', '1.0', '新名稱 III')).toBe('新名稱 III')
    expect(title('zh-TW', '1.0', '新名稱 II')).toBe('Remnant Potency III')
    expect(title('zh-TW', '1.0', '痕跡強度 II', 'Other')).toBe('Remnant Potency III')
  })

  it('宝石两边阶数不同则显示原名，同阶无空格仍可用', () => {
    const entry = (text: string) =>
      buildGemsDict({
        gems: [{ gameId: 'Metadata/Items/Gem/SupportGemPower', name: 'Power III' }],
        noBaseItem: 0,
        en: new Map([['Power_III', 'Power III']]),
        target: new Map([['Power_III', text]]),
        meta,
      }).dict.entries.SupportGemPower
    expect(entry('力量 II')?.text).toBe('Power III')
    expect(entry('力量III')?.text).toBe('力量III')
  })

  const { dict, audit } = buildGemsDict({ ...repoe, en, target: cn, meta })

  it('键为 gameId 末段；重名宝石共享译名；占位名跳过；us 页英文名不等或目标页缺失不输出', () => {
    expect(dict.entries).toEqual({
      SkillGemFlameblast: { en: 'Flameblast', text: '烈焰爆破' },
      SupportGemConsideredCasting: { en: 'Considered Casting', text: '审慎施法' },
      SupportGemMorrigansInsight: { en: "Mórrigan's Insight", text: '莫丽根的洞察' },
      SupportGemUnleash: { en: 'Unleash', text: '释出' },
      SkillGemAscendancyUnleash: { en: 'Unleash', text: '释出' },
      SkillGemComingSoon: { en: 'Coming Soon', text: '敬请期待' },
    })
    expect(dict._meta).toEqual({ ...meta, tier: 'gray', count: 6 })
  })

  it('审计计数', () => {
    expect(audit).toEqual({
      candidates: 9,
      joined: 6,
      missingInEn: 1,
      enMismatch: ['Renamed_Gem: Renamed Gem ≠ Renamed Gem Two'],
      missingInTarget: 1,
      sameAsEn: 0,
      repoeGems: 11,
      noBaseItem: 1,
      skippedPlaceholder: 2,
      duplicateKey: 0,
    })
  })
})
