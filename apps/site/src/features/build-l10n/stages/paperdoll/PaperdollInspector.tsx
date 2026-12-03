// I 键角色配装盘右侧检视圣物卡（装备 / 技能 / 天赋 / 说明）与左侧语义色条红绿真 Diff
import type { Locale } from '@poe2-tools/build-core'
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { ItemPlateWing } from '../../../../shared/components/ForgeOrnaments'
import { Icon } from '../../../../shared/components/Icon'
import { cx } from '../../../../shared/components/Motif'
import type { FieldWithRows } from '../../preview/fields'
import { MarkupText } from '../../preview/MarkupText'
import { spanText } from '../../preview/markup'
import { PairTable } from '../../preview/PairTable'
import { isMissedRow } from '../../preview/rows'
import { SkillCard } from '../../preview/SkillCard'
import { displayName, passiveDelta } from '../board/board'
import type { DiffLine, PaperdollGearState, PaperdollStageView, SlotDiff } from './model'

const COE_BETA = 'https://beta.craftofexile.com/?game=poe2'

export function resolveLang(lang: DiffLine['lang'], locale: Locale): string {
  return lang === 'locale' ? locale : lang
}

function DiffLineText({ line, locale }: { line: DiffLine; locale: Locale }) {
  if (line.segments !== undefined && line.segments.length > 0) {
    return (
      <>
        {line.prefix !== undefined && <span lang="zh-CN">{line.prefix}</span>}
        {line.segments.map((seg, idx) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: 静态分段顺序固定
            key={idx}
            lang={resolveLang(seg.lang, locale)}
            data-user-text={seg.userText ? '' : undefined}
          >
            {seg.text}
          </span>
        ))}
        {line.suffix !== undefined && <span lang="zh-CN">{line.suffix}</span>}
      </>
    )
  }
  return (
    <>
      {line.prefix !== undefined && <span lang="zh-CN">{line.prefix}</span>}
      <span lang={resolveLang(line.lang, locale)} data-user-text="">
        {line.text}
      </span>
      {line.suffix !== undefined && <span lang="zh-CN">{line.suffix}</span>}
    </>
  )
}

