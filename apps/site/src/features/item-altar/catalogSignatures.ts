// 首页轻量校验索引查询器：使用构建期由 data/craft/catalog.json 投影出的静态签名表，
// 零运行时全量目录加载，精确放行游戏内真实复合词缀与多行固有，严格阻断漏组头拼接与越界 Serle 基底。
import rawSignatures from './catalogSignatures.json'

interface AltarSignaturesData {
  explicitMulti: Readonly<Record<string, readonly string[]>>
  implicitMulti: readonly string[]
  serleBases: Readonly<Record<string, readonly string[]>>
  twoHandNoOffhandBases: readonly string[]
}

const signatures = rawSignatures as AltarSignaturesData

const EXPLICIT_MULTI = new Map<string, ReadonlySet<string>>(
  Object.entries(signatures.explicitMulti).map(([sig, names]) => [sig, new Set(names)]),
)
const IMPLICIT_MULTI = new Set<string>(signatures.implicitMulti)
const TWO_HAND_NO_OFFHAND = new Set<string>(signatures.twoHandNoOffhandBases)
const SERLE_BASE_TO_CLASS = new Map<string, string>()
for (const [cls, bases] of Object.entries(signatures.serleBases)) {
  for (const base of bases) SERLE_BASE_TO_CLASS.set(base, cls)
}

/** 归一化英文词缀行以匹配目录模板（与 scripts/build-altar-signatures.ts 保持同构）。 */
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

/**
 * 校验多行显式前缀/后缀是否为目录登记的真实混合词缀：
 * - 任一行未成功转为英文时 fail-closed；
 * - 英文输入且具备词缀名时同时核对词缀名归属，防止单行词缀名吞入无头邻行。
 */
export function isVerifiedHybridExplicit(
  kind: 'prefix' | 'suffix',
  englishLines: readonly (string | null)[],
  headerName: string | null,
  isEnglishLocale: boolean,
): boolean {
  if (englishLines.length < 2) return true
  if (englishLines.some((line) => line === null || line.trim() === '')) return false
  const normalized = (englishLines as readonly string[]).map(normalizeSignatureLine).sort()
  const sig = `${kind}|${normalized.join('\n')}`
  const allowedNames = EXPLICIT_MULTI.get(sig)
  if (!allowedNames) return false
  if (isEnglishLocale && headerName !== null && allowedNames.size > 0) {
    return allowedNames.has(headerName)
  }
  return true
}

/** 校验多行固有属性组是否为该基底在目录中真实登记的多行固有属性（防止无头显式行被吸入固有组）。 */
export function isVerifiedMultiLineImplicit(
  baseEn: string | null,
  englishLines: readonly (string | null)[],
): boolean {
  if (englishLines.length < 2) return true
  if (baseEn === null || englishLines.some((line) => line === null || line.trim() === '')) {
    return false
  }
  const normalized = (englishLines as readonly string[]).map(normalizeSignatureLine).sort()
  return IMPLICIT_MULTI.has(`${baseEn}|${normalized.join('\n')}`)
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

/** 按 item-core serleCapacity 核验该基底与当前物品类别是否同时满足 Serle 符文增容条件。 */
export function isVerifiedSerleBase(baseEn: string | null, classEn: string): boolean {
  if (baseEn === null) return false
  const expectedClass = SERLE_BASE_TO_CLASS.get(baseEn)
  if (expectedClass === undefined) return false
  const normalizedClass = SINGULAR_TO_PLURAL_CLASS[classEn] ?? classEn
  return normalizedClass === expectedClass
}

/** 判定英文基底名是否属于占用主副手（且不可配箭袋）的双手武器基底。 */
export function isTwoHandNoOffhandBase(baseEn: string | null): boolean {
  if (baseEn === null) return false
  const trimmed = baseEn.trim()
  if (TWO_HAND_NO_OFFHAND.has(trimmed)) return true
  const stripped = trimmed
    .replace(/^(?:Superior|Exceptional)\s+/, '')
    .replace(/^(?:Runeforged|Runemastered)\s+/, '')
  return stripped !== trimmed && TWO_HAND_NO_OFFHAND.has(stripped)
}
