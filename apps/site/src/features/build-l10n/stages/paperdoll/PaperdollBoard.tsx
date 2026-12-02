// I 键 10 槽角色配装盘 + 全阶段时间轴 + 扩展槽 + 顶部待核对一键跳槽
import type { Locale } from '@poe2-tools/build-core'
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { SlabTopCrest } from '../../../../shared/components/ForgeOrnaments'
import { Icon } from '../../../../shared/components/Icon'
import { cx } from '../../../../shared/components/Motif'
import { scrollRespectingMotion as scrollNodeRespectingMotion } from '../../../../shared/motion/scroll'
import { TorchLayer } from '../../../../shared/vfx/TorchLayer'
import type { FieldWithRows } from '../../preview/fields'
import { spanText } from '../../preview/markup'
import { type FieldMaps, passiveDelta } from '../board/board'
import type { Change, Series } from '../stages'
import {
  CORE_SLOTS,
  type MissJumpTarget,
  type PaperdollModel,
  pickDefaultTarget,
  type SlotDiff,
} from './model'
import { DiffPanel, EntryInspectorCard, GearInspectorCard, resolveLang } from './PaperdollInspector'
import { SlotSilhouette } from './silhouettes'

const SLOT_STAGGER: Readonly<Record<string, number>> = {
  body: 0,
  helmet: 1,
  amulet: 1,
  belt: 1,
  weapon: 2,
  offhand: 2,
  ring1: 2,
  ring2: 2,
  gloves: 3,
  boots: 3,
}

function changeBadgeText(change: Change | null, narrow: boolean): string | null {
  if (change === 'added') return narrow ? '↑新' : '↑ 新增'
  if (change === 'changed') return narrow ? '↑换' : '↑ 换装'
  if (change === 'modded') return narrow ? '↑改' : '↑ 改词'
  return null
}

function scrollRespectingMotion(el: HTMLElement | null): void {
  scrollNodeRespectingMotion(el, { behavior: 'smooth', block: 'center' })
}

export interface PaperdollBoardProps {
  series: Series
  model: PaperdollModel
  fieldMaps: FieldMaps
  locale: Locale
  bilingual: boolean
  activeStageKey: string
  selectedTarget: string
  focusInspector?: boolean
  onFocusInspectorHandled?: (() => void) | undefined
  stageOrder?: ReactNode
  onSelectStage(key: string, reason?: 'user' | 'miss'): void
  onSelectTarget(targetId: string): void
  onReview(fileId: string, source?: 'timeline' | 'inspector' | 'board'): void
}

