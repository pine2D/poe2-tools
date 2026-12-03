// 对照表装备行：每格是该阶段这一栏位的装备，可点开详情
import type { Locale } from '@poe2-tools/build-core'
import type { MouseEvent } from 'react'
import { cx } from '../../../../shared/components/Motif'
import type { PaperdollStageView } from '../paperdoll/model'
import { type GearRow, type Stage, slotCellName } from '../stages'
import { MarkTag, NoneCell } from './BoardParts'
import {
  cellClass,
  type FieldMaps,
  type Focus,
  modCount,
  modPreviewLines,
  modsNote,
  slotPath,
  suffixOf,
} from './board'

export interface BoardGearRowProps {
  row: GearRow
  stages: readonly Stage[]
  paperdollStages?: readonly PaperdollStageView[] | undefined
  fieldMaps: FieldMaps
  prefixes: ReadonlyMap<string, ReadonlySet<string>>
  locale: Locale
  stripe?: boolean | undefined
  /** 当前展开格子的 id，没有则 null */
  focusId: string | null
  onToggle(event: MouseEvent<HTMLButtonElement>, next: Focus): void
}

export function BoardGearRow({
  row,
  stages,
  paperdollStages,
  fieldMaps,
  prefixes,
  locale,
  stripe,
  focusId,
  onToggle,
}: BoardGearRowProps) {
  return (
    <tr className="stageboard__row" data-stripe={stripe ? 'alt' : undefined}>
      <th scope="row">{row.label}</th>
      {row.cells.map((cell, column) => {
        const stage = stages[column]
        if (cell === null || stage === undefined) {
          const pdState = paperdollStages?.[column]?.slots.get(row.key)
          const removedFromPrev =
            (column > 0 && row.cells[column - 1] !== null) || pdState?.removedFromPrev === true
          const twoHand = pdState?.twoHandGhost === true
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: 列位置就是阶段身份
            <td key={column}>
              <NoneCell removed={removedFromPrev} twoHand={twoHand} />
            </td>
          )
        }
        const entry = fieldMaps.get(stage.file.id)?.get(slotPath(cell.slot.rawIndex))
        const name = slotCellName(cell.slot, entry, locale)
        const mods = modCount(entry)
        const missed =
          prefixes.get(stage.file.id)?.has(`inventory_slots[${cell.slot.rawIndex}]`) === true
        let prevMods = 0
        if (cell.change === 'modded') {
          const prevCell = row.cells[column - 1]
          const prevStage = stages[column - 1]
          if (prevCell != null && prevStage !== undefined) {
            prevMods = modCount(
              fieldMaps.get(prevStage.file.id)?.get(slotPath(prevCell.slot.rawIndex)),
            )
          }
        }
        const note = modsNote(cell.change, prevMods, mods)
        const count = note === null ? null : <span className={note.className}>{note.text}</span>
        const previewMods = modPreviewLines(entry)
        const rarity = cell.slot.uniqueName !== null ? 'unique' : 'base'
        const id = `${stage.file.id}:slot:${cell.slot.rawIndex}`
        return (
          <td key={stage.file.id} data-change={cell.change ?? undefined}>
            <button
              type="button"
              className={cellClass(cell.change, missed)}
              data-rarity={rarity}
              aria-expanded={focusId === id}
              aria-controls={focusId === id ? 'stage-detail' : undefined}
              aria-label={`${stage.label} · ${row.label}：${name.zh}${suffixOf(cell.change, '（词缀有变化）')}${missed ? '，有待核对' : ''}`}
              onClick={(event) =>
                onToggle(event, {
                  id,
                  rowKey: row.key,
                  fileId: stage.file.id,
                  title: `${stage.label} · ${row.label}`,
                  kind: 'slot',
                  rawIndex: cell.slot.rawIndex,
                })
              }
            >
              <span className="stageboard__title">
                <MarkTag change={cell.change} />
                <span className="stageboard__zh" lang={name.translated ? locale : 'en'}>
                  {name.zh}
                </span>
              </span>
              {name.en !== null ? (
                <span className="stageboard__en">
                  <span lang="en">{name.en}</span>
                  {count !== null && (
                    <>
                      <span className="stageboard__en-sep" aria-hidden="true">
                        {' · '}
                      </span>
                      {count}
                    </>
                  )}
                  {missed && (
                    <>
                      <span className="stageboard__en-sep" aria-hidden="true">
                        {' · '}
                      </span>
                      <span className="stageboard__meta--miss">待核对</span>
                    </>
                  )}
                </span>
              ) : (
                (count !== null || missed) && (
                  <span className={cx('stageboard__meta', missed && 'stageboard__meta--miss')}>
                    {count}
                    {count !== null && missed && ' · '}
                    {missed && '待核对'}
                  </span>
                )
              )}
              {previewMods.length > 0 && (
                <span className="stageboard__affix-preview">
                  {previewMods.map((line, idx) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: 固定截断前两条词缀预览
                      key={idx}
                      className="stageboard__affix-line"
                      lang={line.lang === 'en' ? 'en' : locale}
                    >
                      {line.text}
                    </span>
                  ))}
                </span>
              )}
            </button>
          </td>
        )
      })}
    </tr>
  )
}