export function DiffPanel({
  stage,
  selectedTarget,
  diff,
  locale,
  swapClass,
  onPickTarget,
}: {
  stage: PaperdollStageView
  selectedTarget: string
  diff: SlotDiff | null
  locale: Locale
  swapClass?: string | undefined
  onPickTarget(id: string): void
}) {
  return (
    <section className="paperdoll__diff pt-forge-card" aria-label="阶段变化对照">
      <div className="paperdoll__diff-head">
        <h3 className="paperdoll__diff-title">与上一阶段变化对照</h3>
        {diff !== null && (
          <span className="paperdoll__diff-route pt-num" data-user-text="">
            {diff.prevStageLabel} → {diff.currStageLabel}
          </span>
        )}
      </div>
      {stage.upgradedTargets.length > 0 && (
        <fieldset className="pd-fieldset" aria-label="本阶段换装快捷切签">
          <div className="paperdoll__diff-tabs">
            {stage.upgradedTargets.map((item) => {
              const active = selectedTarget === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  className={cx('paperdoll__diff-tab', active && 'is-active')}
                  aria-pressed={active}
                  onClick={() => onPickTarget(item.id)}
                >
                  <span lang="zh-CN">{item.label}</span>
                  <span
                    className="paperdoll__diff-tab-name"
                    lang={resolveLang(item.nameLang, locale)}
                    data-user-text=""
                  >
                    {item.name}
                    {item.id === 'skills' && stage.skills.removedMainSkills[0] !== undefined && (
                      <span className="paperdoll__diff-tab-del">
                        {' '}
                        −
                        <span lang={resolveLang(stage.skills.removedMainSkills[0].lang, locale)}>
                          {stage.skills.removedMainSkills[0].name}
                        </span>
                        {stage.skills.removedMainSkills.length > 1 && (
                          <span lang="zh-CN"> 等 {stage.skills.removedMainSkills.length} 组</span>
                        )}
                      </span>
                    )}
                  </span>
                </button>
              )
            })}
          </div>
        </fieldset>
      )}
      {diff !== null ? (
        <div className={cx('paperdoll__diff-grid', swapClass)}>
          <div className="paperdoll__diff-col">
            <h4 className="paperdoll__diff-col-title paperdoll__diff-col-title--del">
              替换 / 洗掉
            </h4>
            <ul className="paperdoll__diff-list">
              {diff.removed.length > 0 ? (
                diff.removed.map((line, idx) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: Diff 允许重复条目，序号区分每条
                  <li key={`del-${idx}`} className="is-del">
                    <DiffLineText line={line} locale={locale} />
                  </li>
                ))
              ) : (
                <li className="is-muted">无拆下项</li>
              )}
            </ul>
          </div>
          <div className="paperdoll__diff-col">
            <h4 className="paperdoll__diff-col-title paperdoll__diff-col-title--add">
              新增 / 升级
            </h4>
            <ul className="paperdoll__diff-list">
              {diff.added.length > 0 ? (
                diff.added.map((line, idx) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: Diff 允许重复条目，序号区分每条
                  <li key={`add-${idx}`} className="is-add">
                    <DiffLineText line={line} locale={locale} />
                  </li>
                ))
              ) : (
                <li className="is-muted">无新增项</li>
              )}
            </ul>
          </div>
        </div>
      ) : (
        <p className="paperdoll__diff-empty">
          {stage.stageIndex === 0
            ? '首阶段基线：选择后续阶段即可对比换装、词缀变动与天赋洗点。'
            : `阶段沿用：当前项在 ${stage.label} 与上一阶段一致，未发生变动。${
                stage.upgradedTargets.length > 0
                  ? '可点上方快捷切签或左侧熔金高亮槽查看本阶段改动。'
                  : ''
              }`}
        </p>
      )}
    </section>
  )
}

