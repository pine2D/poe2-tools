import {
  type CatalogBase,
  type CatalogMod,
  matchesSerleDeclaration,
  normalizeSignatureLine,
  pluralItemClass,
  SERLE_NAME,
} from '@poe2-tools/item-core'
import { normalizeAugments } from './adapters/craftAugments'
import { normalizeBase, normalizeMod, normalizeModifierData } from './adapters/craftCatalog'
import { normalizeDesecratedMods } from './adapters/craftDesecrated'
import { normalizeFlaskMods } from './adapters/craftFlasks'
import { parseTrade2Items } from './adapters/items'
import { type LuaTable, parsePobBaseEntries, parsePobModFile } from './adapters/restrictedLua'

export const EQUIPMENT_VERSION = '1.0'
export const EQUIPMENT_COMMIT = 'fe64d19f40608af7595d4a737441c7651aa33e2f'
export const EQUIPMENT_SOURCE_SHA256 =
  '44ffdb2004e57143b9d6f8af47f2bc583ca032353a297fafe6455059a6f0c166'
export const EQUIPMENT_FILES = [
  'ModItem',
  'ModFlask',
  'ModJewel',
  'ModVeiled',
  'ModRunes',
  ...'amulet axe belt body boots bow claw crossbow dagger fishing flail flask focus gloves helmet incursionlimb jewel mace quiver ring sceptre shield spear staff sword talisman traptool wand'
    .split(' ')
    .map((name) => `Bases/${name}`),
]

function signature(lines: string[]): string {
  return lines.map(normalizeSignatureLine).sort().join('\n')
}

// 只判定是否能识别装备文本里已出现的 Serle。制作资格由各自版本的工坊处理。
function serleCategory(base: CatalogBase) {
  const has = (tag: string) => base.tags.includes(tag)
  if (!base.socketLimit) return null
  if (has('armour')) return 'armour'
  if (base.type === 'Wand' && has('wand') && has('onehand')) return 'caster'
  if (base.type === 'Staff' && has('staff') && has('twohand')) return 'caster'
  if (base.type === 'Talisman' && (base.hidden || base.runeforged)) return null
  return has('weapon') && has('onehand') !== has('twohand') ? 'weapon' : null
}

export function buildEquipment(
  sources: ReadonlyMap<string, string>,
  manualIds: readonly string[],
  tradeItems: unknown,
) {
  function source(path: string) {
    const text = sources.get(path)
    if (!text) throw new Error(`缺少装备来源 ${path}`)
    return text
  }
  const read = (file: string) => parsePobModFile(source(file))
  const itemMods = Object.entries(read('ModItem')).map(([id, raw]) =>
    normalizeMod(id, raw as LuaTable),
  )
  const identities = new Map(itemMods.map((m) => [m.id, m]))
  const affixes = [...manualIds].sort().map((id) => {
    const mod = identities.get(id)
    if (!mod) throw new Error(`1.0 词缀来源缺少 ${id}`)
    return { id, kind: mod.kind, name: mod.name }
  })

  const explicit = new Map<string, Set<string>>()
  function record({ kind, lines, name }: Pick<CatalogMod, 'kind' | 'name' | 'lines'>) {
    if ((kind !== 'prefix' && kind !== 'suffix') || lines.length < 2) return
    const sig = `${kind}|${signature(lines)}`
    const names = explicit.get(sig) ?? new Set<string>()
    if (name) names.add(name)
    explicit.set(sig, names)
  }
  for (const mod of itemMods) record(mod)
  for (const mod of normalizeFlaskMods(read('ModFlask')).modifiers) record(mod)
  for (const mod of normalizeDesecratedMods(read('ModVeiled')).modifiers) record(mod)
  // 珠宝以 jewel 兜底。带 nodeType 的半径词缀要增加限定语，不能直接采用其原始行。
  for (const [id, raw] of Object.entries(read('ModJewel'))) {
    const mod = raw as LuaTable
    if (mod['2'] === undefined) continue
    if (mod.nodeType !== undefined || (mod.type !== 'Prefix' && mod.type !== 'Suffix'))
      throw new Error(`需要复核多行珠宝词缀 ${id}`)
    record({
      ...normalizeModifierData(id, mod, false),
      kind: mod.type === 'Prefix' ? 'prefix' : 'suffix',
    })
  }

  const declaration = read('ModRunes')[SERLE_NAME]
  if (!declaration) throw new Error('缺少 Serle 符文声明')
  const runes = normalizeAugments({ [SERLE_NAME]: declaration })
  if (runes.length !== 3 || !runes.every((rune) => matchesSerleDeclaration(rune, 18)))
    throw new Error('Serle 符文声明变化，请核对类别和容量')
  const categories = new Set(runes.map((r) => r.category))
  const serleByClass = new Map<string, Set<string>>()
  const implicit = new Set<string>()
  const twoHand = new Set<string>()
  for (const [path, text] of sources) {
    if (!path.startsWith('Bases/')) continue
    for (const {
      value: { name, ...data },
    } of parsePobBaseEntries(text, { omitWeaponStats: true })) {
      // 1.0 以元数据路径为键；同名的不同基底各自保留整组签名。
      if (typeof name !== 'string' || !name.trim()) throw new Error(`${path} 缺少基底名称`)
      const base = normalizeBase(name, data)
      const tags = base.tags
      if (
        (tags.includes('two_hand_weapon') || tags.includes('twohand')) &&
        !['Bow', 'Trap', 'TrapTool', 'Fishing Rod'].includes(base.type)
      )
        twoHand.add(name)

      const lines =
        base.implicit
          ?.split('\n')
          .map((line) => line.trim())
          // 可选技能单独展示，不能把所有变体当作同一组固有属性。
          .filter((line) => line && !/^(?:\{variant:[^}]+\})?Grants Skill:/i.test(line)) ?? []
      if (lines.length >= 2) implicit.add(`${name}|${signature(lines)}`)

      const category = serleCategory(base)
      if (!category || !categories.has(category)) continue
      const cls = pluralItemClass(
        tags.includes('warstaff')
          ? 'Quarterstaff'
          : tags.includes('buckler')
            ? 'Buckler'
            : base.type,
      )
      const names = serleByClass.get(cls) ?? new Set<string>()
      names.add(name)
      serleByClass.set(cls, names)
    }
  }
  // 只有一条 unique_name 时，同名的所有基底都必须能确定占用副手。
  const uniqueHands = new Map<string, boolean>()
  parseTrade2Items(tradeItems, (name, base) => {
    uniqueHands.set(name, uniqueHands.get(name) !== false && twoHand.has(base))
  })
  function sorted(groups: Map<string, Set<string>>) {
    return Object.fromEntries(
      [...groups.keys()].sort().map((key) => [key, [...(groups.get(key) ?? [])].sort()]),
    )
  }
  return {
    explicitMulti: sorted(explicit),
    implicitMulti: [...implicit].sort(),
    serleBases: sorted(serleByClass),
    twoHandNoOffhandBases: [...twoHand].sort(),
    twoHandNoOffhandUniques: [...uniqueHands.keys()].filter((name) => uniqueHands.get(name)).sort(),
    affixes,
  }
}
