// 阶段并排对照（DESIGN.md §6.2）：
// 一扇 pt-frame 承载「角色配装盘（默认，PoE2 I 键 10 槽 + 扩展槽 + 全阶段时间轴 + 真 Diff）」
// 与「全局阶段表（L0 完整总览表）」无损互切，同时兼容多文件系列与单文件 level_interval。
import { gemKey, type Locale, type PreviewName } from '@poe2-tools/build-core'
import {
  type CSSProperties,
  Fragment,
  type MouseEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { cx } from '../../../shared/components/Motif'
import { PtFrame } from '../../../shared/components/PtFrame'
import { scrollRespectingMotion } from '../../../shared/motion/scroll'
import { additionalTextAt, type FieldWithRows } from '../preview/fields'
import { spanText } from '../preview/markup'
import { BoardDetailRow } from './board/BoardDetailRow'
import { BoardGearRow } from './board/BoardGearRow'
import { BoardFacts, SeriesSwitch, StageOrder } from './board/BoardHead'
import { MarkTag, NoneCell, SectionRow } from './board/BoardParts'
import { BoardPassiveRows } from './board/BoardPassiveRows'
import { BoardSkillRow } from './board/BoardSkillRow'
import { BoardTableHead } from './board/BoardTableHead'
import {
  cellClass,
  displayName,
  type Focus,
  modCount,
  modPreviewLines,
  modsNote,
  PASSIVE_TOP,
  passiveDelta,
  suffixOf,
} from './board/board'
import { useBoardData } from './board/useBoardData'
import { useBoardLayout } from './board/useBoardLayout'
import {
  buildPaperdollModel,
  CORE_SLOTS,
  type PaperdollStageView,
  pickDefaultTarget,
} from './paperdoll/model'
import { PaperdollBoard } from './paperdoll/PaperdollBoard'
import { coreSlotLabel } from './slotLabels'
import type { Series } from './stages'

export interface StageBoardState {
  view: 'paperdoll' | 'table'
  stageKey: string
  target: string
  focus?: Focus | null | undefined
  focusStageKey?: string | null | undefined
  scrollLeft?: number | undefined
}

export interface StageBoardProps {
  series: Series
  allSeries: readonly Series[]
  fieldsById: ReadonlyMap<string, readonly FieldWithRows[]>
  locale: Locale
  bilingual: boolean
  /** 嵌入构筑页三切签工作区时去外层重复框与重复视图切换器，铺满 1232px 全宽 */
  embedded?: boolean | undefined
  /** 受控视图（嵌入模式下由顶排三切签驱动；独立挂载时回落内部 state） */
  view?: 'paperdoll' | 'table' | undefined
  onViewChange?: ((view: 'paperdoll' | 'table') => void) | undefined
  initialState?: StageBoardState | undefined
  onStateChange?: ((state: StageBoardState) => void) | undefined
  onSeries(key: string): void
  onSelectFile?: ((fileId: string) => void) | undefined
  onDownload?: (() => void) | undefined
  onReview(fileId: string, source?: 'timeline' | 'inspector' | 'board'): void
  onOrder(ids: readonly string[] | null): void
}

function intervalSkillSignature(
  stage: PaperdollStageView,
  item: PaperdollStageView['skills']['items'][number],
): string {
  const rawSkills = stage.file.input.skills
  const rawSupports =
    Array.isArray(rawSkills) &&
    typeof rawSkills[item.index] === 'object' &&
    rawSkills[item.index] !== null
      ? (rawSkills[item.index] as { support_skills?: unknown }).support_skills
      : undefined
  const ownNote = (additionalTextAt(rawSkills, item.index) ?? '').trim()
  const supSig = item.supportIndices
    .map((si) => {
      const sup = item.skill.supports[si]
      if (sup === undefined) return ''
      const note = (additionalTextAt(rawSupports, si) ?? '').trim()
      return note === '' ? gemKey(sup.id) : `${gemKey(sup.id)}:${note}`
    })
    .filter(Boolean)
    .join(',')
  return ownNote === '' ? supSig : `${supSig}\u0000${ownNote}`
}

function normalizeFocusForBoard(
  candidate: Focus | null | undefined,
  candidateStageKey: string | null | undefined,
  stages: Series['stages'],
  paperdollModel: ReturnType<typeof buildPaperdollModel>,
  gear: ReturnType<typeof useBoardData>['gear'],
  skills: ReturnType<typeof useBoardData>['skills'],
): { focus: Focus | null; stageKey: string | null } {
  if (candidate === undefined || candidate === null) return { focus: null, stageKey: null }
  const stageIdx = stages.findIndex((s) => s.file.id === candidate.fileId)
  const stage = stageIdx >= 0 ? stages[stageIdx] : undefined
  if (stage === undefined) return { focus: null, stageKey: null }

  if (paperdollModel.isSingleFileInterval) {
    const matchedStage = paperdollModel.stages.find(
      (s) => s.key === (candidateStageKey ?? candidate.fileId),
    )
    if (matchedStage === undefined) return { focus: null, stageKey: null }
    if (candidate.kind === 'slot') {
      const slotExists = stage.file.preview.slots.some((sl) => sl.rawIndex === candidate.rawIndex)
      if (!slotExists) return { focus: null, stageKey: null }
      const coreDef = CORE_SLOTS.find((c) => c.key === candidate.rowKey)
      const rowLabel =
        (coreDef ? (matchedStage.slots.get(coreDef.key)?.label ?? coreDef.kind) : undefined) ??
        paperdollModel.extendedSlots.find((e) => e.key === candidate.rowKey)?.label
      return {
        stageKey: matchedStage.key,
        focus: {
          ...candidate,
          id: `${matchedStage.key}:slot:${candidate.rawIndex}`,
          title: rowLabel === undefined ? candidate.title : `${matchedStage.label} · ${rowLabel}`,
        },
      }
    }
    if (candidate.kind === 'skill') {
      const sk = stage.file.preview.skills[candidate.index]
      if (sk === undefined) return { focus: null, stageKey: null }
      const refreshedInactive =
        candidate.inactiveSupports !== undefined
          ? matchedStage.skills.inactiveSupports.filter((ref) => ref.skillIndex === candidate.index)
          : undefined
      return {
        stageKey: matchedStage.key,
        focus: {
          ...candidate,
          id: `${matchedStage.key}:skill:${candidate.index}`,
          title: `${matchedStage.label} · ${displayName(sk)}`,
          inactiveSupports: refreshedInactive,
        },
      }
    }
    return {
      stageKey: matchedStage.key,
      focus: {
        ...candidate,
        id: `${matchedStage.key}:description`,
        title: `${matchedStage.label} · 构筑说明`,
      },
    }
  }

  // 非单文件区间表（多文件系列或普通单文件表）：将历史区间键无损映射回原文件行与格 ID
  if (candidate.kind === 'description') return { focus: null, stageKey: null }
  if (candidate.kind === 'slot') {
    const slotExists = stage.file.preview.slots.some((sl) => sl.rawIndex === candidate.rawIndex)
    if (!slotExists) return { focus: null, stageKey: null }
    const gearRow =
      gear.find((r) => r.cells[stageIdx]?.slot.rawIndex === candidate.rawIndex) ??
      gear.find((r) => r.key === candidate.rowKey)
    if (gearRow === undefined) return { focus: null, stageKey: null }
    return {
      stageKey: stage.file.id,
      focus: {
        id: `${stage.file.id}:slot:${candidate.rawIndex}`,
        rowKey: gearRow.key,
        fileId: stage.file.id,
        title: `${stage.label} · ${gearRow.label}`,
        kind: 'slot',
        rawIndex: candidate.rawIndex,
      },
    }
  }
  const sk = stage.file.preview.skills[candidate.index]
  if (sk === undefined) return { focus: null, stageKey: null }
  const skillRow =
    skills.find((r) => r.cells[stageIdx]?.index === candidate.index) ??
    skills.find((r) => r.key === candidate.rowKey)
  if (skillRow === undefined) return { focus: null, stageKey: null }
  return {
    stageKey: stage.file.id,
    focus: {
      id: `${stage.file.id}:skill:${candidate.index}`,
      rowKey: skillRow.key,
      fileId: stage.file.id,
      title: `${stage.label} · ${displayName(sk)}`,
      kind: 'skill',
      index: candidate.index,
    },
  }
}

export function StageBoard({
  series,
  allSeries,
  fieldsById,
  locale,
  bilingual,
  embedded = false,
  view: controlledView,
  onViewChange,
  initialState,
  onStateChange,
  onSeries,
  onSelectFile,
  onDownload,
  onReview,
  onOrder,
}: StageBoardProps) {
  const { stages } = series
  const frame = useRef<HTMLElement>(null)
  const detailTitle = useRef<HTMLHeadingElement>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const interactiveFocus = useRef(false)
  const scrollLeftRef = useRef<number>(initialState?.scrollLeft ?? 0)
  const onStateChangeRef = useRef(onStateChange)
  onStateChangeRef.current = onStateChange
  const [innerView, setInnerView] = useState<'paperdoll' | 'table'>(
    () => controlledView ?? initialState?.view ?? 'paperdoll',
  )
  const view = controlledView ?? innerView
  const setView = (next: 'paperdoll' | 'table') => {
    setInnerView(next)
    onViewChange?.(next)
  }
  const [pendingFocusInspector, setPendingFocusInspector] = useState(false)
  const [detailOpen, setDetailOpen] = useState(true)
  const { gear, skills, fieldMaps, misses, prefixes, totalMisses } = useBoardData(
    stages,
    fieldsById,
    locale,
  )
  const paperdollModel = useMemo(
    () => buildPaperdollModel(series, fieldMaps, misses, locale),
    [series, fieldMaps, misses, locale],
  )
  const [focusStageKey, setFocusStageKey] = useState<string | null>(
    () =>
      normalizeFocusForBoard(
        initialState?.focus,
        initialState?.focusStageKey,
        stages,
        paperdollModel,
        gear,
        skills,
      ).stageKey,
  )
  const [focus, setFocus] = useState<Focus | null>(
    () =>
      normalizeFocusForBoard(
        initialState?.focus,
        initialState?.focusStageKey,
        stages,
        paperdollModel,
        gear,
        skills,
      ).focus,
  )
  const [activeStageKey, setActiveStageKey] = useState<string>(() => {
    const saved = initialState?.stageKey
    if (saved !== undefined && paperdollModel.stages.some((stage) => stage.key === saved)) {
      return saved
    }
    return paperdollModel.stages[paperdollModel.stages.length - 1]?.key ?? ''
  })
  const resolvedStage =
    paperdollModel.stages.find((stage) => stage.key === activeStageKey) ??
    paperdollModel.stages[paperdollModel.stages.length - 1]
  const resolvedStageKey = resolvedStage?.key ?? ''
  const [selectedTarget, setSelectedTarget] = useState<string>(
    () =>
      initialState?.target ??
      (resolvedStage === undefined ? 'Weapon1#0' : pickDefaultTarget(resolvedStage)),
  )

  // 同构筑追加/移除文件导致单文件区间表切换为多文件表时，同步更新已展开格的 ID、rowKey 与阶段键，避免跳错文件
  useEffect(() => {
    if (focus === null) return
    const next = normalizeFocusForBoard(focus, focusStageKey, stages, paperdollModel, gear, skills)
    if (
      next.focus?.id !== focus.id ||
      next.focus?.rowKey !== focus.rowKey ||
      next.focus?.title !== focus.title ||
      next.stageKey !== focusStageKey
    ) {
      setFocus(next.focus)
      setFocusStageKey(next.stageKey)
    }
  }, [focus, focusStageKey, stages, paperdollModel, gear, skills])

  // 构筑阶段列表变化后保持指向有效阶段（优先保留同 key，否则回落最新阶段）
  useEffect(() => {
    if (paperdollModel.stages.some((stage) => stage.key === activeStageKey)) return
    const fallback = paperdollModel.stages[paperdollModel.stages.length - 1]
    if (fallback !== undefined) {
      setActiveStageKey(fallback.key)
      setSelectedTarget(pickDefaultTarget(fallback))
    }
  }, [activeStageKey, paperdollModel.stages])

  // 将当前视图、阶段、选中槽位、全局表展开格与横滚位置同步给宿主，切服或从逐项核对返回后无损恢复
  useEffect(() => {
    if (resolvedStageKey === '') return
    onStateChangeRef.current?.({
      view,
      stageKey: resolvedStageKey,
      target: selectedTarget,
      focus,
      focusStageKey,
      scrollLeft: scrollLeftRef.current,
    })
  }, [view, resolvedStageKey, selectedTarget, focus, focusStageKey])

  // 首次进入独立看板时滚到框顶部，尊重减动效设置；嵌入顶栏下方或从核对返回时不强行拉滚
  const initialMountHadState = useRef(initialState !== undefined || embedded)
  useEffect(() => {
    if (initialMountHadState.current) return
    scrollRespectingMotion(frame.current, { block: 'start', behavior: 'auto' })
  }, [])
  useEffect(() => {
    if (!interactiveFocus.current) return
    interactiveFocus.current = false
    if (focus !== null) detailTitle.current?.focus()
  }, [focus])

  const layoutStages = useMemo(
    () =>
      paperdollModel.isSingleFileInterval
        ? paperdollModel.stages.map((s) => ({ file: s.file, label: s.label }))
        : stages,
    [paperdollModel.isSingleFileInterval, paperdollModel.stages, stages],
  )
  const { ghost, viewport, scroller, table, overflow, widths } = useBoardLayout(
    layoutStages,
    view === 'table',
  )

  // 全局阶段表横向滚动位置记录与重挂恢复（避免切服或核对返回后长表横滚归零）
  useLayoutEffect(() => {
    if (view !== 'table') return
    const sc = scroller.current
    if (sc === null) return
    if (scrollLeftRef.current > 0) {
      sc.scrollLeft = scrollLeftRef.current
      sc.dispatchEvent(new Event('scroll'))
    }
    const onScroll = () => {
      scrollLeftRef.current = sc.scrollLeft
      if (resolvedStageKey !== '') {
        onStateChangeRef.current?.({
          view,
          stageKey: resolvedStageKey,
          target: selectedTarget,
          focus,
          focusStageKey,
          scrollLeft: sc.scrollLeft,
        })
      }
    }
    sc.addEventListener('scroll', onScroll, { passive: true })
    return () => sc.removeEventListener('scroll', onScroll)
  }, [view, scroller, resolvedStageKey, selectedTarget, focus, focusStageKey])

  const toggle = (event: MouseEvent<HTMLButtonElement>, next: Focus, stageKey?: string) => {
    opener.current = event.currentTarget
    interactiveFocus.current = true
    setDetailOpen(true)
    setFocusStageKey(stageKey ?? next.fileId)
    setFocus((current) => (current?.id === next.id ? null : next))
  }
  const collapse = () => {
    // 重挂恢复详情后 opener.current 已失效，按当前表格的 aria-expanded="true" 找回触发格按钮
    const targetButton =
      opener.current?.isConnected === true
        ? opener.current
        : (table.current?.querySelector<HTMLButtonElement>(
            'button.stageboard__cell[aria-expanded="true"]',
          ) ?? null)
    setFocus(null)
    setFocusStageKey(null)
    targetButton?.focus()
  }

  const openFocusInPaperdoll = () => {
    if (focus === null) return
    const stageKey = focusStageKey ?? focus.fileId
    const targetStage =
      paperdollModel.stages.find((s) => s.key === stageKey) ??
      paperdollModel.stages.find((s) => s.file.id === focus.fileId)
    if (targetStage === undefined) return
    setActiveStageKey(targetStage.key)
    if (focus.kind === 'skill') {
      setSelectedTarget('skills')
    } else if (focus.kind === 'description') {
      setSelectedTarget('description')
    } else {
      let matchedKey: string | null = null
      for (const [key, state] of targetStage.slots) {
        if (state.slot?.rawIndex === focus.rawIndex) {
          matchedKey = key
          break
        }
      }
      setSelectedTarget(matchedKey ?? pickDefaultTarget(targetStage))
    }
    setFocus(null)
    setFocusStageKey(null)
    setPendingFocusInspector(true)
    setView('paperdoll')
  }

  const columnCount = layoutStages.length
  const style = { '--stages': String(columnCount) } as CSSProperties
  const focusId = focus?.id ?? null
  const columns = columnCount + 1

  // 展开行只跟在被点格子所在的行后面
  const detailRow = (rowKey: string) =>
    focus?.rowKey === rowKey && (
      <BoardDetailRow
        focus={focus}
        stages={stages}
        colSpan={columns}
        fieldMaps={fieldMaps}
        locale={locale}
        bilingual={bilingual}
        detailOpen={detailOpen}
        onToggleOpen={() => setDetailOpen((open) => !open)}
        onCollapse={collapse}
        onOpenInPaperdoll={openFocusInPaperdoll}
        titleRef={detailTitle}
      />
    )

  const intervalSlotDefs = useMemo(() => {
    if (!paperdollModel.isSingleFileInterval) return []
    const allDefs = [
      ...CORE_SLOTS.map((s) => ({
        key: s.key,
        label: coreSlotLabel(s.inventoryId, locale) ?? s.kind,
      })),
      ...paperdollModel.extendedSlots.map((s) => ({ key: s.key, label: s.label })),
    ]
    return allDefs.filter((def) =>
      paperdollModel.stages.some((st) => st.slots.get(def.key)?.slot !== null),
    )
  }, [paperdollModel, locale])

  const renderIntervalTableBody = (intervalStages: readonly PaperdollStageView[]) => {
    const hasSkills = intervalStages.some((st) => st.skills.items.length > 0)
    const hasPassives = intervalStages.some((st) => st.passives.total > 0)
    const skillRowsByKey = new Map<string, { key: string; label: string; translated: boolean }>()
    for (const st of intervalStages) {
      for (const item of st.skills.items) {
        const k = `skill:${item.index}`
        if (!skillRowsByKey.has(k)) {
          skillRowsByKey.set(k, {
            key: k,
            label: displayName(item.skill),
            translated: item.skill.text !== null,
          })
        }
      }
    }

    return (
      <>
        <thead>
          <tr>
            <td className="stageboard__corner" rowSpan={2} />
            {intervalStages.map((stage) => (
              <th key={stage.key} scope="col" className="stageboard__stage">
                <span className="stageboard__stage-name pt-stagehead" data-user-text="">
                  {stage.label}
                </span>
              </th>
            ))}
          </tr>
          <tr>
            {intervalStages.map((stage, col) => {
              const prev = col > 0 ? intervalStages[col - 1]?.passives.total : undefined
              return (
                <td key={stage.key} className="stageboard__stage-info">
                  <span className="stageboard__stage-meta">
                    <span>
                      天赋 {stage.passives.total} 点
                      {prev === undefined ? '' : passiveDelta(stage.passives.total - prev)}
                    </span>
                    {stage.missCount > 0 && (
                      <span className="stageboard__miss">待核对 {stage.missCount}</span>
                    )}
                  </span>
                </td>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {intervalSlotDefs.length > 0 && <SectionRow label="装备" colSpan={columns} />}
          {intervalSlotDefs.map((def, idx) => (
            <Fragment key={def.key}>
              <tr className="stageboard__row" data-stripe={idx % 2 === 1 ? 'alt' : undefined}>
                <th scope="row">{def.label}</th>
                {intervalStages.map((stage, col) => {
                  const state = stage.slots.get(def.key)
                  if (state === undefined || state.slot === null || state.name === null) {
                    const removedFromPrev =
                      state?.removedFromPrev === true ||
                      (col > 0 && intervalStages[col - 1]?.slots.get(def.key)?.slot != null)
                    const twoHand = state?.twoHandGhost === true
                    return (
                      <td key={stage.key}>
                        <NoneCell removed={removedFromPrev} twoHand={twoHand} />
                      </td>
                    )
                  }
                  const slot = state.slot
                  const mods = modCount(state.entry ?? undefined)
                  const prevState =
                    col > 0 ? intervalStages[col - 1]?.slots.get(def.key) : undefined
                  const prevMods =
                    state.change === 'modded' ? modCount(prevState?.entry ?? undefined) : 0
                  const note = modsNote(state.change, prevMods, mods)
                  const count =
                    note === null ? null : <span className={note.className}>{note.text}</span>
                  const previewMods = modPreviewLines(state.entry ?? undefined)
                  const rarity = slot.uniqueName !== null ? 'unique' : 'base'
                  const missed = state.missCount > 0
                  const id = `${stage.key}:slot:${slot.rawIndex}`
                  return (
                    <td key={stage.key} data-change={state.change ?? undefined}>
                      <button
                        type="button"
                        className={cellClass(state.change, missed)}
                        data-rarity={rarity}
                        aria-expanded={focusId === id}
                        aria-controls={focusId === id ? 'stage-detail' : undefined}
                        aria-label={`${stage.label} · ${def.label}：${state.name.zh}${suffixOf(state.change, '（词缀有变化）')}${missed ? '，有待核对' : ''}`}
                        onClick={(event) =>
                          toggle(
                            event,
                            {
                              id,
                              rowKey: def.key,
                              fileId: stage.file.id,
                              title: `${stage.label} · ${def.label}`,
                              kind: 'slot',
                              rawIndex: slot.rawIndex,
                            },
                            stage.key,
                          )
                        }
                      >
                        <span className="stageboard__title">
                          <MarkTag change={state.change} />
                          <span
                            className="stageboard__zh"
                            lang={state.name.translated ? locale : 'en'}
                          >
                            {state.name.zh}
                          </span>
                        </span>
                        {state.name.en !== null ? (
                          <span className="stageboard__en">
                            <span lang="en">{state.name.en}</span>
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
                            <span
                              className={cx('stageboard__meta', missed && 'stageboard__meta--miss')}
                            >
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
              {detailRow(def.key)}
            </Fragment>
          ))}
          {hasSkills && <SectionRow label="技能" colSpan={columns} />}
          {[...skillRowsByKey.values()].map((row, idx) => (
            <Fragment key={row.key}>
              <tr
                className="stageboard__row stageboard__row--skill"
                data-stripe={idx % 2 === 1 ? 'alt' : undefined}
              >
                <th scope="row" lang={row.translated ? locale : 'en'}>
                  {row.label}
                </th>
                {intervalStages.map((stage, col) => {
                  const found = stage.skills.items.find((item) => `skill:${item.index}` === row.key)
                  if (found === undefined) {
                    const prevHasSkill =
                      col > 0 &&
                      intervalStages[col - 1]?.skills.items.some(
                        (item) => `skill:${item.index}` === row.key,
                      ) === true
                    return (
                      <td key={stage.key}>
                        <NoneCell removed={prevHasSkill} />
                      </td>
                    )
                  }
                  const prevStageItem = col > 0 ? intervalStages[col - 1] : undefined
                  const prevFound = prevStageItem?.skills.items.find(
                    (item) => `skill:${item.index}` === row.key,
                  )
                  const currSupportSig = intervalSkillSignature(stage, found)
                  const prevSupportSig =
                    prevStageItem !== undefined && prevFound !== undefined
                      ? intervalSkillSignature(prevStageItem, prevFound)
                      : undefined
                  const change =
                    col === 0
                      ? null
                      : prevFound === undefined
                        ? 'added'
                        : currSupportSig !== prevSupportSig
                          ? 'modded'
                          : 'same'
                  const activeSupports = found.supportIndices
                    .map((si) => found.skill.supports[si])
                    .filter((sup): sup is PreviewName => sup !== undefined)
                  const inactiveForSkill = stage.skills.inactiveSupports.filter(
                    (ref) => ref.skillIndex === found.index,
                  )
                  const inactiveMissed = inactiveForSkill.some((ref) =>
                    (misses.get(stage.file.id) ?? []).some(
                      (m) =>
                        m.path ===
                        `skills[${ref.skillIndex}].support_skills[${ref.supportIndex}].additional_text`,
                    ),
                  )
                  const names = activeSupports.map(displayName)
                  const missed = found.missCount > 0 || inactiveMissed
                  const id = `${stage.key}:skill:${found.index}`
                  return (
                    <td key={stage.key} data-change={change ?? undefined}>
                      <button
                        type="button"
                        className={cellClass(change, missed)}
                        aria-expanded={focusId === id}
                        aria-controls={focusId === id ? 'stage-detail' : undefined}
                        aria-label={`${stage.label} · ${row.label}：${names.length > 0 ? `辅助 ${names.length}（${names.join('、')}）` : '无辅助'}${suffixOf(change, '（辅助有变化）')}${missed ? '，有待核对' : ''}`}
                        onClick={(event) =>
                          toggle(
                            event,
                            {
                              id,
                              rowKey: row.key,
                              fileId: stage.file.id,
                              title: `${stage.label} · ${row.label}`,
                              kind: 'skill',
                              index: found.index,
                              supportIndices: found.supportIndices,
                              inactiveSupports: inactiveForSkill,
                            },
                            stage.key,
                          )
                        }
                      >
                        <span className="stageboard__title">
                          <MarkTag change={change} />
                          <span
                            className={cx(
                              'stageboard__supports',
                              activeSupports.length === 0 && 'stageboard__supports--none',
                              change === 'modded' && 'stageboard__supports--modded',
                            )}
                          >
                            {activeSupports.length > 0 ? (
                              activeSupports.map((sup, idx) => (
                                <Fragment key={`${found.supportIndices[idx]}`}>
                                  {idx > 0 && <span lang="zh-CN">、</span>}
                                  <span lang={sup.text === null ? 'en' : locale}>
                                    {displayName(sup)}
                                  </span>
                                </Fragment>
                              ))
                            ) : (
                              <span lang="zh-CN">无辅助</span>
                            )}
                          </span>
                        </span>
                        {missed && (
                          <span className="stageboard__meta stageboard__meta--miss">待核对</span>
                        )}
                      </button>
                    </td>
                  )
                })}
              </tr>
              {detailRow(row.key)}
            </Fragment>
          ))}
          {hasPassives && (
            <>
              <SectionRow label="天赋" colSpan={columns} />
              <tr className="stageboard__row">
                <th scope="row">构成</th>
                {intervalStages.map((stage) => {
                  const rest = stage.passives.summary.length - PASSIVE_TOP
                  return (
                    <td key={stage.key}>
                      <ul className="stageboard__passives">
                        {stage.passives.summary
                          .slice(0, PASSIVE_TOP)
                          .map(({ name, weaponSet, count }) => (
                            <li key={`${displayName(name)}@ws:${weaponSet}`}>
                              <span>
                                <span lang={name.text === null ? 'en' : locale}>
                                  {displayName(name)}
                                </span>
                                {weaponSet > 0 && (
                                  <span className="paperdoll__ws-tag" lang="zh-CN">
                                    {' '}
                                    武器组 {weaponSet}
                                  </span>
                                )}
                              </span>
                              <span className="pt-num">×{count}</span>
                            </li>
                          ))}
                      </ul>
                      {rest > 0 && <p className="stageboard__more">其余 {rest} 种</p>}
                    </td>
                  )
                })}
              </tr>
            </>
          )}
          {paperdollModel.hasDescription && (
            <>
              <SectionRow label="构筑说明" colSpan={columns} />
              <tr className="stageboard__row">
                <th scope="row">说明</th>
                {intervalStages.map((stage) => {
                  const desc = stage.description
                  const firstRow = desc.entry?.rows[0]
                  if (desc.entry === null || firstRow === undefined) {
                    return (
                      <td key={stage.key}>
                        <NoneCell />
                      </td>
                    )
                  }
                  const fallback = firstRow.zh === null || firstRow.status !== 'translated'
                  const snippet = spanText(fallback ? firstRow.en : (firstRow.zh ?? firstRow.en))
                  const missed = desc.missCount > 0
                  const id = `${stage.key}:description`
                  return (
                    <td key={stage.key} data-change={desc.change ?? undefined}>
                      <button
                        type="button"
                        className={cellClass(desc.change, missed)}
                        aria-expanded={focusId === id}
                        aria-controls={focusId === id ? 'stage-detail' : undefined}
                        aria-label={`${stage.label} · 构筑说明：${snippet}${missed ? `，含 ${desc.missCount} 处待核对` : ''}`}
                        onClick={(event) =>
                          toggle(
                            event,
                            {
                              id,
                              rowKey: 'description',
                              fileId: stage.file.id,
                              title: `${stage.label} · 构筑说明`,
                              kind: 'description',
                            },
                            stage.key,
                          )
                        }
                      >
                        <span className="stageboard__title">
                          <span className="stageboard__zh" lang={fallback ? 'en' : locale}>
                            {snippet}
                          </span>
                        </span>
                        {missed && (
                          <span className="stageboard__meta stageboard__meta--miss">
                            待核对 {desc.missCount}
                          </span>
                        )}
                      </button>
                    </td>
                  )
                })}
              </tr>
              {detailRow('description')}
            </>
          )}
        </tbody>
      </>
    )
  }

  const boardContent = (
    <>
      {!embedded && (
        <>
          <BoardFacts
            series={series}
            locale={locale}
            totalMisses={totalMisses}
            view={view}
            intervalCount={paperdollModel.isSingleFileInterval ? paperdollModel.stages.length : 0}
            onDownload={onDownload}
          />
          {allSeries.length > 1 && (
            <SeriesSwitch allSeries={allSeries} currentKey={series.key} onSeries={onSeries} />
          )}
        </>
      )}
      {series.separated && (
        <p className="stageboard__groupnote">
          同一来源中作者或升华不同，已分开显示；信息不完整的文件单独保留。
        </p>
      )}
      {!embedded && (
        <div className="stageboard__toolbar">
          <div className="pt-seg stageboard__view-switch" role="radiogroup" aria-label="阶段视图">
            <label className="pt-seg__item">
              <input
                type="radio"
                className="visually-hidden"
                name="stage-view"
                checked={view === 'paperdoll'}
                onChange={() => {
                  setPendingFocusInspector(false)
                  setView('paperdoll')
                }}
              />
              <span>角色配装盘</span>
            </label>
            <label className="pt-seg__item">
              <input
                type="radio"
                className="visually-hidden"
                name="stage-view"
                checked={view === 'table'}
                onChange={() => {
                  setPendingFocusInspector(false)
                  setView('table')
                }}
              />
              <span>全局阶段表</span>
            </label>
          </div>
          {view === 'table' &&
            paperdollModel.isSingleFileInterval &&
            stages[0] !== undefined &&
            (() => {
              const onlyStage = stages[0]
              return (
                <button
                  type="button"
                  className="pt-btn pt-btn--xs"
                  data-review-file-id={onlyStage.file.id}
                  aria-label={`逐项核对 ${onlyStage.label}`}
                  onClick={() => onReview(onlyStage.file.id)}
                >
                  逐项核对
                </button>
              )
            })()}
        </div>
      )}
      {view === 'paperdoll' ? (
        <PaperdollBoard
          series={series}
          model={paperdollModel}
          fieldMaps={fieldMaps}
          locale={locale}
          bilingual={bilingual}
          activeStageKey={resolvedStageKey}
          selectedTarget={selectedTarget}
          focusInspector={pendingFocusInspector}
          onFocusInspectorHandled={() => setPendingFocusInspector(false)}
          stageOrder={
            stages.length > 1 ? (
              <StageOrder
                series={series}
                onOrder={(ids) => {
                  setFocus(null)
                  onOrder(ids)
                }}
              />
            ) : null
          }
          onSelectStage={(key, reason = 'user') => {
            setActiveStageKey(key)
            if (reason === 'user') {
              const picked = paperdollModel.stages.find((stage) => stage.key === key)
              if (picked !== undefined) onSelectFile?.(picked.file.id)
            }
          }}
          onSelectTarget={(targetId) => {
            setSelectedTarget(targetId)
          }}
          onReview={(fileId, source) => onReview(fileId, source)}
        />
      ) : (
        <div
          className={embedded ? 'pt-altar stageboard__shell vfx-panel-enter' : 'vfx-panel-enter'}
        >
          {stages.length > 1 && (
            <div className="stageboard__shell-head">
              <StageOrder
                series={series}
                onOrder={(ids) => {
                  setFocus(null)
                  onOrder(ids)
                }}
              />
            </div>
          )}
          {embedded &&
            paperdollModel.isSingleFileInterval &&
            stages[0] !== undefined &&
            (() => {
              const onlyStage = stages[0]
              return (
                <div className="stageboard__shell-head">
                  <span className="stageboard__shell-note">
                    点格子看中英词缀；单文件多等级区间可点右侧逐项核对定位待核对条目
                  </span>
                  <button
                    type="button"
                    className="pt-btn pt-btn--sm"
                    data-review-file-id={onlyStage.file.id}
                    aria-label={`逐项核对 ${onlyStage.label}`}
                    onClick={() => onReview(onlyStage.file.id)}
                  >
                    逐项核对
                  </button>
                </div>
              )
            })()}
          <div className="stageboard__matrix">
            <div ref={ghost} className="stageboard__ghost" data-show="false" aria-hidden="true">
              <div className="stageboard__ghost-bar">
                <span className="stageboard__ghost-corner" />
                <div className="stageboard__ghost-clip">
                  <div
                    className="stageboard__ghost-track pt-stagehead"
                    lang={locale}
                    data-user-text=""
                  >
                    {layoutStages.map((stage, i) => (
                      <span
                        key={`${stage.file.id}-${stage.label}`}
                        style={{ inlineSize: widths[i] }}
                      >
                        {stage.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <p className="stageboard__scrollhint" hidden={!overflow}>
              共 <span className="pt-num">{columnCount}</span> 个阶段 · 左右滑动查看
            </p>
            <div
              ref={viewport}
              className="stageboard__viewport"
              data-start="false"
              data-end="false"
            >
              <section
                ref={scroller}
                className="stageboard__scroll"
                aria-label="阶段对照表"
                // biome-ignore lint/a11y/noNoninteractiveTabindex: 横向可滚动区域要能用键盘滚动
                tabIndex={0}
              >
                <table ref={table} className="stageboard__table" style={style} lang={locale}>
                  <caption className="visually-hidden">
                    各阶段的装备、技能与天赋对照；“新”表示本阶段新增，“换”表示换了另一件，“改”表示同一件改了词缀
                  </caption>
                  {paperdollModel.isSingleFileInterval ? (
                    renderIntervalTableBody(paperdollModel.stages)
                  ) : (
                    <>
                      <BoardTableHead
                        stages={stages}
                        fieldMaps={fieldMaps}
                        misses={misses}
                        onReview={onReview}
                      />
                      <tbody>
                        {gear.length > 0 && <SectionRow label="装备" colSpan={columns} />}
                        {gear.map((row, idx) => (
                          <Fragment key={row.key}>
                            <BoardGearRow
                              row={row}
                              stages={stages}
                              paperdollStages={paperdollModel.stages}
                              fieldMaps={fieldMaps}
                              prefixes={prefixes}
                              locale={locale}
                              focusId={focusId}
                              stripe={idx % 2 === 1}
                              onToggle={toggle}
                            />
                            {detailRow(row.key)}
                          </Fragment>
                        ))}
                        {skills.length > 0 && <SectionRow label="技能" colSpan={columns} />}
                        {skills.map((row, idx) => (
                          <Fragment key={row.key}>
                            <BoardSkillRow
                              row={row}
                              stages={stages}
                              prefixes={prefixes}
                              locale={locale}
                              focusId={focusId}
                              stripe={idx % 2 === 1}
                              onToggle={toggle}
                            />
                            {detailRow(row.key)}
                          </Fragment>
                        ))}
                        <BoardPassiveRows stages={stages} locale={locale} />
                      </tbody>
                    </>
                  )}
                </table>
              </section>
            </div>
          </div>
        </div>
      )}
    </>
  )

  if (embedded) {
    return (
      <div className="stageboard stageboard--embedded" id="board-root">
        {boardContent}
      </div>
    )
  }

  return (
    <PtFrame
      ref={frame}
      className="app__build-frame app__build-frame--board"
      aria-labelledby="board-title"
      // 程序化焦点落点（重试加载词典成功后），不进 Tab 序列
      titlebar={{
        title: series.title,
        id: 'board-title',
        fullText: series.title,
        userText: true,
        tabIndex: -1,
      }}
    >
      {boardContent}
    </PtFrame>
  )
}
