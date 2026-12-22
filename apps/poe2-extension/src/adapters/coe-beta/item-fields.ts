import {
  canonicalItemClass,
  type ItemDocument,
  type ItemInspection,
} from '@poe2-tools/item-core/text'

// 字段名称只能来自装备输入语法，不能从站点界面文案猜测对应关系。
const classes = new Set([
  'Amulets',
  'Belts',
  'Rings',
  'Bucklers',
  'Foci',
  'Quivers',
  'Shields',
  'Claws',
  'Daggers',
  'Flails',
  'One Hand Axes',
  'One Hand Maces',
  'One Hand Swords',
  'Sceptres',
  'Spears',
  'Wands',
  'Bows',
  'Crossbows',
  'Quarterstaves',
  'Staves',
  'Talismans',
  'Two Hand Axes',
  'Two Hand Maces',
  'Two Hand Swords',
  'Helmets',
  'Body Armours',
  'Gloves',
  'Boots',
  'Jewels',
  'Charms',
])
const properties = new Set(['Armour', 'Evasion Rating', 'Block chance'])
const number = String.raw`[+-]?\d+(?:\.\d+)?(?:\([+-]?\d+(?:\.\d+)?-[+-]?\d+(?:\.\d+)?\))?`
const property = new RegExp(String.raw`^([^:：]+)\s*[:：]\s*(${number}%?(?:\s+\(augmented\))?)$`)
const catalyst =
  /^Quality \((?:Life|Mana|Defence|Physical|Fire|Cold|Lightning|Chaos|Attack|Caster|Speed|Attribute|Minion) Modifiers\):\s*\+?\d+%(?:\s+\(augmented\))?$/

export function completeItemFields(item: ItemDocument, inspection: ItemInspection) {
  const fields: Record<number, string> = {}
  for (const block of item.blocks) {
    if (!['properties', 'unknown'].includes(block.kind)) continue
    for (const line of block.lines) {
      const raw = line.raw.trim()
      const match = raw.match(property)
      const label = match?.[1]?.trim()
      if (label && properties.has(label)) fields[line.line] = `${label}: ${match?.[2]}`
      else if (catalyst.test(raw)) fields[line.line] = raw
    }
  }
  const header = inspection.exportText.split('\n').slice(0, 2 + item.nameLines.length)
  // 输入可能混用两服：类别独立比较候选，不能由整件标题消除同形歧义。
  const classCandidates = new Set(
    (['zh-CN', 'zh-TW'] as const)
      .map((locale) => canonicalItemClass(item.itemClass, locale))
      .filter((value) => classes.has(value)),
  )
  const ambiguousClass = classCandidates.size > 1
  if (classCandidates.size === 1) header[0] = `Item Class: ${[...classCandidates][0]}`
  else if (ambiguousClass) header[0] = `Item Class: ${item.itemClass}`
  const output = [...header]
  for (const block of item.blocks) {
    if (['note', 'description'].includes(block.kind)) continue
    if (block.lines.length)
      output.push(
        '--------',
        ...block.lines.map(
          (line) => fields[line.line] ?? inspection.englishByLine[line.line] ?? line.raw,
        ),
      )
  }
  return { english: output.join('\n'), fields, ambiguousClass }
}
