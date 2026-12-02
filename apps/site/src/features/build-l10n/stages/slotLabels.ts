// 阶段面板（角色配装盘与全阶段总览表）的槽位显示名单一真源：
// 10 个核心槽（slotX === 0）按当前服（国服简体 / 台服繁体）统一给出玩家短名，
// 其余槽位（副武器组、药剂、魔符、未知 ID）及 slotX > 0 保留词典译名与 #N 编号。
import type { Locale, PreviewSlot } from '@poe2-tools/build-core'

const CORE_SLOT_LABELS: Record<Locale, Readonly<Record<string, string>>> = {
  'zh-CN': {
    Weapon1: '主手',
    Offhand1: '副手',
    Helm1: '头盔',
    BodyArmour1: '胸甲',
    Gloves1: '手套',
    Boots1: '鞋子',
    Amulet1: '项链',
    Belt1: '腰带',
    Ring1: '左戒',
    Ring2: '右戒',
  },
  'zh-TW': {
    Weapon1: '主手',
    Offhand1: '副手',
    Helm1: '頭盔',
    BodyArmour1: '胸甲',
    Gloves1: '手套',
    Boots1: '鞋子',
    Amulet1: '項鍊',
    Belt1: '腰帶',
    Ring1: '左戒',
    Ring2: '右戒',
  },
}

export function coreSlotLabel(inventoryId: string, locale: Locale = 'zh-CN'): string | undefined {
  return CORE_SLOT_LABELS[locale][inventoryId]
}

export function stageSlotLabel(slot: PreviewSlot, locale: Locale = 'zh-CN'): string {
  if (slot.slotX === 0) {
    const core = coreSlotLabel(slot.inventoryId, locale)
    if (core !== undefined) return core
  }
  const name = slot.label ?? slot.inventoryId
  return slot.slotX > 0 ? `${name} #${slot.slotX + 1}` : name
}
