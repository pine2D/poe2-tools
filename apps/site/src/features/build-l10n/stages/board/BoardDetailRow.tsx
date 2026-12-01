// 展开行紧跟被点的行，整行跨列；详情内容吸左，宽度等于表格可见宽度
import type { Locale } from '@poe2-tools/build-core'
import type { ReactNode, Ref } from 'react'
import type { FieldWithRows } from '../../preview/fields'
import { PairTable } from '../../preview/PairTable'
import { levelRange } from '../../preview/plate'
import { SkillCard } from '../../preview/SkillCard'
import { SlotCard } from '../../preview/SlotCard'
import type { Stage } from '../stages'
import { displayName, type FieldMaps, type Focus, slotPath } from './board'

export interface BoardDetailRowProps {
  focus: Focus
  stages: readonly Stage[]
  colSpan?: number
  fieldMaps: FieldMaps
  locale: Locale
  bilingual: boolean
  /** 装备名称牌的备注折叠状态 */
  detailOpen: boolean
  onToggleOpen(): void
  onCollapse(): void
  onOpenInPaperdoll?: (() => void) | undefined
  titleRef: Ref<HTMLHeadingElement>
}

export function BoardDetailRow({
  focus,
  stages,
  colSpan,
  fieldMaps,
  locale,
  bilingual,
  detailOpen,
  onToggleOpen,
  onCollapse,
  onOpenInPaperdoll,
  titleRef,
}: BoardDetailRowProps) {
  let detail: ReactNode = null
  const stage = stages.find((item) => item.file.id === focus.fileId)
  const fields = fieldMaps.get(focus.fileId) ?? new Map<string, FieldWithRows>()
  if (stage !== undefined && focus.kind === 'slot') {
    const slot = stage.file.preview.slots.find((item) => item.rawIndex === focus.rawIndex)
    const entry = fields.get(slotPath(focus.rawIndex))
    if (slot !== undefined && entry !== undefined) {
      detail = (
        <SlotCard
          slot={slot}
          entry={entry}
          level={levelRange(stage.file.input.inventory_slots, slot.rawIndex)}
          locale={locale}
          bilingual={bilingual}
          open={detailOpen}
          onToggle={onToggleOpen}
        />
      )
    }
  }
  if (stage !== undefined && focus.kind === 'skill') {
    const skill = stage.file.preview.skills[focus.index]
    if (skill !== undefined) {
      const inactive = focus.inactiveSupports ?? []
      detail = (
        <>
          <SkillCard
            skill={skill}
            index={focus.index}
            supportIndices={focus.supportIndices}
            fields={fields}
            level={levelRange(stage.file.input.skills, focus.index)}
            locale={locale}
            bilingual={bilingual}
            view="compare"
          />
          {inactive.length > 0 && (
            <div className="paperdoll__inactive-supports">
              <div className="paperdoll__passive-note-head" lang="zh-CN">
                未生效辅助（适用等级与主技能不重叠，仅保留原文核对）
              </div>
              {inactive.map((ref) => {
                const note = fields.get(
                  `skills[${ref.skillIndex}].support_skills[${ref.supportIndex}].additional_text`,
                )
                return (
                  <div
                    key={`inactive-${ref.skillIndex}-${ref.supportIndex}`}
                    className="paperdoll__passive-note"
                  >
                    <div className="paperdoll__inactive-head">
                      <span lang={ref.support.text === null ? 'en' : locale} data-user-text="">
                        {displayName(ref.support)}
                      </span>
                      {ref.level !== null && (
                        <span className="paperdoll__ws-tag pt-num" lang="zh-CN">
                          {' '}
                          适用等级 {ref.level}
                        </span>
                      )}
                    </div>
                    {note !== undefined && note.rows.length > 0 && (
                      <PairTable
                        path={note.entry.path}
                        rows={note.rows}
                        locale={locale}
                        baseName={false}
                        bilingual={bilingual}
                        view="compare"
                      />
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </>
      )
    }
  }
  if (stage !== undefined && focus.kind === 'description') {
    const entry = fields.get('description')
    if (entry !== undefined) {
      detail = (
        <PairTable
          path={entry.entry.path}
          rows={entry.rows}
          locale={locale}
          baseName={false}
          bilingual={bilingual}
          view="compare"
        />
      )
    }
  }
  return (
    <tr className="stageboard__expand">
      <td colSpan={colSpan ?? stages.length + 1}>
        <section
          id="stage-detail"
          className="stageboard__detail"
          aria-labelledby="stage-detail-title"
          lang={locale}
        >
          <div className="stageboard__detail-head">
            <h3 id="stage-detail-title" ref={titleRef} tabIndex={-1}>
              {focus.title}
            </h3>
            <div className="stageboard__detail-actions">
              {onOpenInPaperdoll !== undefined && (
                <button
                  type="button"
                  className="pt-btn pt-btn--quiet pt-btn--xs"
                  onClick={onOpenInPaperdoll}
                >
                  在配装盘查看
                </button>
              )}
              <button
                type="button"
                className="pt-btn pt-btn--quiet pt-btn--xs"
                aria-label="收起详情"
                onClick={onCollapse}
              >
                收起
              </button>
            </div>
          </div>
          {detail}
        </section>
      </td>
    </tr>
  )
}
