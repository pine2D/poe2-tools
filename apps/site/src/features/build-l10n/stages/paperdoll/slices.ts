// 单文件 level_interval 扫描线分段与同格附加槽保留（零 DOM）：
// - 覆盖装备、主技能、辅助宝石（BuildSupport.level_interval）与天赋的起止事件（a 与 b+1）；
// - 为同格全部附加槽分配跨窗口固定编号，杜绝重叠区段导致常驻装备漂移误报换装/拆下；
// - 收集主辅区间互不相交导致从未生效的辅助宝石，避免原文疑点静默消失；
// - 单一有效区间同样沿用区间优先级排序结果，不退回 JSON 原始顺序。
import type { PreviewName, PreviewSkill, PreviewSlot } from '@poe2-tools/build-core'
import { levelRange } from '../../preview/plate'
import type { TranslatedFile } from '../../translate/runTranslation'
import { parseLevelInterval, parseWeaponSet, type Stage, slotKey } from '../stages'

export { parseLevelInterval, parseWeaponSet }

export interface InactiveSupportRef {
  skill: PreviewSkill
  skillIndex: number
  supportIndex: number
  support: PreviewName
  level: string | null
}

export interface RawSlice {
  key: string
  file: TranslatedFile
  label: string
  fromInterval: boolean
  levelWindow: readonly [number, number] | null
  singleIntervalBadge: string | null
  slotMap: Map<string, { slot: PreviewSlot; dupIndex: number }>
  skills: readonly { skill: PreviewSkill; index: number; supportIndices: readonly number[] }[]
  inactiveSupports: readonly InactiveSupportRef[]
  passives: readonly { passive: PreviewName; index: number; weaponSet: 0 | 1 | 2 }[]
}

function supportsListAt(skills: unknown, skillIndex: number): unknown {
  if (!Array.isArray(skills)) return undefined
  const entry: unknown = skills[skillIndex]
  if (entry === null || typeof entry !== 'object') return undefined
  return (entry as { support_skills?: unknown }).support_skills
}

function activeAt(interval: readonly [number, number] | null, level: number): boolean {
  return interval === null || (interval[0] <= level && level <= interval[1])
}

function sortSlotCandidates(
  list: readonly { slot: PreviewSlot; interval: readonly [number, number] | null }[],
): { slot: PreviewSlot; interval: readonly [number, number] | null }[] {
  return [...list].sort((a, b) => {
    const aMin = a.interval === null ? -1 : a.interval[0]
    const bMin = b.interval === null ? -1 : b.interval[0]
    if (bMin !== aMin) return bMin - aMin
    const aMax = a.interval === null ? Number.MAX_SAFE_INTEGER : a.interval[1]
    const bMax = b.interval === null ? Number.MAX_SAFE_INTEGER : b.interval[1]
    if (aMax !== bMax) return aMax - bMax
    return a.slot.rawIndex - b.slot.rawIndex
  })
}

function assignNonIntervalSlots(
  slots: readonly PreviewSlot[],
  rawSlots?: unknown,
): Map<string, { slot: PreviewSlot; dupIndex: number }> {
  const byBase = new Map<
    string,
    { slot: PreviewSlot; interval: readonly [number, number] | null }[]
  >()
  for (const slot of slots) {
    const baseKey = slotKey(slot)
    const list = byBase.get(baseKey) ?? []
    list.push({ slot, interval: parseLevelInterval(rawSlots, slot.rawIndex) })
    byBase.set(baseKey, list)
  }
  const out = new Map<string, { slot: PreviewSlot; dupIndex: number }>()
  for (const [baseKey, list] of byBase) {
    const ordered = sortSlotCandidates(list)
    ordered.forEach(({ slot }, nth) => {
      const assignedKey = nth === 0 ? baseKey : `${baseKey}#dup${nth + 1}`
      out.set(assignedKey, { slot, dupIndex: nth })
    })
  }
  return out
}

