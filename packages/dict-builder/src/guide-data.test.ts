import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { REPO_ROOT } from './config'

function table(file: string) {
  return JSON.parse(readFileSync(resolve(REPO_ROOT, 'data', file), 'utf8'))
}

it('两服攻略地名包含第五、六章，且记录双语来源', () => {
  for (const locale of ['zh-CN', 'zh-TW']) {
    const data = table(`l10n/guide/quest-names.${locale}.json`)
    const names = new Map(data.entries)
    for (const area of [
      'Oriath Harbour',
      'Slums of Theopolis',
      'Corrupted Expanse',
      'Domain of the Beast',
    ])
      expect(names.get(area)).toMatch(/[一-龥]/)
    for (const act of ['Act_5', 'Act_6'])
      expect(
        data._meta.sources.filter((s: { url: string }) => s.url.endsWith(`/${act}`)),
      ).toHaveLength(2)
  }
})

it('国服补齐 1.0 重要天赋，网站发布的词缀没有占位文本', () => {
  const nodes = table('dict/zh-CN/passives.json').entries
  for (const id of [
    'duelist30',
    'duelist33',
    'duelist36',
    'duelist39',
    'mana_leech19',
    'warcries49',
  ])
    expect(nodes[id]?.text, id).toMatch(/[一-龥]/)
  for (const locale of ['zh-CN', 'zh-TW'])
    expect(JSON.stringify(table(`dict/${locale}/stats.json`).entries)).not.toMatch(
      /\bDNT\b|UNUSED Placeholder/,
    )
  expect(table('dict/zh-TW/gems.json').entries.SupportGemInterludeThree.text).not.toBe(
    '痕跡強度 II',
  )
})
