import type { DictIndex } from '../dict/index'
import type { Locale, StatEntry } from '../dict/types'
import { applySign, fillNumbers, leadingSign, normalizeNumbers, templateKey } from '../text/numbers'

export interface ModTranslation {
  statId: string
  text: string
}

// 按词典条目声明的 order 重排源行数字：译文第 k 个 '#' 取源行第 order[k] 个数字。
// 未声明 order 时按原顺序；order 长度与数字个数不一致，或下标越界，一律 fail-closed 返回 null。
function orderNumbers(
  numbers: readonly string[],
  order: readonly number[] | undefined,
): string[] | null {
  if (order === undefined) return [...numbers]
  if (order.length !== numbers.length) return null
  const reordered: string[] = []
  for (const i of order) {
    const value = numbers[i]
    if (value === undefined) return null
    reordered.push(value)
  }
  return reordered
}

// 编号词缀行正文 → 目标语言。数字归一化后按模板键查 stats，按 order（若声明）重排后回填；
// 任何一步失败返回 null。
// Has 开头的词条在两服快照中的前缀不同，不能与无 Has 的词条合并。
function pluralCharmId(key: string, locale: Locale): string | undefined {
  if (key === '# charm slots') return 'explicit.stat_2582079000'
  if (key === 'has # charm slots')
    return locale === 'zh-CN' ? 'implicit.stat_1416292992' : 'explicit.stat_1416292992'
  return undefined
}

function findStat(template: string, numbers: readonly string[], index: DictIndex) {
  const key = templateKey(template)
  const sign = leadingSign(template)
  const charmId = pluralCharmId(key, index.locale)
  if (
    (charmId || numbers.some((n) => n.startsWith('('))) &&
    sign &&
    !/^[+-]#/.test(template.trimStart())
  )
    return null
  let candidates = index.statsByKey.get(key)
  if (!candidates && charmId) {
    const singular = index.statsByKey.get(key.slice(0, -1))
    const current = key === '# charm slots' ? 'explicit.stat_554899692' : 'explicit.stat_1416292992'
    if (!singular?.some((e) => e.id === charmId || e.id === current)) return null
    candidates = singular
  }
  // 同形词缀可能只有固定数字不同。只有 # 接受变量，其他数字按原文核对。
  let found: { entry: StatEntry; values: string[]; variableFirst: boolean } | null = null
  for (const entry of candidates ?? []) {
    const slots = entry.en.match(/#|\d+(?:\.\d+)?/g) ?? []
    if (
      slots.length !== numbers.length ||
      slots.some((slot, i) => slot !== '#' && slot !== numbers[i])
    )
      continue
    if (slots[0] !== '#' && sign !== leadingSign(entry.en)) continue
    if (entry.en === entry.text) return null
    if (
      found &&
      (templateKey(found.entry.en) !== templateKey(entry.en) ||
        found.entry.text !== entry.text ||
        JSON.stringify(found.entry.order) !== JSON.stringify(entry.order))
    )
      return null
    found ??= {
      entry,
      values: numbers.filter((_, i) => slots[i] === '#'),
      variableFirst: slots[0] === '#',
    }
  }
  return found
}

export function translateModLine(body: string, index: DictIndex): ModTranslation | null {
  const { template, numbers } = normalizeNumbers(body)
  const found = findStat(template, numbers, index)
  if (!found) return null
  const { entry, values, variableFirst } = found
  const ordered = orderNumbers(values, entry.order)
  if (ordered === null) return null
  // 前导符号跟着源行第一个数字：找出译文里接收该数字的占位符序号（order 未声明时即第一个）。
  const signPlaceholderIndex = entry.order === undefined ? 0 : entry.order.indexOf(0)
  const target = applySign(
    entry.text,
    variableFirst ? leadingSign(template) : '',
    signPlaceholderIndex === -1 ? 0 : signPlaceholderIndex,
  )
  const filled = fillNumbers(target, ordered)
  return filled === null ? null : { statId: entry.id, text: filled }
}

// 普通行正文按基底名 / 传奇名精确匹配
export function translateNameLine(body: string, index: DictIndex): string | null {
  const key = body.trim()
  if (key === '') return null
  return index.bases.get(key) ?? index.uniques.get(key) ?? null
}
