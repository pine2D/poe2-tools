import { equipmentTopic } from '@poe2-tools/guide-core'
import { references } from '../guide/references'
import type { Part } from './native'
import { headingLevel } from './visibility'

// 只取已通过正文扫描的原文。向后台传固定类别和术语，不附带邻段、标题或网址。
const weaponSet = /\bweapon sets?\b/i
const supplies = /\b(?:waystones?|stockpile|inventory|supplies|restock|refill)\b/i
const modifiers = /\b(?:affix(?:es)?|modifiers?|mods?|prefix(?:es)?|suffix(?:es)?)\b/i
const comparison = /\bbefore and after[.!]?$/i
const mapping =
  /\b(?:mapping|map runs?|run(?:ning)? maps|waystone drops?|use (?:\w+ )?waystones?)\b/i
const crafting = /\b(?:crafting|craft an?|recraft(?:ing)?)\b/i

function activity(text: string) {
  if (mapping.test(text) === crafting.test(text)) return ''
  return mapping.test(text) ? '刷图前后' : '制作前后'
}

interface Section {
  headings: string[]
  previous: string
  activity?: string
  names: Map<string, 'known' | 'conflict' | [Part, string][]>
}

export type ReadingTopic = string | { subject: string; references: [string, string][] }

function topicFor(text: string, section: Section) {
  // 原句优先，其次是最近的相关标题，最后才看相邻正文。线索冲突时不猜。
  const evidence = (matches: (s: string) => boolean) => {
    if (matches(text)) return text
    for (let i = section.headings.length - 1; i >= 0; i--) {
      const title = section.headings[i]
      if (title && matches(title)) return title
    }
    return section.previous
  }
  if (
    /\bpool\b/i.test(text) &&
    !/\b(?:life|mana|health|reward|loot|drop|hit|shield) pool\b/i.test(text)
  ) {
    const clue = evidence((s) => supplies.test(s) || modifiers.test(s))
    if (supplies.test(clue) !== modifiers.test(clue))
      return supplies.test(clue) ? '物资库存' : '词缀池'
  }
  if (
    /\bstash\b/i.test(text) &&
    (/\b(?:search|filter|regex)\b/i.test(text) || /\b(?:AND|OR|NOT)\b/.test(text))
  )
    return '仓库搜索'
  if (/\bslot in\b/i.test(text)) return equipmentTopic(evidence((s) => !!equipmentTopic(s)))
  if (
    comparison.test(text) &&
    /^(?:count|check|compare|record|note|track|measure|log)\b/i.test(text)
  )
    return section.activity ?? ''
  return weaponSet.test(text) ? '武器组配置' : ''
}

export function readingTopics(parts: readonly Part[]) {
  const topics = new Map<Part, ReadingTopic>()
  if (
    !parts.some(
      (p) =>
        !p.local &&
        /\b(?:pool|slot in|weapon sets?|stash|stones?|overseers?|before and after)\b/i.test(p.text),
    )
  )
    return topics
  function refer(part: Part, word: string, name: string) {
    const topic = topics.get(part)
    if (typeof topic === 'object') topic.references.push([word, name])
    else topics.set(part, { subject: topic ?? '', references: [[word, name]] })
  }
  // 章节各自保存标题层级。子标题可继承上级，退出嵌套章节时恢复外层，避免重排已译段。
  const sections = new Map<Element | null, Section>()
  for (const part of parts) {
    if (part.local) continue
    const el = part.node.parentElement
    if (!el) continue
    const group = el.closest('section,article,details,[role=tabpanel],.step,.session-socket,tr')
    let state = sections.get(group)
    if (!state) {
      state = { headings: [], previous: '', names: new Map() }
      sections.set(group, state)
    }
    const text = part.english
    const heading = el.closest('h1,h2,h3,h4,h5,h6,[role=heading],.section-title,.zone-header')
    const level = heading && headingLevel(heading)
    if (level) {
      state.headings.length = level
      state.headings[level - 1] = text
      state.previous = ''
      state.activity = ''
      state.names.clear()
      for (const title of state.headings) {
        if (!title) continue
        if (mapping.test(title) || crafting.test(title)) state.activity = activity(title)
        for (const { name, full, conflict } of references) {
          if (conflict.test(title)) state.names.set(name, 'conflict')
          else if (full.test(title)) state.names.set(name, 'known')
        }
      }
      continue
    }
    if (mapping.test(text) || crafting.test(text)) state.activity = activity(text)
    const subject = topicFor(text, state)
    if (subject) topics.set(part, subject)
    for (const { short, full, conflict, name } of references) {
      // 同节的完整链接可能出现在指令之后。遇到冲突就结束该词的指代，不再向前或向后借用。
      if (conflict.test(text)) {
        state.names.set(name, 'conflict')
        continue
      }
      const previous = state.names.get(name)
      if (full.test(text)) {
        if (Array.isArray(previous)) for (const [p, word] of previous) refer(p, word, name)
        state.names.set(name, 'known')
      }
      const word = short.exec(text)?.[0]
      if (!word) continue
      const evidence = state.names.get(name)
      if (evidence === 'known') refer(part, word, name)
      else if (Array.isArray(evidence)) evidence.push([part, word])
      else if (!evidence) state.names.set(name, [[part, word]])
    }
    state.previous = text
  }
  return topics
}
