// 阶段看板的小部件：变化标记字、空格、分组行
import type { Change } from '../stages'
import { markOf } from './board'

export function MarkTag({ change }: { change: Change | null }) {
  const mark = markOf(change)
  if (mark !== null) {
    const modClass =
      change === 'added'
        ? 'stageboard__mark--added'
        : change === 'changed'
          ? 'stageboard__mark--changed'
          : undefined
    return (
      <span
        className={modClass ? `stageboard__mark ${modClass}` : 'stageboard__mark'}
        aria-hidden="true"
      >
        {mark.text}
      </span>
    )
  }
  if (change === 'modded') {
    return (
      <span className="stageboard__mark stageboard__mark--modded" aria-hidden="true">
        改
      </span>
    )
  }
  return null
}

export function NoneCell({
  removed = false,
  twoHand = false,
}: {
  removed?: boolean
  twoHand?: boolean
}) {
  if (twoHand && removed) {
    return (
      <span className="stageboard__removed">
        <span aria-hidden="true">双手占拆</span>
        <span className="visually-hidden">本阶段双手武器占拆</span>
      </span>
    )
  }
  if (twoHand) {
    return (
      <span className="stageboard__twohand">
        <span aria-hidden="true">双手共占</span>
        <span className="visually-hidden">本阶段由双手武器占用</span>
      </span>
    )
  }
  if (removed) {
    return (
      <span className="stageboard__removed">
        <span aria-hidden="true">已移除</span>
        <span className="visually-hidden">本阶段移除</span>
      </span>
    )
  }
  return (
    <span className="stageboard__none">
      <span aria-hidden="true">—</span>
      <span className="visually-hidden">本阶段无</span>
    </span>
  )
}

export function SectionRow({ label, colSpan }: { label: string; colSpan: number }) {
  return (
    <tr className="stageboard__section">
      <th scope="rowgroup" colSpan={colSpan}>
        <span className="stageboard__section-label">{label}</span>
      </th>
    </tr>
  )
}
