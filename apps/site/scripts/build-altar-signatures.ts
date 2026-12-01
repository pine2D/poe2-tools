// 从 data/craft/catalog.json 投影网站轻量校验索引（仅网站构建期生成、不进扩展）：
// 1) explicitMulti: 合法多行混合前缀/后缀的归一化英文模板集合及对应英文词缀名；
// 2) implicitMulti: 合法多行基底固有属性（排除 Grants Skill 独立块）的基底与模板集合；
// 3) serleBases: 经 @poe2-tools/item-core 的 serleCapacity 实际核验通过的 Serle 符文基底（按规范物品类别分组）；
// 4) twoHandNoOffhandBases: 占用主副手且不可配箭袋的双手武器基底（长杖、细杖、弩、护符、双手剑/斧/锤等，供构筑配装盘副手虚影判定）。
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  type CatalogBase,
  type CraftCatalog,
  isSerleRune,
  parseCraftCatalog,
  serleCapacity,
} from '@poe2-tools/item-core'

export interface AltarCatalogSignatures {
  explicitMulti: Record<string, string[]>
  implicitMulti: string[]
  serleBases: Record<string, string[]>
  twoHandNoOffhandBases: string[]
}

export function normalizeSignatureLine(line: string): string {
  return line
    .replace(/\s*—\s*Unscalable Value$/i, '')
    .replace(/(?:\s*\((?:crafted|desecrated|fractured|rune|implicit|enchant|scourge)\))+$/gi, '')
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

function canonicalClassForBase(base: CatalogBase): string {
  if (base.type === 'Staff' && base.tags.includes('warstaff')) return 'Quarterstaves'
  if (base.type === 'Shield' && base.tags.includes('buckler')) return 'Bucklers'
  const map: Record<string, string> = {
    'Body Armour': 'Body Armours',
    Boots: 'Boots',
    Bow: 'Bows',
    Claw: 'Claws',
    Crossbow: 'Crossbows',
    Dagger: 'Daggers',
    Flail: 'Flails',
    Focus: 'Foci',
    Gloves: 'Gloves',
    Helmet: 'Helmets',
    'One Hand Axe': 'One Hand Axes',
    'One Hand Mace': 'One Hand Maces',
    'One Hand Sword': 'One Hand Swords',
    Shield: 'Shields',
    Spear: 'Spears',
    Staff: 'Staves',
    Talisman: 'Talismans',
    'Two Hand Axe': 'Two Hand Axes',
    'Two Hand Mace': 'Two Hand Maces',
    'Two Hand Sword': 'Two Hand Swords',
    Wand: 'Wands',
  }
  return map[base.type] ?? base.type
}

export function buildAltarSignatures(catalog: CraftCatalog): AltarCatalogSignatures {
  const explicitMap = new Map<string, Set<string>>()
  for (const mod of catalog.modifiers) {
    if ((mod.kind !== 'prefix' && mod.kind !== 'suffix') || mod.lines.length < 2) continue
    const sig = `${mod.kind}|${mod.lines.map(normalizeSignatureLine).sort().join('\n')}`
    let names = explicitMap.get(sig)
    if (!names) {
      names = new Set<string>()
      explicitMap.set(sig, names)
    }
    if (mod.name) names.add(mod.name)
  }
  const explicitMulti: Record<string, string[]> = {}
  for (const key of [...explicitMap.keys()].sort()) {
    explicitMulti[key] = [...(explicitMap.get(key) ?? [])].sort()
  }

  const implicitSet = new Set<string>()
  for (const base of catalog.bases) {
    if (!base.implicit) continue
    const lines = base.implicit
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !/^Grants Skill:/i.test(line))
    if (lines.length < 2) continue
    implicitSet.add(`${base.id}|${lines.map(normalizeSignatureLine).sort().join('\n')}`)
  }

  const serleAugs = (catalog.augments ?? []).filter((aug) => isSerleRune(aug))
  const serleByClass = new Map<string, string[]>()
  for (const base of catalog.bases) {
    const ok = serleAugs.some((aug) => {
      const checked = serleCapacity(catalog, {
        baseId: base.id,
        rarity: 'rare',
        itemLevel: 82,
        affixes: [],
        sockets: [aug.id],
        sourceText: '',
      })
      return checked.ok && checked.value > 0
    })
    if (!ok) continue
    const cls = canonicalClassForBase(base)
    const list = serleByClass.get(cls) ?? []
    list.push(base.id)
    serleByClass.set(cls, list)
  }
  const serleBases: Record<string, string[]> = {}
  for (const cls of [...serleByClass.keys()].sort()) {
    serleBases[cls] = [...new Set(serleByClass.get(cls) ?? [])].sort()
  }

  const twoHandNoOffhand = new Set<string>()
  for (const base of catalog.bases) {
    const isTwoHand = base.tags.includes('two_hand_weapon') || base.tags.includes('twohand')
    if (!isTwoHand) continue
    // 弓可在副手装配箭袋，陷阱工具不属于双手占副手主武，二者排除
    if (base.type === 'Bow' || base.type === 'TrapTool') continue
    twoHandNoOffhand.add(base.id)
  }

  return {
    explicitMulti,
    implicitMulti: [...implicitSet].sort(),
    serleBases,
    twoHandNoOffhandBases: [...twoHandNoOffhand].sort(),
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const here = dirname(fileURLToPath(import.meta.url))
  const repoRoot = resolve(here, '..', '..', '..')
  const raw = JSON.parse(readFileSync(resolve(repoRoot, 'data/craft/catalog.json'), 'utf8'))
  const catalog = parseCraftCatalog(raw)
  if (!catalog) throw new Error('无法解析 data/craft/catalog.json')
  const signatures = buildAltarSignatures(catalog)
  const outPath = resolve(here, '../src/features/item-altar/catalogSignatures.json')
  writeFileSync(outPath, `${JSON.stringify(signatures, null, 2)}\n`, 'utf8')
  console.log(
    `已生成网站轻量校验索引：${Object.keys(signatures.explicitMulti).length} 组混合词缀 / ${signatures.implicitMulti.length} 组多行固有 / ${Object.values(signatures.serleBases).reduce((n, list) => n + list.length, 0)} 个 Serle 合法基底 / ${signatures.twoHandNoOffhandBases.length} 个双手占副手基底 → ${outPath}`,
  )
}
