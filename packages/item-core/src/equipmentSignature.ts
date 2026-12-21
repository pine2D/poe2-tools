/** 生成索引和校验玩家粘贴的装备文字须使用相同的数值、标签与类别规范。 */
export function normalizeSignatureLine(line: string): string {
  const clean = line
    .replace(/^\{unscalable\}/i, '')
    .replace(/\s*—\s*Unscalable Value$/i, '')
    .replace(/(?:\s*\((?:crafted|desecrated|fractured|rune|implicit|enchant|scourge)\))+$/gi, '')
    .trim()
  // 容量增减是固有属性本身。正负号与固定数量都参与匹配。
  if (/^[+-]\d+ (?:Prefix|Suffix) Modifiers? allowed$/i.test(clean)) return clean.toLowerCase()
  return clean
    .replace(
      /[+-]?\d+(?:\.\d+)?(?:\s*\([^)]*\))?|\(\s*[+-]?\d+(?:\.\d+)?\s*[-–—]\s*[+-]?\d+(?:\.\d+)?\s*\)/g,
      '#',
    )
    .replace(/[+-]#/g, '#')
    .replace(/\bcharm slots?\b/gi, 'charm slot')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

const SINGULAR_TO_PLURAL_CLASS: Readonly<Record<string, string>> = {
  'Body Armour': 'Body Armours',
  Bow: 'Bows',
  Buckler: 'Bucklers',
  Claw: 'Claws',
  Crossbow: 'Crossbows',
  Dagger: 'Daggers',
  Flail: 'Flails',
  Focus: 'Foci',
  Helmet: 'Helmets',
  'One Hand Axe': 'One Hand Axes',
  'One Hand Mace': 'One Hand Maces',
  'One Hand Sword': 'One Hand Swords',
  Quarterstaff: 'Quarterstaves',
  Shield: 'Shields',
  Spear: 'Spears',
  Staff: 'Staves',
  Talisman: 'Talismans',
  'Two Hand Axe': 'Two Hand Axes',
  'Two Hand Mace': 'Two Hand Maces',
  'Two Hand Sword': 'Two Hand Swords',
  Wand: 'Wands',
}

export function pluralItemClass(name: string): string {
  return SINGULAR_TO_PLURAL_CLASS[name] ?? name
}
