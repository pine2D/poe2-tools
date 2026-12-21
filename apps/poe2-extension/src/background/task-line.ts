import type { Paragraph } from '../extract/native'

const style = /〚\+(\d+)〛([^〚〛]+)〚-\1〛/g
const targets =
  /^(?:(?:talk|speak) (?:to|with)|return to|kill|defeat)\s+〚〛(?:\s*(?:,|and|&)\s*〚〛)*$/i
export const personSlot = '〚npc〛'
export const fixedName = /^〚\+(\d+)〛[^〚〛]+〚-\1〛$/
const markedText = (id: string, name: string) => `〚+${id}〛${name}〚-${id}〛`

// DOM 仍由 Paragraph 按原编号写回。单独保护明确的人名，句尾奖励不参与译句的语序。
export function taskLine(
  source: string,
  tags: NonNullable<Paragraph['taskTags']>,
  npc: (s: string) => string,
  reward: (s: string) => string,
) {
  const names = new Map<string, string>()
  const badges = new Set<string>()
  const spans = [...source.matchAll(style)]
  let end = source.length
  const people = []
  for (let i = spans.length - 1; i >= 0; i--) {
    const m = spans[i]
    if (!m) continue
    const [, id, body] = m
    if (!id || !body) continue
    const kind = tags[Number(id)]
    if (kind === 'npc') {
      const zh = markedText(id, npc(body.trim()))
      names.set(id, zh)
      people.push({ start: m.index, end: m.index + m[0].length, zh })
    }
    if (kind === 'reward' && !source.slice(m.index + m[0].length, end).trim()) {
      badges.add(id)
      end = m.index
    }
  }
  const text = source.slice(0, end).trimEnd()
  // 没有句末标点时，只接受一个动作加完整的目标列表。复合任务的后一个动作可能仍需宾语。
  const shape = text.replace(style, '〚〛')
  const complete = /[.!?]$/.test(text) || targets.test(shape)
  if (!complete) badges.clear()
  const instruction = badges.size ? text : source
  const suffix = source
    .slice(instruction.length)
    .replace(style, (_, id: string, body: string) => markedText(id, reward(body.trim())))
  // 只处理已经通过旧格式检查的缓存。移走徽标，保留落在徽标后面的动作。
  function restoreCached(value: string) {
    return value
      .replace(style, (full, id: string) => {
        if (badges.has(id)) return ''
        return names.get(id) ?? full
      })
      .trimEnd()
  }
  // 仅一个动作、一个已标明的人物，不能把其他句子的称谓或条件带到这行。
  const person =
    people.length === 1 && targets.test(shape.replace(/\.$/, '')) ? people[0] : undefined
  return { instruction, suffix, people, person, restoreCached }
}
