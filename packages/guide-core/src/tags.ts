import type { PreparedBlock } from './prepare'

// 只接受本批请求过的段号，每个段号只取第一次有效闭合。
export interface TagSplitter {
  push(text: string): void
  hasOpening(id: string): boolean
  end(): string[]
}

// 允许译文的结束标签，或与开始标签配对。t/s 仍是未完整闭合的译文，留给调用方判断是否补译。
const TAG = /<([ts]) id="([^"]{1,64})">((?:(?!<\/?[st]\b)[\s\S])*?)<\/(t|\1)>/g
const compact = (text: string) => text.replace(/[\s\p{P}]/gu, '').toLowerCase()

export function createTagSplitter(
  expected: readonly (string | Pick<PreparedBlock, 'id' | 'protectedText'>)[],
  onBlock: (id: string, text: string) => void,
): TagSplitter {
  const wanted = new Map<string, string | undefined>()
  for (const b of expected) {
    if (typeof b === 'string') wanted.set(b, undefined)
    else wanted.set(b.id, b.protectedText)
  }
  const done = new Set<string>()
  let buffer = ''
  let depth = 0
  return {
    push(text) {
      buffer += text
      let consumed = 0
      for (const match of buffer.matchAll(TAG)) {
        const [, , id, body, close] = match
        // 只看完整段之间未配对的外层标签。错误的闭合不应吞掉下一段或被当作外层嵌套。
        for (const tag of buffer.slice(consumed, match.index).matchAll(/<(\/?)[st]\b/g))
          depth = tag[1] ? Math.max(0, depth - 1) : depth + 1
        consumed = match.index + match[0].length
        if (!id || !wanted.has(id) || done.has(id)) continue
        const text = (body ?? '').trim()
        // 正常 t/t 与既有 s/t 不变。沿用 s/s 时必须能对照原文，且中文不能来自还原的占位符。
        if (close === 's') {
          const source = wanted.get(id)
          if (
            source === undefined ||
            !/\p{Script=Han}/u.test(text) ||
            depth !== 0 ||
            compact(text) === compact(source)
          )
            continue
        }
        done.add(id)
        onBlock(id, text)
      }
      buffer = buffer.slice(consumed)
    },
    hasOpening(id) {
      return buffer.includes(`<t id="${id}">`)
    },
    end() {
      return [...wanted.keys()].filter((id) => !done.has(id))
    },
  }
}