export function PaperdollBoard({
  series,
  model,
  fieldMaps,
  locale,
  bilingual,
  activeStageKey,
  selectedTarget,
  focusInspector = false,
  onFocusInspectorHandled,
  stageOrder,
  onSelectStage,
  onSelectTarget,
  onReview,
}: PaperdollBoardProps) {
  const activeStage =
    model.stages.find((stage) => stage.key === activeStageKey) ??
    model.stages[model.stages.length - 1]

  const [missCursor, setMissCursor] = useState(0)
  const [jumpNotice, setJumpNotice] = useState<string | null>(null)
  const [pulseTarget, setPulseTarget] = useState<{ key: string; seq: number } | null>(null)
  const [stageSwitchSeq, setStageSwitchSeq] = useState(0)
  const [selectionSwapSeq, setSelectionSwapSeq] = useState(0)
  const prevStageKeyRef = useRef<string | undefined>(activeStage?.key)
  const prevSelectionKeyRef = useRef<string | null>(null)
  const pulseTimer = useRef<number | null>(null)
  const inspectorRef = useRef<HTMLDivElement>(null)
  const inspectorHeadingRef = useRef<HTMLHeadingElement>(null)
  const timelineRef = useRef<HTMLElement>(null)
  const handledRef = useRef(onFocusInspectorHandled)
  handledRef.current = onFocusInspectorHandled

  useEffect(() => {
    return () => {
      if (pulseTimer.current !== null) window.clearTimeout(pulseTimer.current)
    }
  }, [])

  // 从总览表“在配装盘查看”切回时一次性交焦点给检视标题并滚入视野；消费后清零，后续普通单选切视图不抢焦点
  useEffect(() => {
    if (!focusInspector) return
    handledRef.current?.()
    requestAnimationFrame(() => {
      scrollRespectingMotion(inspectorHeadingRef.current ?? inspectorRef.current)
      inspectorHeadingRef.current?.focus({ preventScroll: true })
    })
  }, [focusInspector])

  // 时间轴溢出时横向居中滚入当前激活阶段，不牵动整页纵向滚动
  const currentStageKey = activeStage?.key
  useEffect(() => {
    if (
      currentStageKey !== undefined &&
      prevStageKeyRef.current !== undefined &&
      prevStageKeyRef.current !== currentStageKey
    ) {
      setStageSwitchSeq((n) => n + 1)
    }
    prevStageKeyRef.current = currentStageKey
  }, [currentStageKey])

  useEffect(() => {
    if (currentStageKey === undefined) return
    const box = timelineRef.current
    if (box === null) return
    const alignActive = () => {
      const el = box.querySelector<HTMLElement>('.paperdoll__tl-item.is-active')
      if (el === null || box.scrollWidth <= box.clientWidth) return
      const targetLeft = el.offsetLeft - (box.clientWidth - el.clientWidth) / 2
      box.scrollLeft = Math.max(0, Math.min(targetLeft, box.scrollWidth - box.clientWidth))
    }
    alignActive()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(alignActive)
    ro.observe(box)
    return () => ro.disconnect()
  }, [currentStageKey])

  // 确保选中目标在当前阶段有效（纯双手占用副手跳过；切双手拆盾副手保持可选）
  const effectiveTarget = useMemo(() => {
    if (activeStage === undefined) return selectedTarget
    if (selectedTarget === 'skills' || selectedTarget === 'passives') return selectedTarget
    if (selectedTarget === 'description' && model.hasDescription) return selectedTarget
    const slot = activeStage.slots.get(selectedTarget)
    if (slot !== undefined && (!slot.twoHandGhost || slot.removedFromPrev)) return selectedTarget
    return pickDefaultTarget(activeStage)
  }, [activeStage, model.hasDescription, selectedTarget])

  const selectionKey = `${activeStage?.key ?? ''}:${effectiveTarget}`
  useEffect(() => {
    if (prevSelectionKeyRef.current !== null && prevSelectionKeyRef.current !== selectionKey) {
      setSelectionSwapSeq((n) => n + 1)
    }
    prevSelectionKeyRef.current = selectionKey
  }, [selectionKey])

  if (activeStage === undefined) return null

  const activeFields: ReadonlyMap<string, FieldWithRows> =
    fieldMaps.get(activeStage.file.id) ?? new Map()

  const triggerPulse = (key: string) => {
    if (pulseTimer.current !== null) window.clearTimeout(pulseTimer.current)
    setPulseTarget((prev) => ({ key, seq: (prev?.seq ?? 0) + 1 }))
    pulseTimer.current = window.setTimeout(() => {
      setPulseTarget(null)
      pulseTimer.current = null
    }, 900)
  }

  const jumpToNextMiss = () => {
    const targets = model.missTargets
    if (targets.length === 0) return
    const nextIdx = missCursor % targets.length
    const target: MissJumpTarget | undefined = targets[nextIdx]
    if (target === undefined) return
    setMissCursor((nextIdx + 1) % targets.length)
    onSelectStage(target.stageKey, 'miss')
    onSelectTarget(target.targetId)
    setJumpNotice(
      `已定位至 ${target.stageLabel} · ${target.where}（第 ${nextIdx + 1}/${targets.length} 处）`,
    )
    triggerPulse(`${target.stageKey}:${target.targetId}`)
    requestAnimationFrame(() => {
      // 滚动获得焦点的检视标题进入视口（桌面双栏同屏可见，390px 堆叠时保证焦点不落在屏外）
      scrollRespectingMotion(inspectorHeadingRef.current ?? inspectorRef.current)
      inspectorHeadingRef.current?.focus({ preventScroll: true })
    })
  }

  const singleFileStage = series.stages.length === 1 ? series.stages[0] : undefined
  const activeGear = activeStage.slots.get(effectiveTarget) ?? null
  const activeDiff: SlotDiff | null =
    effectiveTarget === 'skills'
      ? activeStage.skills.diff
      : effectiveTarget === 'passives'
        ? activeStage.passives.diff
        : effectiveTarget === 'description'
          ? activeStage.description.diff
          : (activeGear?.diff ?? null)

  const isPulsing = (targetId: string) =>
    pulseTarget !== null && pulseTarget.key === `${activeStage.key}:${targetId}`

  const renderSlotButton = (
    slotId: string,
    areaClass: string,
    area: Parameters<typeof SlotSilhouette>[0]['area'],
    narrow: boolean,
    isExtended: boolean,
  ) => {
    const state = activeStage.slots.get(slotId)
    if (state === undefined) return null
    if (state.twoHandGhost && !state.removedFromPrev) {
      return (
        <button
          key={slotId}
          type="button"
          className={cx('pd-slot', areaClass, narrow && 'pd-slot--narrow', 'is-twohand-ghost')}
          data-slot-id={slotId}
          disabled
          aria-label={`${activeStage.label} · ${state.label}：双手共占（由主手双手武器${state.ghostWeaponName ? ` ${state.ghostWeaponName} ` : ''}占用）`}
          title={`由主手双手武器占用：${state.ghostWeaponName ?? ''}`}
        >
          <span className="pd-slot__silhouette">
            <SlotSilhouette area="weapon" />
          </span>
          <div className="pd-slot__top">
            <span className="pd-slot__kind">{state.label}</span>
          </div>
          <div className="pd-slot__info">
            <span className="pd-slot__ghost-label">双手共占</span>
          </div>
        </button>
      )
    }

    const selected = effectiveTarget === slotId
    const upgraded =
      state.change === 'added' || state.change === 'changed' || state.change === 'modded'
    const inherited = state.change === 'same'
    const empty = state.slot === null
    const badge = state.missCount > 0 ? null : changeBadgeText(state.change, narrow)
    const rarity = empty ? 'empty' : state.frameKind === 'unique' ? 'unique' : state.frameKind
    const displayTitle =
      state.name?.zh ??
      (state.twoHandGhost ? '双手共占' : state.removedFromPrev ? '已拆下' : '未装配')
    const ariaParts = [
      `${activeStage.label} · ${state.label}：${displayTitle}`,
      state.change === 'added'
        ? '本阶段新增'
        : state.change === 'changed'
          ? '本阶段换装'
          : state.change === 'modded'
            ? '本阶段词缀变化'
            : state.removedFromPrev
              ? '本阶段已拆下'
              : inherited
                ? '沿用上阶段'
                : '',
      state.missCount > 0 ? `${state.missCount} 处待核对` : '',
    ].filter(Boolean)

    const slotStyle: CSSProperties | undefined =
      !isExtended && stageSwitchSeq === 0
        ? ({ '--slot-stagger': String(SLOT_STAGGER[area] ?? 2) } as CSSProperties)
        : undefined

    return (
      <button
        key={slotId}
        type="button"
        className={cx(
          'pd-slot',
          areaClass,
          narrow && 'pd-slot--narrow',
          isExtended && 'pd-slot--ext',
          !isExtended && stageSwitchSeq === 0 && 'vfx-slot-enter',
          state.twoHandGhost && 'is-twohand-ghost',
          upgraded && 'is-upgraded',
          inherited && 'is-inherited',
          empty && 'is-empty',
          state.removedFromPrev && 'is-removed',
          state.missCount > 0 && 'is-miss',
          selected && 'is-selected',
        )}
        style={slotStyle}
        data-vfx-torch=""
        data-slot-id={slotId}
        data-rarity={rarity}
        data-pulse={isPulsing(slotId) ? 'true' : undefined}
        aria-pressed={selected}
        aria-label={ariaParts.join('，')}
        onClick={() => onSelectTarget(slotId)}
      >
        <TorchLayer />
        {upgraded && stageSwitchSeq > 0 && (
          <span key={`flash-${stageSwitchSeq}`} className="vfx-forge-flash" aria-hidden="true">
            <span className="vfx-forge-flash__beam" />
          </span>
        )}
        <span className="pd-slot__silhouette">
          <SlotSilhouette area={state.twoHandGhost ? 'weapon' : area} />
        </span>
        <div className="pd-slot__top">
          <span className="pd-slot__kind">{state.label}</span>
          {state.missCount > 0 ? (
            <span className="pd-slot__badge pd-slot__badge--issue pt-num">
              {narrow ? `核${state.missCount}` : `待核对 ${state.missCount}`}
            </span>
          ) : badge !== null ? (
            <span className="pd-slot__badge">{badge}</span>
          ) : state.removedFromPrev ? (
            <span className="pd-slot__badge pd-slot__badge--del">拆下</span>
          ) : null}
        </div>
        <div className="pd-slot__info">
          <span
            className={state.twoHandGhost ? 'pd-slot__ghost-label' : 'pd-slot__name'}
            lang={state.name === null ? 'zh-CN' : state.name.translated ? locale : 'en'}
            data-user-text={state.name !== null ? '' : undefined}
          >
            {displayTitle}
          </span>
          {state.name?.en !== null && state.name?.en !== undefined && (
            <span className="pd-slot__sub" lang="en">
              {state.name.en}
            </span>
          )}
        </div>
      </button>
    )
  }

  const selectionSwapClass =
    selectionSwapSeq > 0 ? (selectionSwapSeq % 2 === 1 ? 'vfx-swap--a' : 'vfx-swap--b') : undefined

  return (
    <div className="paperdoll vfx-panel-enter">
      <div className="pt-altar paperdoll__bar" data-vfx-torch="">
        <TorchLayer />
        <div className="paperdoll__bar-top">
          <div className="paperdoll__bar-title-wrap">
            <span className="pt-stagehead paperdoll__bar-title">角色升级换装时间轴</span>
            <span className="paperdoll__bar-hint">
              点击阶段节点，下方角色装备盘自动亮出该等级换装部位
            </span>
          </div>
          <div className="paperdoll__bar-meta">
            {stageOrder}
            {model.isSingleFileInterval && (
              <span className="pt-inlaid-badge paperdoll__mode-tag">按单文件等级区间分段</span>
            )}
            {singleFileStage !== undefined && (
              <button
                type="button"
                className="pt-btn pt-btn--sm"
                data-review-file-id={singleFileStage.file.id}
                data-review-source="timeline"
                aria-label={`逐项核对 ${singleFileStage.label}`}
                onClick={() => onReview(singleFileStage.file.id, 'timeline')}
              >
                逐项核对
              </button>
            )}
            {model.totalMisses > 0 && (
              <button type="button" className="paperdoll__miss-jump" onClick={jumpToNextMiss}>
                <Icon name="warning" size={14} />
                <span>
                  待核对 <b className="pt-num">{model.totalMisses}</b> 条 ↓
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="paperdoll__timeline-wrap">
          <section ref={timelineRef} className="paperdoll__timeline" aria-label="阶段时间轴">
            {model.stages.map((stage) => {
              const active = stage.key === activeStage.key
              const prev = stage.stageIndex > 0 ? model.stages[stage.stageIndex - 1] : undefined
              const pDelta = prev === undefined ? null : stage.passives.total - prev.passives.total
              return (
                <div key={stage.key} className={cx('paperdoll__tl-item', active && 'is-active')}>
                  <button
                    type="button"
                    className="paperdoll__tl-btn"
                    aria-pressed={active}
                    onClick={() => onSelectStage(stage.key, 'user')}
                  >
                    <span
                      className={cx(
                        'pt-stagehead',
                        !model.isSingleFileInterval && 'stageboard__stage-name',
                        'paperdoll__tl-label',
                      )}
                      data-user-text=""
                    >
                      {stage.label}
                    </span>
                    <span className="paperdoll__tl-meta pt-num">
                      {stage.singleIntervalBadge !== null && (
                        <span className="paperdoll__tl-up">{stage.singleIntervalBadge}</span>
                      )}
                      <span>
                        天赋 {stage.passives.total} 点
                        {pDelta !== null && pDelta !== 0 ? passiveDelta(pDelta) : ''}
                      </span>
                      {stage.upgradedTargets.length > 0 && (
                        <span className="paperdoll__tl-up">
                          {stage.gearChangeCount > 0
                            ? `装备 ${stage.gearChangeCount}`
                            : `变动 ${stage.upgradedTargets.length}`}
                        </span>
                      )}
                      {stage.missCount > 0 && (
                        <span className="paperdoll__tl-miss">待核对 {stage.missCount}</span>
                      )}
                    </span>
                  </button>
                  {!model.isSingleFileInterval && series.stages.length > 1 && (
                    <button
                      type="button"
                      className={cx(
                        'pt-btn pt-btn--quiet pt-btn--xs paperdoll__tl-review',
                        stage.missCount === 0 && 'is-quiet',
                      )}
                      data-review-file-id={stage.file.id}
                      data-review-source="timeline"
                      aria-label={`逐项核对 ${stage.label}`}
                      onClick={() => onReview(stage.file.id, 'timeline')}
                    >
                      逐项核对
                    </button>
                  )}
                </div>
              )
            })}
          </section>
        </div>

        {jumpNotice !== null && (
          <p className="paperdoll__jump-notice" role="status" aria-live="polite">
            {jumpNotice}
          </p>
        )}
      </div>

      <div className="paperdoll__body">
        <div className="paperdoll__altar pt-paperdoll-stage pt-relic pt-relic--weathered">
          <SlabTopCrest className="paperdoll__crest" />
          <div className="paperdoll__altar-head">
            <span className="pt-stagehead paperdoll__altar-title">角色装备槽位盘</span>
            <div className="paperdoll__altar-right">
              <span className="paperdoll__altar-stage" data-user-text="">
                {activeStage.label}
                {(() => {
                  if (activeStage.stageIndex === 0) return ' · 初始配置'
                  if (activeStage.upgradedTargets.length === 0) return ' · 无变动'
                  const parts: string[] = []
                  if (activeStage.gearChangeCount > 0) {
                    parts.push(`装备 ${activeStage.gearChangeCount}`)
                  }
                  const otherParts: string[] = []
                  if (activeStage.hasSkillChange) otherParts.push('技能')
                  if (activeStage.hasPassiveChange) otherParts.push('天赋')
                  if (activeStage.hasDescriptionChange) otherParts.push('说明')
                  if (otherParts.length > 0) parts.push(`${otherParts.join('/')}变动`)
                  return ` · ${parts.join(' · ')}`
                })()}
              </span>
              <span className="paperdoll__legend" aria-hidden="true">
                <span className="paperdoll__legend-dot paperdoll__legend-dot--up" />
                变动
                <span className="paperdoll__legend-dot paperdoll__legend-dot--same" />
                沿用
              </span>
            </div>
          </div>

          <fieldset className="pd-fieldset" aria-label="角色核心装备槽位">
            <div className="pd-grid">
              {CORE_SLOTS.map((slot) =>
                renderSlotButton(slot.key, `pd-${slot.area}`, slot.area, slot.narrow, false),
              )}
            </div>
          </fieldset>

          {model.extendedSlots.length > 0 && (
            <div className="pd-ext-section">
              <div className="pd-section-label">扩展槽位（副套 / 药剂 / 魔符）</div>
              <fieldset className="pd-fieldset" aria-label="扩展装备槽位">
                <div className="pd-ext-grid">
                  {model.extendedSlots.map((slot) =>
                    renderSlotButton(slot.key, '', slot.area, false, true),
                  )}
                </div>
              </fieldset>
            </div>
          )}

          <div className="pt-filigree-divider paperdoll__altar-divider" aria-hidden="true">
            <span className="pt-filigree-divider__gem" />
          </div>

          <fieldset className="pd-fieldset" aria-label="技能与天赋入口">
            <div className="pd-extra-row">
              <button
                type="button"
                className={cx(
                  'pd-slot pd-slot--entry',
                  activeStage.skills.upgraded && 'is-upgraded',
                  activeStage.skills.change === 'same' && 'is-inherited',
                  activeStage.skills.missCount > 0 && 'is-miss',
                  effectiveTarget === 'skills' && 'is-selected',
                )}
                data-vfx-torch=""
                data-slot-id="skills"
                data-rarity="gem"
                data-pulse={isPulsing('skills') ? 'true' : undefined}
                aria-pressed={effectiveTarget === 'skills'}
                onClick={() => onSelectTarget('skills')}
              >
                <TorchLayer />
                {activeStage.skills.upgraded && stageSwitchSeq > 0 && (
                  <span
                    key={`flash-${stageSwitchSeq}`}
                    className="vfx-forge-flash"
                    aria-hidden="true"
                  >
                    <span className="vfx-forge-flash__beam" />
                  </span>
                )}
                <div className="pd-slot__top">
                  <span className="pd-slot__kind">核心技能连法</span>
                  {activeStage.skills.missCount > 0 ? (
                    <span className="pd-slot__badge pd-slot__badge--issue pt-num">
                      待核对 {activeStage.skills.missCount}
                    </span>
                  ) : activeStage.skills.upgraded ? (
                    <span className="pd-slot__badge">↑ 变动</span>
                  ) : null}
                </div>
                <div className="pd-slot__info">
                  <span className="pd-slot__name">
                    {activeStage.skills.summaryParts.map((part, idx) => (
                      <span
                        // biome-ignore lint/suspicious/noArrayIndexKey: 静态分段顺序固定
                        key={idx}
                        lang={resolveLang(part.lang, locale)}
                        data-user-text={part.userText ? '' : undefined}
                      >
                        {part.text}
                      </span>
                    ))}
                  </span>
                  {activeStage.skills.removedMainSkills.length > 0 && (
                    <span className="pd-slot__sub pd-slot__sub--removed">
                      {activeStage.skills.removedMainSkills.map((rm, idx) => (
                        <span
                          // biome-ignore lint/suspicious/noArrayIndexKey: 移除列表顺序稳定
                          key={idx}
                          lang={resolveLang(rm.lang, locale)}
                          data-user-text=""
                        >
                          {idx > 0 ? ' · ' : ''}−{rm.name}
                        </span>
                      ))}
                    </span>
                  )}
                </div>
              </button>

              <button
                type="button"
                className={cx(
                  'pd-slot pd-slot--entry',
                  activeStage.passives.upgraded && 'is-upgraded',
                  activeStage.passives.change === 'same' && 'is-inherited',
                  activeStage.passives.missCount > 0 && 'is-miss',
                  effectiveTarget === 'passives' && 'is-selected',
                )}
                data-vfx-torch=""
                data-slot-id="passives"
                data-rarity="passive"
                data-pulse={isPulsing('passives') ? 'true' : undefined}
                aria-pressed={effectiveTarget === 'passives'}
                onClick={() => onSelectTarget('passives')}
              >
                <TorchLayer />
                {activeStage.passives.upgraded && stageSwitchSeq > 0 && (
                  <span
                    key={`flash-${stageSwitchSeq}`}
                    className="vfx-forge-flash"
                    aria-hidden="true"
                  >
                    <span className="vfx-forge-flash__beam" />
                  </span>
                )}
                <div className="pd-slot__top">
                  <span className="pd-slot__kind">
                    {activeStage.stageIndex === 0 || !activeStage.passives.upgraded
                      ? '天赋树配置'
                      : activeStage.passives.nodesRemoved > 0
                        ? '天赋树洗点'
                        : activeStage.passives.nodesAdded > 0
                          ? '天赋树加点'
                          : '天赋树说明'}
                  </span>
                  {activeStage.passives.missCount > 0 ? (
                    <span className="pd-slot__badge pd-slot__badge--issue pt-num">
                      待核对 {activeStage.passives.missCount}
                    </span>
                  ) : activeStage.passives.upgraded ? (
                    <span className="pd-slot__badge">↑ 变动</span>
                  ) : null}
                </div>
                <div className="pd-slot__info">
                  <span className="pd-slot__name pt-num">
                    共 {activeStage.passives.total} 点
                    {activeStage.passives.delta !== null && activeStage.passives.delta !== 0
                      ? passiveDelta(activeStage.passives.delta)
                      : ''}
                  </span>
                </div>
              </button>

              {model.hasDescription && (
                <button
                  type="button"
                  className={cx(
                    'pd-slot pd-slot--entry pd-slot--wide',
                    activeStage.description.upgraded && 'is-upgraded',
                    activeStage.description.change === 'same' && 'is-inherited',
                    activeStage.description.missCount > 0 && 'is-miss',
                    effectiveTarget === 'description' && 'is-selected',
                  )}
                  data-vfx-torch=""
                  data-slot-id="description"
                  data-rarity="note"
                  data-pulse={isPulsing('description') ? 'true' : undefined}
                  aria-pressed={effectiveTarget === 'description'}
                  onClick={() => onSelectTarget('description')}
                >
                  <TorchLayer />
                  {activeStage.description.upgraded && stageSwitchSeq > 0 && (
                    <span
                      key={`flash-${stageSwitchSeq}`}
                      className="vfx-forge-flash"
                      aria-hidden="true"
                    >
                      <span className="vfx-forge-flash__beam" />
                    </span>
                  )}
                  <div className="pd-slot__top">
                    <span className="pd-slot__kind">构筑说明</span>
                    {activeStage.description.missCount > 0 ? (
                      <span className="pd-slot__badge pd-slot__badge--issue pt-num">
                        待核对 {activeStage.description.missCount}
                      </span>
                    ) : activeStage.description.upgraded ? (
                      <span className="pd-slot__badge">↑ 更新</span>
                    ) : null}
                  </div>
                  <div className="pd-slot__info">
                    {(() => {
                      const firstRow = activeStage.description.entry?.rows[0]
                      if (firstRow === undefined) {
                        return (
                          <span className="pd-slot__name" lang="zh-CN">
                            本阶段无说明
                          </span>
                        )
                      }
                      const fallback = firstRow.zh === null || firstRow.status !== 'translated'
                      return (
                        <span
                          className="pd-slot__name"
                          lang={fallback ? 'en' : locale}
                          data-user-text=""
                        >
                          {spanText(fallback ? firstRow.en : (firstRow.zh ?? firstRow.en))}
                        </span>
                      )
                    })()}
                  </div>
                </button>
              )}
            </div>
          </fieldset>

          <button
            type="button"
            className="pt-btn pt-btn--quiet pt-btn--sm paperdoll__mobile-jump"
            onClick={() => {
              scrollRespectingMotion(inspectorHeadingRef.current ?? inspectorRef.current)
              inspectorHeadingRef.current?.focus({ preventScroll: true })
            }}
          >
            查看检视详情 ↓
          </button>
        </div>

        <div
          ref={inspectorRef}
          className="paperdoll__inspector"
          data-pulse={isPulsing(effectiveTarget) ? 'true' : undefined}
        >
          {effectiveTarget === 'skills' ||
          effectiveTarget === 'passives' ||
          effectiveTarget === 'description' ? (
            <EntryInspectorCard
              kind={effectiveTarget}
              stage={activeStage}
              fields={activeFields}
              locale={locale}
              bilingual={bilingual}
              headingRef={inspectorHeadingRef}
              swapClass={selectionSwapClass}
            />
          ) : activeGear !== null ? (
            <GearInspectorCard
              stage={activeStage}
              gear={activeGear}
              locale={locale}
              bilingual={bilingual}
              headingRef={inspectorHeadingRef}
              swapClass={selectionSwapClass}
              onReview={onReview}
            />
          ) : null}

          <DiffPanel
            stage={activeStage}
            selectedTarget={effectiveTarget}
            diff={activeDiff}
            locale={locale}
            swapClass={selectionSwapClass}
            onPickTarget={onSelectTarget}
          />
        </div>
      </div>
    </div>
  )
}