export function GearInspectorCard({
  stage,
  gear,
  locale,
  bilingual,
  headingRef,
  swapClass,
  onReview,
}: {
  stage: PaperdollStageView
  gear: PaperdollGearState
  locale: Locale
  bilingual: boolean
  headingRef: RefObject<HTMLHeadingElement | null>
  swapClass?: string | undefined
  onReview(fileId: string, source?: 'timeline' | 'inspector' | 'board'): void
}) {
  // .build 不声明非传奇装备稀有度：普通基底用普通锤纹铁框（.pt-relic），仅确认传奇用传奇铜橙框（.pt-relic--unique）
  const relicClass = cx(
    'paperdoll__card pt-relic',
    gear.slot !== null && gear.frameKind === 'unique' && 'pt-relic--unique',
    swapClass,
  )
  const rarityAttr =
    gear.slot === null ? 'empty' : gear.frameKind === 'unique' ? 'unique' : gear.frameKind

  const entry = gear.entry
  const rows = entry ? entry.rows.filter((row) => !(entry.entry.baseName && row.base)) : []
  const baseRow = entry?.rows[0]?.base === true ? entry.rows[0] : null
  const baseMissed =
    baseRow !== null && entry !== null && isMissedRow(baseRow, entry.entry.baseName)
  const uniqueMissed = gear.slot?.uniqueName !== null && gear.slot?.uniqueText === null

  const plateVariant =
    gear.slot === null ? 'normal' : gear.frameKind === 'unique' ? 'unique' : 'base'

  // 按可确认的结构化源字段生成纯英文文本（严禁拼接界面 DOM 文本或混入译名/备注，A5）
  const copySourceText = useMemo(() => {
    if (gear.slot === null) return ''
    const lines: string[] = []
    if (gear.slot.uniqueName) lines.push(gear.slot.uniqueName)
    if (gear.baseEn) lines.push(gear.baseEn)
    else if (gear.name?.en && !lines.includes(gear.name.en)) lines.push(gear.name.en)
    if (entry !== null) {
      for (const row of entry.rows) {
        if (row.kind !== 'mod') continue
        const en = spanText(row.en).trim()
        if (en !== '') lines.push(en)
      }
    }
    return lines.join('\n')
  }, [gear.slot, gear.baseEn, gear.name, entry])

  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const copyReqRef = useRef(0)

  // 切槽位、切阶段或英文源文本变化时立即作废旧异步剪贴板写入并重置反馈（A5）
  useEffect(() => {
    void stage.key
    void gear.key
    void copySourceText
    copyReqRef.current += 1
    setCopyState('idle')
  }, [stage.key, gear.key, copySourceText])

  const handleCopyEnglish = async () => {
    if (!copySourceText) return
    const reqId = ++copyReqRef.current
    setCopyState('idle')
    try {
      if (!navigator.clipboard?.writeText) {
        if (copyReqRef.current === reqId) setCopyState('failed')
        return
      }
      await navigator.clipboard.writeText(copySourceText)
      if (copyReqRef.current === reqId) setCopyState('copied')
    } catch {
      if (copyReqRef.current === reqId) setCopyState('failed')
    }
  }

  return (
    <article className={relicClass} data-rarity={rarityAttr}>
      <span
        className={cx(
          'vfx-relic-aura',
          gear.slot !== null && gear.frameKind === 'unique'
            ? 'vfx-relic-aura--unique'
            : 'vfx-relic-aura--base',
        )}
        aria-hidden="true"
      />
      <header className={cx('pt-nameplate', `pt-nameplate--${plateVariant}`, 'paperdoll__plate')}>
        <ItemPlateWing rarity={plateVariant} side="left" />
        <ItemPlateWing rarity={plateVariant} side="right" />
        <div className="paperdoll__plate-top">
          <h3 ref={headingRef} tabIndex={-1} className="pt-nameplate__name paperdoll__plate-name">
            <span lang={locale} data-user-text={locale === 'zh-TW' ? '' : undefined}>
              {gear.label}
            </span>
            <span lang="zh-CN"> · </span>
            {gear.name !== null ? (
              <span lang={gear.name.translated ? locale : 'en'} data-user-text="">
                {gear.name.zh}
              </span>
            ) : (
              <span lang="zh-CN">{gear.twoHandGhost ? '双手共占' : '未装配'}</span>
            )}
          </h3>
          {gear.name?.en !== null && gear.name?.en !== undefined && (
            <p className="pt-nameplate__en paperdoll__plate-en" lang="en">
              {gear.name.en}
            </p>
          )}
        </div>
        <div className="paperdoll__plate-meta pt-num">
          <span className="pt-inlaid-badge paperdoll__pill" data-user-text="">
            {stage.label}
          </span>
          {gear.slot !== null && gear.frameKind === 'unique' && (
            <span className="pt-inlaid-badge pt-inlaid-badge--t1 paperdoll__pill paperdoll__pill--unique">
              传奇
            </span>
          )}
          {gear.level !== null && (
            <span className="pt-inlaid-badge paperdoll__pill">适用等级 {gear.level}</span>
          )}
          {(gear.change === 'added' ||
            gear.change === 'changed' ||
            gear.change === 'modded' ||
            gear.removedFromPrev) && (
            <span className="pt-inlaid-badge pt-inlaid-badge--t1 paperdoll__pill paperdoll__pill--upgrade">
              {gear.removedFromPrev ? '本阶段拆下' : '本阶段更新'}
            </span>
          )}
          {gear.missCount > 0 && (
            <span className="pt-inlaid-badge paperdoll__pill paperdoll__pill--miss">
              <Icon name="warning" size={14} />含 {gear.missCount} 条待核对
            </span>
          )}
        </div>
      </header>
      <div className="pt-filigree-divider paperdoll__divider" aria-hidden="true">
        <span className="pt-filigree-divider__gem" />
      </div>
      <div className="paperdoll__card-body">
        {gear.slot === null ? (
          <p className="paperdoll__empty-slot">
            {gear.twoHandGhost && gear.removedFromPrev ? (
              <>
                本阶段副手已由主手双手武器「
                <span
                  lang={
                    stage.slots.get(gear.key === 'Offhand2#0' ? 'Weapon2#0' : 'Weapon1#0')?.name
                      ?.translated === false
                      ? 'en'
                      : locale
                  }
                  data-user-text=""
                >
                  {gear.ghostWeaponName ?? ''}
                </span>
                」占用；下方已列出上一阶段拆下的副手装备与词缀。
              </>
            ) : gear.removedFromPrev ? (
              '本阶段已空置该槽位；下方已列出上一阶段拆下的配置。'
            ) : (
              '本阶段未在该槽位配置装备。'
            )}
          </p>
        ) : (
          <>
            {(uniqueMissed || baseMissed) && (
              <div className="paperdoll__miss-banner" role="note">
                <Icon name="warning" size={15} />
                <span>
                  {uniqueMissed ? (
                    <>
                      传奇名「<span lang="en">{gear.slot.uniqueName}</span>
                      」未收录，导出时原样保留英文。
                    </>
                  ) : (
                    <>
                      基底名「<span lang="en">{gear.baseEn ?? ''}</span>
                      」未收录，导出时原样保留英文。
                    </>
                  )}
                </span>
              </div>
            )}
            {gear.slot.uniqueName !== null && baseRow !== null && (
              <p className="paperdoll__unique-base">
                基底：
                <span lang={baseMissed || baseRow.zh === null ? 'en' : locale} data-user-text="">
                  <MarkupText spans={baseMissed || baseRow.zh === null ? baseRow.en : baseRow.zh} />
                </span>
              </p>
            )}
            {rows.length > 0 ? (
              <ul className="paperdoll__mods">
                {rows.map((row) => {
                  const missed = entry !== null && isMissedRow(row, entry.entry.baseName)
                  const fallback = missed || row.zh === null || row.status === 'kept'
                  const enText = spanText(row.en)
                  return (
                    <li
                      key={`${entry?.entry.path ?? gear.key}-${row.index}`}
                      className={cx('paperdoll__mod', missed && 'is-miss')}
                    >
                      <div
                        className="paperdoll__mod-zh"
                        lang={fallback ? 'en' : locale}
                        data-user-text=""
                      >
                        {row.marker !== null && (
                          <span className="paperdoll__mod-num pt-num" lang="zh-CN">
                            {row.marker}.
                          </span>
                        )}
                        <MarkupText spans={fallback ? row.en : (row.zh ?? row.en)} />
                      </div>
                      {(bilingual || missed || row.kind === 'mod') && (
                        <div className="paperdoll__mod-en" lang="en">
                          {enText}
                          {missed && (
                            <span className="paperdoll__mod-miss-note" lang="zh-CN">
                              {' '}
                              · 未收录，导出时保留原文
                            </span>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="paperdoll__empty-slot">
                {gear.slot.uniqueName !== null
                  ? '该传奇条目未附带额外词缀备注；游戏内将按英文传奇名匹配。'
                  : '该槽位无额外词缀行。'}
              </p>
            )}
            <div className="paperdoll__card-foot">
              <div className="paperdoll__card-foot-left">
                <a
                  className="pt-btn pt-btn--gold pt-btn--sm"
                  href={COE_BETA}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  去 CoE 查看 ↗
                </a>
                {copySourceText !== '' && (
                  <button
                    type="button"
                    className="pt-btn pt-btn--sm"
                    onClick={() => void handleCopyEnglish()}
                  >
                    {copyState === 'copied'
                      ? '已复制'
                      : copyState === 'failed'
                        ? '复制失败'
                        : '复制英文'}
                  </button>
                )}
              </div>
              <button
                type="button"
                className="pt-btn pt-btn--sm"
                data-review-file-id={stage.file.id}
                data-review-source="inspector"
                onClick={() => onReview(stage.file.id, 'inspector')}
              >
                展开整份文件核对
              </button>
            </div>
          </>
        )}
      </div>
    </article>
  )
}

export function EntryInspectorCard({
  kind,
  stage,
  fields,
  locale,
  bilingual,
  headingRef,
  swapClass,
}: {
  kind: 'skills' | 'passives' | 'description'
  stage: PaperdollStageView
  fields: ReadonlyMap<string, FieldWithRows>
  locale: Locale
  bilingual: boolean
  headingRef: RefObject<HTMLHeadingElement | null>
  swapClass?: string | undefined
}) {
  if (kind === 'skills') {
    return (
      <article className={cx('paperdoll__card pt-relic', swapClass)} data-rarity="gem">
        <span className="vfx-relic-aura vfx-relic-aura--gem" aria-hidden="true" />
        <header className="pt-nameplate pt-nameplate--gem paperdoll__plate">
          <ItemPlateWing rarity="gem" side="left" />
          <ItemPlateWing rarity="gem" side="right" />
          <h3 ref={headingRef} tabIndex={-1} className="pt-nameplate__name paperdoll__plate-name">
            核心技能连法 · <span data-user-text="">{stage.label}</span>
          </h3>
          <div className="paperdoll__plate-meta pt-num">
            <span className="pt-inlaid-badge paperdoll__pill">
              共 {stage.skills.items.length} 组
            </span>
            {stage.skills.upgraded && (
              <span className="pt-inlaid-badge pt-inlaid-badge--t1 paperdoll__pill paperdoll__pill--upgrade">
                本阶段变动
              </span>
            )}
            {stage.skills.missCount > 0 && (
              <span className="pt-inlaid-badge paperdoll__pill paperdoll__pill--miss">
                <Icon name="warning" size={14} />含 {stage.skills.missCount} 条待核对
              </span>
            )}
          </div>
        </header>
        <div className="pt-filigree-divider paperdoll__divider" aria-hidden="true">
          <span className="pt-filigree-divider__gem" />
        </div>
        <div className="paperdoll__card-body paperdoll__skill-list">
          {stage.skills.items.length === 0 ? (
            <p className="paperdoll__empty-slot">本阶段未配置技能宝石。</p>
          ) : (
            stage.skills.items.map((item) => (
              <SkillCard
                key={`${stage.key}-skill-${item.index}`}
                skill={item.skill}
                index={item.index}
                supportIndices={item.supportIndices}
                fields={fields}
                level={item.level}
                locale={locale}
                bilingual={bilingual}
                view="compare"
              />
            ))
          )}
          {stage.skills.inactiveSupports.length > 0 && (
            <div className="paperdoll__inactive-supports">
              <div className="paperdoll__passive-note-head" lang="zh-CN">
                未生效辅助（适用等级与主技能不重叠，仅保留原文核对）
              </div>
              {stage.skills.inactiveSupports.map((ref) => {
                const note = fields.get(
                  `skills[${ref.skillIndex}].support_skills[${ref.supportIndex}].additional_text`,
                )
                return (
                  <div
                    key={`inactive-${ref.skillIndex}-${ref.supportIndex}`}
                    className="paperdoll__passive-note"
                  >
                    <div className="paperdoll__inactive-head">
                      <span lang={ref.skill.text === null ? 'en' : locale} data-user-text="">
                        {displayName(ref.skill)}
                      </span>
                      <span lang="zh-CN"> · </span>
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
        </div>
      </article>
    )
  }

  if (kind === 'passives') {
    return (
      <article className={cx('paperdoll__card pt-relic', swapClass)} data-rarity="passive">
        <span className="vfx-relic-aura vfx-relic-aura--rare" aria-hidden="true" />
        <header className="pt-nameplate pt-nameplate--base paperdoll__plate">
          <ItemPlateWing rarity="passive" side="left" />
          <ItemPlateWing rarity="passive" side="right" />
          <h3 ref={headingRef} tabIndex={-1} className="pt-nameplate__name paperdoll__plate-name">
            天赋树构成 · <span data-user-text="">{stage.label}</span>
          </h3>
          <div className="paperdoll__plate-meta pt-num">
            <span className="pt-inlaid-badge paperdoll__pill">
              共 {stage.passives.total} 点
              {stage.passives.delta !== null && stage.passives.delta !== 0
                ? passiveDelta(stage.passives.delta)
                : ''}
            </span>
            {stage.passives.upgraded && (
              <span className="pt-inlaid-badge pt-inlaid-badge--t1 paperdoll__pill paperdoll__pill--upgrade">
                本阶段洗点/加点
              </span>
            )}
            {stage.passives.missCount > 0 && (
              <span className="pt-inlaid-badge paperdoll__pill paperdoll__pill--miss">
                <Icon name="warning" size={14} />含 {stage.passives.missCount} 条待核对
              </span>
            )}
          </div>
        </header>
        <div className="pt-filigree-divider paperdoll__divider" aria-hidden="true">
          <span className="pt-filigree-divider__gem" />
        </div>
        <div className="paperdoll__card-body">
          {stage.passives.summary.length === 0 ? (
            <p className="paperdoll__empty-slot">本阶段未记录天赋节点。</p>
          ) : (
            <ul className="paperdoll__passive-list">
              {stage.passives.summary.map(({ name, weaponSet, count }) => (
                <li key={`${displayName(name)}@ws:${weaponSet}`}>
                  <span>
                    <span lang={name.text === null ? 'en' : locale} data-user-text="">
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
          )}
          {[...stage.passives.items]
            .sort((a, b) => a.weaponSet - b.weaponSet || a.index - b.index)
            .map(({ passive, index, weaponSet }) => {
              const note = fields.get(`passives[${index}].additional_text`)
              if (note === undefined || note.rows.length === 0) return null
              return (
                <div key={`pnote-${index}`} className="paperdoll__passive-note">
                  <div className="paperdoll__passive-note-head">
                    <span lang={passive.text === null ? 'en' : locale} data-user-text="">
                      {displayName(passive)}
                    </span>
                    {weaponSet > 0 && (
                      <span className="paperdoll__ws-tag" lang="zh-CN">
                        {' '}
                        武器组 {weaponSet}
                      </span>
                    )}
                  </div>
                  <PairTable
                    path={note.entry.path}
                    rows={note.rows}
                    locale={locale}
                    baseName={false}
                    bilingual={bilingual}
                    view="compare"
                  />
                </div>
              )
            })}
        </div>
      </article>
    )
  }

  return (
    <article className={cx('paperdoll__card pt-relic', swapClass)} data-rarity="note">
      <span className="vfx-relic-aura vfx-relic-aura--base" aria-hidden="true" />
      <header className="pt-nameplate pt-nameplate--normal paperdoll__plate">
        <ItemPlateWing rarity="normal" side="left" />
        <ItemPlateWing rarity="normal" side="right" />
        <h3 ref={headingRef} tabIndex={-1} className="pt-nameplate__name paperdoll__plate-name">
          构筑说明 · <span data-user-text="">{stage.label}</span>
        </h3>
        <div className="paperdoll__plate-meta pt-num">
          {stage.description.missCount > 0 && (
            <span className="pt-inlaid-badge paperdoll__pill paperdoll__pill--miss">
              <Icon name="warning" size={14} />含 {stage.description.missCount} 条待核对
            </span>
          )}
        </div>
      </header>
      <div className="pt-filigree-divider paperdoll__divider" aria-hidden="true">
        <span className="pt-filigree-divider__gem" />
      </div>
      <div className="paperdoll__card-body">
        {stage.description.entry !== null ? (
          <PairTable
            path={stage.description.entry.entry.path}
            rows={stage.description.entry.rows}
            locale={locale}
            baseName={false}
            bilingual={bilingual}
            view="compare"
          />
        ) : (
          <p className="paperdoll__empty-slot">本阶段无构筑说明。</p>
        )}
      </div>
    </article>
  )
}
