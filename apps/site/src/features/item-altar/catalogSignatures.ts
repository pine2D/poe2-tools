// 页面只加载识别所需的 1.0 静态索引，工坊目录独立归档。
import { normalizeSignatureLine, pluralItemClass } from '@poe2-tools/item-core/equipment'
import rawSignatures from '../../../../../data/equipment/signatures.json'

export { normalizeSignatureLine }

interface AltarSignaturesData {
  explicitMulti: Readonly<Record<string, readonly string[]>>
  implicitMulti: readonly string[]
  serleBases: Readonly<Record<string, readonly string[]>>
  twoHandNoOffhandBases: readonly string[]
  twoHandNoOffhandUniques: readonly string[]
}

const signatures = rawSignatures as AltarSignaturesData

const EXPLICIT_MULTI = new Map<string, ReadonlySet<string>>(
  Object.entries(signatures.explicitMulti).map(([sig, names]) => [sig, new Set(names)]),
)
const IMPLICIT_MULTI = new Set<string>(signatures.implicitMulti)
const TWO_HAND_NO_OFFHAND = new Set<string>(signatures.twoHandNoOffhandBases)
const TWO_HAND_UNIQUES = new Set<string>(signatures.twoHandNoOffhandUniques)
const SERLE_BASE_TO_CLASS = new Map<string, string>()
for (const [cls, bases] of Object.entries(signatures.serleBases)) {
  for (const base of bases) SERLE_BASE_TO_CLASS.set(base, cls)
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

/** 按当前符文声明与装备类别核验该基底与当前物品类别是否同时满足 Serle 符文增容条件。 */
export function isVerifiedSerleBase(baseEn: string | null, classEn: string): boolean {
  if (baseEn === null) return false
  const expectedClass = SERLE_BASE_TO_CLASS.get(baseEn)
  if (expectedClass === undefined) return false
  return pluralItemClass(classEn) === expectedClass
}

export function isTwoHandNoOffhandUnique(name: string | null): boolean {
  return name !== null && TWO_HAND_UNIQUES.has(name.trim())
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
