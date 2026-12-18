import { unescapeHtml } from './poe2dbList'

type Card = { name: string; body: string; tags: string }
const plain = (s: string) =>
  unescapeHtml(s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ''))
    .replace(/\[[^[\]|]+\|([^[\]|]+)\]/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()

export function parseGemDetails(html: string) {
  const cards = new Map<string, Card>()
  const conflicts = new Set<string>()
  const sections = html.split('<div class="flex-grow-1 ms-2">')
  for (const [index, section] of sections.entries()) {
    if (!index) continue
    const row =
      /^<div><a class="(?:gemitem|gem_[a-z]+)"[^>]*href="\/(?:us|cn|tw)\/([^"]+)"[^>]*>([^<]+)<\/a><\/div><div class="default">([\s\S]*?)<\/div>(?:<div>[^<]*<\/div>)?([\s\S]*?)<\/div><\/div><\/div>/.exec(
        section,
      )
    if (!row?.[1] || !row[2] || !row[4] || /<div\b/.test(row[4])) continue
    // 同一标识可以有圆盾、剑等多种版本，图标名只用于同源对齐。
    const icon = /alt="([^"]+)"[^>]*><\/a><\/div>$/.exec(
      sections[index - 1]?.slice(-280) ?? '',
    )?.[1]
    const id = JSON.stringify([row[1], icon])
    const card = { name: plain(row[2]), body: plain(row[4]), tags: plain(row[3] ?? '') }
    const prior = cards.get(id)
    if (prior && (prior.body !== card.body || prior.name !== card.name || prior.tags !== card.tags))
      conflicts.add(id)
    cards.set(id, card)
  }
  for (const id of conflicts) cards.delete(id)
  return cards
}

export function joinGemDetails(
  en: Map<string, Card>,
  local: Map<string, Card>,
  names: { en: string; text: string }[],
) {
  const allowed = new Set(names.map((n) => JSON.stringify([n.en, n.text])))
  const results = new Map<string, string>()
  const byName = new Map<string, Map<string, string>>()
  function add(key: string, value: string, name?: string) {
    if (
      !key ||
      !/[a-z]/i.test(key) ||
      !/[\u3400-\u9fff]/.test(value) ||
      /DNT|UNUSED|\||<|>|\[|\]|\{|\}|&[a-z]+;/i.test(key + value)
    )
      return
    const digits = (s: string) => s.match(/\d+(?:\.\d+)?/g)?.join('|')
    const checked = value
      .replace(/ 1 个狂怒球/g, key.includes('a Frenzy Charge') ? '狂怒球' : ' 1 个狂怒球')
      .replace(/ 1 次旋转挥砍/g, key.includes('a spinning slash') ? '旋转挥砍' : ' 1 次旋转挥砍')
    if (digits(key) !== digits(checked)) return
    results.set(key, results.has(key) && results.get(key) !== value ? '' : value)
    if (name) {
      const group = byName.get(key) ?? new Map<string, string>()
      group.set(name, group.has(name) && group.get(name) !== value ? '' : value)
      byName.set(key, group)
    }
  }
  for (const [id, card] of en) {
    const target = local.get(id)
    if (!target || !allowed.has(JSON.stringify([card.name, target.name]))) continue
    add(card.body, target.body, card.name)
    if (card.tags.includes(',') && card.tags.split(',').length === target.tags.split(',').length)
      add(card.tags, target.tags.replace(/,\s*/g, '、'))
  }
  // plain 已将换行折为空格。只对有冲突的整句按完整宝石名分组，仍不唯一就留空。
  for (const [body, variants] of byName) {
    if (results.get(body) !== '') continue
    for (const [title, text] of variants) {
      if (text) results.set(`${title}\n${body}`, text)
    }
  }
  return [...results].filter(([, v]) => v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
}
