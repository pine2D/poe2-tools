// @vitest-environment node
// 搜索候选示意的示例名称（首页对照带右段与扩展介绍页共用）必须能在正式 zh-CN 词典里查到，
// 演示的“中文 → 英文”与扩展实际给出的候选一致（写法仿照 features/build-l10n/example.test.ts）
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { L1_DEMO_CANDIDATES, L1_DEMO_LABEL, L1_DEMO_QUERY } from './l1Demo'

const stats = JSON.parse(
  readFileSync(new URL('../../../../data/l10n/stats/zh-CN.json', import.meta.url), 'utf8'),
) as { entries: { en: string; text: string }[] }

// 扩展对原站界面的手工译文（data/l10n/coe-beta/ui.zh-CN.json，扩展构建时随包）
const ui = JSON.parse(
  readFileSync(new URL('../../../../data/l10n/coe-beta/ui.zh-CN.json', import.meta.url), 'utf8'),
) as { entries: Record<string, string> }

describe('L1_DEMO_CANDIDATES', () => {
  it('候选的中英文与扩展词缀表逐字一致', () => {
    expect(L1_DEMO_CANDIDATES.length).toBeGreaterThan(0)
    for (const [zh, en] of L1_DEMO_CANDIDATES)
      expect(stats.entries).toContainEqual(expect.objectContaining({ en, text: zh }))
  })

  it('每个候选的中文名都包含示例输入“抗性”，第一项是选中项“冰霜抗性 #% → #% to Cold Resistance”', () => {
    for (const [zh] of L1_DEMO_CANDIDATES) expect(zh).toContain(L1_DEMO_QUERY)
    expect(L1_DEMO_CANDIDATES[0]).toEqual(['冰霜抗性 #%', '#% to Cold Resistance'])
  })
})

describe('L1_DEMO_LABEL', () => {
  it('是扩展生效时原站搜索框标签 “Search modifiers for this base” 的译名，与 ui.zh-CN.json 逐字一致', () => {
    expect(L1_DEMO_LABEL).toBe('搜索此基底的词缀')
    expect(ui.entries['Search modifiers for this base']).toBe(L1_DEMO_LABEL)
  })
})
