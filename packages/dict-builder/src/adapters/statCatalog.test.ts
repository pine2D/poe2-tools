import { describe, expect, it } from 'vitest'
import { buildStatCatalog } from './statCatalog'
import { parseTrade2Stats } from './trade2Stats'

const response = (texts: string[]) =>
  parseTrade2Stats({
    result: [
      {
        id: 'explicit',
        label: 'Explicit',
        entries: texts.map((text, i) => ({ id: `explicit.${i}`, text, type: 'explicit' })),
      },
    ],
  })
const input = {
  en: response([
    '#% increased Spirit',
    '#% increased Spirit',
    'Recover #% of Life every 4 seconds',
  ]),
  target: response(['该装备精魂提高 #%', '精魂提高 #%', '每 4 秒回复 #% 生命']),
  locale: 'zh-CN' as const,
  orderOverrides: {},
  sources: [
    {
      locale: 'en',
      url: 'https://example.org/en',
      sha256: 'a'.repeat(64),
      fetchedAt: '2026-10-20',
      gameVersion: 'unknown',
    },
    {
      locale: 'zh-CN',
      url: 'https://example.org/cn',
      sha256: 'b'.repeat(64),
      fetchedAt: '2026-10-20',
      gameVersion: 'unknown',
    },
  ],
}
describe('交易站原始词缀', () => {
  it('来源快照与原始模板完整保留，英文同文的不同身份不选主译名', () => {
    const catalog = buildStatCatalog(input)
    expect(catalog._meta.sources).toEqual(input.sources)
    expect(catalog.entries).toEqual(
      input.en.result[0]?.entries.map(({ id, text }, i) => ({
        id,
        en: text,
        text: input.target.result[0]?.entries[i]?.text,
      })),
    )
    expect(catalog.audit.unresolved).toEqual([
      { en: '#% increased spirit', sourceIds: ['explicit.0', 'explicit.1'] },
    ])
  })

  it('没有独立目标语言快照不能生成，错误哈希也不能冒充溯源', () => {
    expect(() => buildStatCatalog({ ...input, sources: input.sources.slice(0, 1) })).toThrow('快照')
    expect(() =>
      buildStatCatalog({
        ...input,
        sources: input.sources.map((s) => ({ ...s, sha256: '' })),
      }),
    ).toThrow('快照')
  })
})
