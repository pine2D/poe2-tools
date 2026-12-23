type Names = Map<string, Set<string>>
function add(map: Names, key: string, value: string) {
  const values = map.get(key) ?? new Set<string>()
  values.add(value)
  map.set(key, values)
}
export function parseNames(
  html: string,
  group: 'quest' | 'passive' | 'keyword' | 'npc' = 'quest',
  lang?: string,
) {
  const names: Names = new Map()
  const classes =
    group === 'keyword'
      ? ['strong fontinSmallCaps']
      : group === 'passive'
        ? ['PassiveSkills']
        : group === 'npc'
          ? ['NPCs']
          : ['WorldAreas', 'MonsterVarieties', 'Quest', 'questitem QuestItem', 'PassiveSkills']
  // 章节表之后的社区攻略有另一套译名，不能用它覆盖或否决游戏列表。
  const wiki =
    group === 'quest' || group === 'npc'
      ? html.search(/<h[1-6]\b[^>]*\bdata-tabname="Community Wiki"/i)
      : -1
  const listing = wiki < 0 ? html : html.slice(0, wiki)
  for (const [, attrs, body] of listing.matchAll(/<a\s+([^>]+)>([^<>]+)<\/a>/g)) {
    const kind = attrs?.match(/(?:^|\s)class="([^"]+)"/)?.[1]
    const href = attrs?.match(/(?:^|\s)href="([^"]+)"/)?.[1]
    // 人物页使用带语种的站内路径。只移除本页语种，仍拒绝跨服、站外和多段路径。
    const slug =
      group === 'npc' && lang && href?.startsWith(`/${lang}/`) ? href.slice(lang.length + 2) : href
    if (!kind || !classes.includes(kind) || !slug || /[/?#]/.test(slug) || !body) continue
    add(names, `${kind}:${slug}`, unescapeHtml(body).trim())
  }
  return names
}
export function alignNames(en: Names, local: Names) {
  const matches: Names = new Map()
  for (const [key, names] of en) {
    const translations = local.get(key)
    if (!translations || names.size !== 1) continue
    for (const name of names) for (const text of translations) add(matches, name, text)
  }
  const pairs: [string, string][] = []
  for (const [name, values] of matches) {
    const [text] = values
    if (
      values.size === 1 &&
      text &&
      /[一-龥]/.test(text) &&
      /[a-z]/i.test(name) &&
      name !== text &&
      !/[{}<>[\]]/.test(name + text)
    )
      pairs.push([name, text])
  }
  return pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
}

const NAMED_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#039;': "'",
  '&apos;': "'",
}

function unescapeHtml(text: string): string {
  return text
    .replace(/&(?:amp|lt|gt|quot|#39|#039|apos);/g, (entity) => NAMED_ENTITIES[entity] ?? entity)
    .replace(/&#(\d+);/g, (entity, code: string) => {
      const point = Number(code)
      return point <= 0x10ffff ? String.fromCodePoint(point) : entity
    })
    .replace(/&#x([0-9a-f]+);/gi, (entity, code: string) => {
      const point = Number.parseInt(code, 16)
      return point <= 0x10ffff ? String.fromCodePoint(point) : entity
    })
}