function formatWindowLabel(lo: number, hi: number): string {
  return hi > lo ? `${lo}–${hi} 级` : `${lo} 级`
}

export function buildSlices(stages: readonly Stage[]): {
  slices: RawSlice[]
  isSingleFileInterval: boolean
} {
  if (stages.length === 1) {
    const only = stages[0]
    if (only !== undefined) {
      const { file } = only
      const slotIntervals = file.preview.slots.map((slot) =>
        parseLevelInterval(file.input.inventory_slots, slot.rawIndex),
      )
      const skillIntervals = file.preview.skills.map((_, i) =>
        parseLevelInterval(file.input.skills, i),
      )
      const supportIntervals = file.preview.skills.map((skill, i) => {
        const rawSupports = supportsListAt(file.input.skills, i)
        return skill.supports.map((_, j) => parseLevelInterval(rawSupports, j))
      })
      const passiveIntervals = file.preview.passives.map((_, i) =>
        parseLevelInterval(file.input.passives, i),
      )
      const passiveWeaponSets = file.preview.passives.map((_, i) =>
        parseWeaponSet(file.input.passives, i),
      )

      const allIntervals: (readonly [number, number])[] = []
      for (const iv of slotIntervals) if (iv !== null) allIntervals.push(iv)
      for (const iv of skillIntervals) if (iv !== null) allIntervals.push(iv)
      for (const list of supportIntervals) {
        for (const iv of list) if (iv !== null) allIntervals.push(iv)
      }
      for (const iv of passiveIntervals) if (iv !== null) allIntervals.push(iv)

      if (allIntervals.length > 0) {
        const globalMax = Math.max(...allIntervals.map((iv) => iv[1]))
        const pointSet = new Set<number>()
        for (const [from, to] of allIntervals) {
          pointSet.add(from)
          if (to < globalMax) pointSet.add(to + 1)
        }
        const pts = [...pointSet].sort((a, b) => a - b)
        const windows: [number, number][] = pts.map((lo, idx) => {
          const next = pts[idx + 1]
          return [lo, next === undefined ? globalMax : next - 1]
        })

        // 第一遍：统计哪些 rawIndex 在至少一个等级窗内胜出为主槽
        const everPrimary = new Set<number>()
        const perWindowSortedSlots = windows.map(([lo]) => {
          const byBase = new Map<
            string,
            { slot: PreviewSlot; interval: readonly [number, number] | null }[]
          >()
          file.preview.slots.forEach((slot, i) => {
            const iv = slotIntervals[i] ?? null
            if (!activeAt(iv, lo)) return
            const baseKey = slotKey(slot)
            const list = byBase.get(baseKey) ?? []
            list.push({ slot, interval: iv })
            byBase.set(baseKey, list)
          })
          const sortedByBase = new Map<
            string,
            { slot: PreviewSlot; interval: readonly [number, number] | null }[]
          >()
          for (const [baseKey, list] of byBase) {
            const sorted = sortSlotCandidates(list)
            sortedByBase.set(baseKey, sorted)
            const winner = sorted[0]
            if (winner !== undefined) everPrimary.add(winner.slot.rawIndex)
          }
          return sortedByBase
        })

        // 第二遍：收集跨所有窗口曾以附加槽出现的 rawIndex，并按 rawIndex 固定分配全局唯一 dupIndex，
        // 避免临时附加项退出后常驻附加项从 #dup3 挪到 #dup2 产生虚假「换装」与「拆下」
        const extraRawIndicesByBase = new Map<string, Set<number>>()
        for (const sortedByBase of perWindowSortedSlots) {
          for (const [baseKey, sorted] of sortedByBase) {
            const winner = sorted[0]
            if (winner === undefined) continue
            const winnerMin = winner.interval === null ? -1 : winner.interval[0]
            for (const item of sorted.slice(1)) {
              const itemMin = item.interval === null ? -1 : item.interval[0]
              if (!everPrimary.has(item.slot.rawIndex) || itemMin === winnerMin) {
                const set = extraRawIndicesByBase.get(baseKey) ?? new Set<number>()
                set.add(item.slot.rawIndex)
                extraRawIndicesByBase.set(baseKey, set)
              }
            }
          }
        }
        const fixedExtraOffset = new Map<string, Map<number, number>>()
        for (const [baseKey, set] of extraRawIndicesByBase) {
          // 与 stages.ts gearRows 保持完全一致的区间优先级排序，保证单有效区间三件同格时两视图附加槽编号一致
          const ordered = [...set].sort((aRaw, bRaw) => {
            const aIv = parseLevelInterval(file.input.inventory_slots, aRaw)
            const bIv = parseLevelInterval(file.input.inventory_slots, bRaw)
            const aMin = aIv === null ? -1 : aIv[0]
            const bMin = bIv === null ? -1 : bIv[0]
            if (bMin !== aMin) return bMin - aMin
            const aMax = aIv === null ? Number.MAX_SAFE_INTEGER : aIv[1]
            const bMax = bIv === null ? Number.MAX_SAFE_INTEGER : bIv[1]
            if (aMax !== bMax) return aMax - bMax
            return aRaw - bRaw
          })
          const map = new Map<number, number>()
          ordered.forEach((rawIndex, idx) => {
            map.set(rawIndex, idx + 1)
          })
          fixedExtraOffset.set(baseKey, map)
        }

        interface ElementarySlice {
          lo: number
          hi: number
          slotMap: Map<string, { slot: PreviewSlot; dupIndex: number }>
          skills: { skill: PreviewSkill; index: number; supportIndices: number[] }[]
          inactiveSupports: InactiveSupportRef[]
          passives: { passive: PreviewName; index: number; weaponSet: 0 | 1 | 2 }[]
          fingerprint: string
        }

        const everActiveSupports = new Set<string>()
        const elementary: ElementarySlice[] = windows.map(([lo, hi], wIdx) => {
          const sortedByBase = perWindowSortedSlots[wIdx] ?? new Map()
          const slotMap = new Map<string, { slot: PreviewSlot; dupIndex: number }>()
          for (const [baseKey, sorted] of sortedByBase) {
            const winner = sorted[0]
            if (winner === undefined) continue
            slotMap.set(baseKey, { slot: winner.slot, dupIndex: 0 })
            const winnerMin = winner.interval === null ? -1 : winner.interval[0]
            const offsetMap = fixedExtraOffset.get(baseKey)
            for (const item of sorted.slice(1)) {
              const itemMin = item.interval === null ? -1 : item.interval[0]
              if (!everPrimary.has(item.slot.rawIndex) || itemMin === winnerMin) {
                const offset = offsetMap?.get(item.slot.rawIndex) ?? 1
                const assignedKey = `${baseKey}#dup${offset + 1}`
                slotMap.set(assignedKey, { slot: item.slot, dupIndex: offset })
              }
            }
          }

          const skills = file.preview.skills
            .map((skill, index) => {
              const iv = skillIntervals[index] ?? null
              if (!activeAt(iv, lo)) return null
              const sIvs = supportIntervals[index] ?? []
              const supportIndices = skill.supports
                .map((_, j) => (activeAt(sIvs[j] ?? null, lo) ? j : -1))
                .filter((j) => j >= 0)
              for (const j of supportIndices) everActiveSupports.add(`${index}:${j}`)
              return { skill, index, supportIndices }
            })
            .filter(
              (item): item is { skill: PreviewSkill; index: number; supportIndices: number[] } =>
                item !== null,
            )

          const passives = file.preview.passives
            .map((passive, index) => {
              const iv = passiveIntervals[index] ?? null
              if (!activeAt(iv, lo)) return null
              return { passive, index, weaponSet: passiveWeaponSets[index] ?? 0 }
            })
            .filter(
              (item): item is { passive: PreviewName; index: number; weaponSet: 0 | 1 | 2 } =>
                item !== null,
            )

          const slotSig = [...slotMap.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `${k}=${v.slot.rawIndex}`)
            .join(';')
          const skillSig = skills.map((s) => `${s.index}:${s.supportIndices.join(',')}`).join(';')
          const passSig = passives.map((p) => `${p.index}`).join(',')
          return {
            lo,
            hi,
            slotMap,
            skills,
            inactiveSupports: [],
            passives,
            fingerprint: `${slotSig}|${skillSig}|${passSig}`,
          }
        })

        // 合并相邻且激活内容完全一致的区间
        const merged: ElementarySlice[] = []
        for (const item of elementary) {
          const last = merged.at(-1)
          if (last !== undefined && last.fingerprint === item.fingerprint) {
            last.hi = item.hi
          } else {
            merged.push({ ...item, inactiveSupports: [] })
          }
        }

        // B2/B3：主技能与辅助宝石区间互不相交导致从未生效的辅助，挂载到主技能最后一次生效的段，
        // 既不误报成生效连法，又保证原文备注与待核对 100% 有可达入口
        file.preview.skills.forEach((skill, skillIndex) => {
          const rawSupports = supportsListAt(file.input.skills, skillIndex)
          skill.supports.forEach((support, supportIndex) => {
            if (everActiveSupports.has(`${skillIndex}:${supportIndex}`)) return
            let targetSlice: ElementarySlice | undefined
            for (let i = merged.length - 1; i >= 0; i -= 1) {
              if (merged[i]?.skills.some((s) => s.index === skillIndex)) {
                targetSlice = merged[i]
                break
              }
            }
            targetSlice ??= merged[merged.length - 1]
            targetSlice?.inactiveSupports.push({
              skill,
              skillIndex,
              supportIndex,
              support,
              level: levelRange(rawSupports, supportIndex),
            })
          })
        })

        if (merged.length >= 2) {
          const slices: RawSlice[] = merged.map((item) => ({
            key: `${file.id}@lvl:${item.lo}-${item.hi}`,
            file,
            label: formatWindowLabel(item.lo, item.hi),
            fromInterval: true,
            levelWindow: [item.lo, item.hi],
            singleIntervalBadge: null,
            slotMap: item.slotMap,
            skills: item.skills,
            inactiveSupports: item.inactiveSupports,
            passives: item.passives,
          }))
          return { slices, isSingleFileInterval: true }
        }

        // 仅有单一有效区间（如 [10,20]）：保持单列，同时沿用已按区间优先级排序好的 sole 映射（不退回 JSON 顺序）
        const sole = merged[0]
        if (sole !== undefined) {
          return {
            slices: [
              {
                key: file.id,
                file,
                label: only.label,
                fromInterval: false,
                levelWindow: [sole.lo, sole.hi],
                singleIntervalBadge: `等级 ${sole.hi > sole.lo ? `${sole.lo}–${sole.hi}` : `${sole.lo}`}`,
                slotMap: sole.slotMap,
                skills: sole.skills,
                inactiveSupports: sole.inactiveSupports,
                passives: sole.passives,
              },
            ],
            isSingleFileInterval: false,
          }
        }
      }
    }
  }

  const slices: RawSlice[] = stages.map((stage) => ({
    key: stage.file.id,
    file: stage.file,
    label: stage.label,
    fromInterval: false,
    levelWindow: null,
    singleIntervalBadge: null,
    slotMap: assignNonIntervalSlots(stage.file.preview.slots, stage.file.input.inventory_slots),
    skills: stage.file.preview.skills.map((skill, index) => ({
      skill,
      index,
      supportIndices: skill.supports.map((_, j) => j),
    })),
    inactiveSupports: [],
    passives: stage.file.preview.passives.map((passive, index) => ({
      passive,
      index,
      weaponSet: parseWeaponSet(stage.file.input.passives, index),
    })),
  }))
  return { slices, isSingleFileInterval: false }
}
