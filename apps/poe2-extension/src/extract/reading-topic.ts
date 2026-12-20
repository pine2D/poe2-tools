import type { Part } from './native'
import { headingLevel } from './visibility'

// 只取已通过正文扫描的原文。向后台传固定类别，不附带邻段、标题或网址。
const gear =
  /\b(?:gear|equipment|weapons?|armou?r|helmets?|boots|gloves|rings?|amulets?|belts?|shields?)\b/i
const weaponSet = /\bweapon sets?\b/i
const socket = /\bsockets?\b/i
const supplies = /\b(?:waystones?|stockpile|inventory|supplies|restock|refill)\b/i
const modifiers = /\b(?:affix(?:es)?|modifiers?|mods?|prefix(?:es)?|suffix(?:es)?)\b/i

interface Section {
  headings: string[]
  previous: string
}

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
  if (/\bslot in\b/i.test(text)) {
    const clue = evidence((s) => socket.test(s) || gear.test(s))
    if (socket.test(clue)) return '插槽镶嵌'
    if (weaponSet.test(clue)) return '武器组配置'
    if (gear.test(clue)) return '更换装备'
  }
  return weaponSet.test(text) ? '武器组配置' : ''
}

export function readingTopics(parts: readonly Part[]) {
  const topics = new Map<Part, string>()
  if (!parts.some((p) => !p.local && /\b(?:pool|slot in|weapon sets?|stash)\b/i.test(p.text)))
    return topics
  // 章节各自保存标题层级。子标题可继承上级，退出嵌套章节时恢复外层，避免重排已译段。
  const sections = new Map<Element | null, Section>()
  for (const part of parts) {
    if (part.local) continue
    const el = part.node.parentElement
    if (!el) continue
    const group = el.closest('section,article,details,[role=tabpanel],.step,tr')
    let state = sections.get(group)
    if (!state) {
      state = { headings: [], previous: '' }
      sections.set(group, state)
    }
    const text = part.english
    const heading = el.closest('h1,h2,h3,h4,h5,h6,[role=heading],.section-title,.zone-header')
    const level = heading && headingLevel(heading)
    if (level) {
      state.headings.length = level
      state.headings[level - 1] = text
      state.previous = ''
      continue
    }
    const topic = topicFor(text, state)
    if (topic) topics.set(part, topic)
    state.previous = text
  }
  return topics
}
