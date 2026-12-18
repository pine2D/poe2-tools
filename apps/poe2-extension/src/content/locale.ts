import type { Term } from '@poe2-tools/l10n-core'

// 两服共用导入词条。界面展示与搜索只采用当前服的名称和数值模板。
export function realmTerms(terms: Term[], locale: unknown): Term[] {
  if (locale !== 'zh-TW') return terms
  return terms.map((term) => {
    const tw = term.source.includes('zh-TW') || term.id.startsWith('input:zh-TW:')
    return { ...term, inputOnly: !tw }
  })
}
