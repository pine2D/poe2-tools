import type { CraftCatalog } from './catalog'
import type { ItemDictionary } from './export'

/** 目录仅补充英文显示名身份；原词典优先，碰撞交给原解析器保留歧义。 */
export function createCraftItemDictionary(
  catalog: Pick<CraftCatalog, 'bases'>,
  dictionary: ItemDictionary = {},
): ItemDictionary {
  // 冻结的制作目录按原始效果行核对导出回读。仅还原同一词缀在 1.0 的介词和大小写变化。
  const stats = dictionary.stats
  const entries = stats?.entries.map((entry) => {
    if (
      entry.id === 'rune.stat_4065951768' &&
      entry.en === '#% increased Skill Effect Duration for Plant Skills'
    )
      return { ...entry, en: '#% increased Skill Effect Duration with Plant Skills' }
    if (
      entry.id === 'explicit.stat_3128773415' &&
      entry.en === 'Your speed is unaffected by Slows while Sprinting'
    )
      return { ...entry, en: 'Your speed is Unaffected by Slows while Sprinting' }
    return entry
  })
  return {
    ...dictionary,
    ...(entries?.some((entry, index) => entry !== stats?.entries[index]) && {
      stats: { ...stats, entries },
    }),
    items: {
      ...dictionary.items,
      bases: {
        ...Object.fromEntries(catalog.bases.map(({ name }) => [name, name])),
        ...dictionary.items?.bases,
      },
      uniques: dictionary.items?.uniques ?? {},
    },
  }
}
