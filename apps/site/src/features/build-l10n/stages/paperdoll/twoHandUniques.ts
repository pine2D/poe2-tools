// 占用主副手且不可配箭袋的官方 PoE2 双手传奇武器英文名表（网站配装盘专用，不进扩展）。
// 来源：已登记在 docs/data-sources.md 的 GGG 官方主数据源 `/api/trade2/data/items`（primary，2026-09-11 快照）
// 与 `data/craft/catalog.json` 交叉核验：仅收录基底属于长杖、细杖、弩、护符与双手剑/斧/锤的传奇（排除弓与单手武器）。
export const TWO_HAND_NO_OFFHAND_UNIQUES: ReadonlySet<string> = new Set([
  'Amor Mandragora',
  "Atziri's Rule",
  'Brain Rattler',
  'Chober Chaber',
  'Collapsing Horizon',
  'Double Vision',
  'Duality',
  'Dusk Vigil',
  'Earthbound',
  'Fury of the King',
  'Hoghunt',
  "Hrimnor's Hymn",
  "Hysseg's Claw",
  'Marohi Erqi',
  'Matsya',
  'Mist Whisper',
  "Nazir's Judgement",
  'Pillar of the Caged God',
  'Quecholli',
  'Rampart Raptor',
  'Redemption',
  'Shyaba',
  'Sire of Shards',
  'Spiteful Floret',
  'Surge of the Tide',
  "Taryn's Shiver",
  'The Blood Thorn',
  'The Burden of Shadows',
  'The Empty Roar',
  'The Flesh Poppet',
  'The Hammer of Faith',
  'The Last Lament',
  "The Raven's Flock",
  'The Searing Touch',
  'The Sentry',
  'The Unborn Lich',
  'The Whispering Ice',
  'Tidebreaker',
  'Trephina',
  'Twisted Empyrean',
])

/** 判定仅填 `unique_name` 的主手传奇是否属于占用副手的双手武器。 */
export function isTwoHandNoOffhandUnique(uniqueName: string | null): boolean {
  if (uniqueName === null) return false
  return TWO_HAND_NO_OFFHAND_UNIQUES.has(uniqueName.trim())
}
