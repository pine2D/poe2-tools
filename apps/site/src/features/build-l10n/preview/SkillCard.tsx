// 技能卡（spec §6.4.2）：每个主动宝石一张 pt-panel item（gem 边）+ gem 名称牌（扣保持琥珀，§5.8）；
// 辅助宝石沿用行内 NamePair 与各自的对照行，放在同一张卡内。
import type { Locale, PreviewSkill } from '@poe2-tools/build-core'
import type { ReactNode } from 'react'
import { PtNameplate } from '../../../shared/components/PtNameplate'
import { PtPanel } from '../../../shared/components/PtPanel'
import type { FieldWithRows } from './fields'
import { NamePair } from './NamePair'
import { PairTable, type PreviewView } from './PairTable'
import { hasText, type ModStatus, modStatus } from './plate'
import { LevelItem, StatusItem } from './SlotCard'

export interface SkillCardProps {
  skill: PreviewSkill
  index: number
  fields: ReadonlyMap<string, FieldWithRows>
  /** levelRange 的结果，没有则 null */
  level: string | null
  locale: Locale
  bilingual: boolean
  view: PreviewView
  /** 可选：仅渲染指定原下标的辅助宝石（用于单文件 level_interval 按等级段过滤辅助） */
  supportIndices?: readonly number[] | undefined
}

export function SkillCard({
  skill,
  index,
  fields,
  level,
  locale,
  bilingual,
  view,
  supportIndices,
}: SkillCardProps) {
  const own = fields.get(`skills[${index}].additional_text`)
  const status: ModStatus =
    own === undefined ? { kind: 'none' } : modStatus(own.rows, own.entry.baseName, false)
  const tail: ReactNode[] = []
  if (level !== null) tail.push(<LevelItem key="level" range={level} />)
  if (status.kind !== 'none') tail.push(<StatusItem key="status" status={status} />)
  if (bilingual) {
    tail.push(
      <span key="bilingual" className="pt-nameplate__tag">
        双语
      </span>,
    )
  }
  const noted = own !== undefined && own.rows.length > 0
  const shownSupports =
    supportIndices === undefined
      ? skill.supports.map((support, origIndex) => ({ support, origIndex }))
      : supportIndices.flatMap((origIndex) => {
          const support = skill.supports[origIndex]
          return support === undefined ? [] : [{ support, origIndex }]
        })
  const supported = shownSupports.length > 0
  return (
    <PtPanel as="article" variant="item" edge="gem">
      <PtNameplate
        variant="gem"
        shut={!noted && !supported}
        nameAttrs={{ lang: locale }}
        name={skill.text ?? <span className="app__gem-miss">未命中</span>}
        en={skill.en ?? skill.id}
        meta={[[], tail]}
      />
      {noted && (
        <PairTable
          path={own.entry.path}
          rows={own.rows}
          locale={locale}
          baseName={own.entry.baseName}
          bilingual={bilingual}
          view={view}
        />
      )}
      {supported && (
        <ul className="supports">
          {shownSupports.map(({ support, origIndex }) => {
            const entry = fields.get(
              `skills[${index}].support_skills[${origIndex}].additional_text`,
            )
            return (
              <li key={`${support.id}:${origIndex}`}>
                <NamePair name={support} kind="gem" />
                {hasText(entry) && (
                  <PairTable
                    path={entry.entry.path}
                    rows={entry.rows}
                    locale={locale}
                    baseName={entry.entry.baseName}
                    bilingual={bilingual}
                    view={view}
                  />
                )}
              </li>
            )
          })}
        </ul>
      )}
    </PtPanel>
  )
}
