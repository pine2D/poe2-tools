// 首页核心体验：黑曜装备检视与预兆透视台（DESIGN §6.1）。
// - 左翼（6.4fr）：Tier 1 锤纹稀有度装备圣物卡（PoE2 Alt 合一鉴装 + 秒伤 + 符文孔 + 前后缀槽 + 双值 Roll 条 + 原位消歧）
// - 右翼（5.6fr）：3D 通货槽（混沌/崇高/剥离/神圣/破裂）+ 预兆开关 + 暗石读数槽 + 诚实 CoE 移交区
// - 零摩擦输入：全页 Ctrl+V 自动识别装备或官方 .build（不劫持输入框/文本域），另提供可折叠手工粘贴抽屉。
import type { DictBundle } from '@poe2-tools/build-core'
import {
  type CSSProperties,
  type ReactElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Icon } from '../../shared/components/Icon'
import { Motif } from '../../shared/components/Motif'
import { TorchLayer } from '../../shared/vfx/TorchLayer'
import {
  classifyPastedText,
  isEditableTarget,
  type PastedClassification,
  saveBuildHandoff,
} from './clipboard'
import {
  type AltarAffixView,
  type AltarExtraLineView,
  type AltarItemView,
  evaluateCurrencyLens,
  inspectAltarItem,
  itemDictionaryFromBundle,
  localizePropertyLine,
  type OmenId,
  type OrbId,
  orbEligibilityHint,
} from './inspect'
import {
  ALTAR_ORBS,
  FractureSealIcon,
  ItemPlateWing,
  KeepLockIcon,
  OrbGlyph,
  RuneSocketGlyph,
} from './orbs'
import { ALTAR_PRESETS, type AltarPreset, DEFAULT_PRESET_ID } from './presets'

export interface ItemAltarProps {
  bundle: DictBundle | null
  dictStatus: 'loading' | 'ready' | 'error'
  twBundle?: DictBundle | null | undefined
  twDictStatus?: 'idle' | 'loading' | 'ready' | 'error' | undefined
  onRetryDict?: (() => void) | undefined
  onRequestTwDict?: (() => void) | undefined
  onRetryTwDict?: (() => void) | undefined
  onNavigateBuild?: ((href: string) => void) | undefined
}

const STATE_LABELS: Record<'crafted' | 'desecrated' | 'fractured', string> = {
  fractured: '破裂锁定',
  crafted: '工艺',
  desecrated: '亵渎',
}

const LOCALE_LABELS: Record<AltarItemView['locale'], string> = {
  'zh-CN': '国服简体',
  'zh-TW': '台服繁體',
  en: '英文原文',
}

const MAX_CLIPBOARD_FILE_BYTES = 10 * 1024 * 1024

function defaultPreset(): AltarPreset {
  return ALTAR_PRESETS[0] as AltarPreset
}

function firstMutablePrefixKey(view: AltarItemView): string | null {
  return view.prefixes.find((p) => !p.states.includes('fractured'))?.key ?? null
}

function rarityFrameClass(rarity: AltarItemView['rarity']): string {
  if (rarity === 'rare') return 'pt-relic pt-relic--rare'
  if (rarity === 'magic') return 'pt-relic pt-relic--magic'
  if (rarity === 'unique') return 'pt-relic pt-relic--unique'
  return 'pt-relic'
}

function renderSlotPips(filled: number, max: number, highlightOpen: boolean): ReactElement[] {
  const count = Math.max(filled, max)
  const items: ReactElement[] = []
  for (let i = 0; i < count; i += 1) {
    const cls =
      i < filled
        ? 'altar-pip altar-pip--filled'
        : highlightOpen
          ? 'altar-pip altar-pip--target'
          : 'altar-pip'
    items.push(<span key={i} className={cls} aria-hidden="true" />)
  }
  return items
}

function isReadableClipboardFile(file: File): boolean {
  if (file.size === 0 || file.size > MAX_CLIPBOARD_FILE_BYTES) return false
  if (/\.(?:build|json|txt)$/i.test(file.name)) return true
  return file.type === 'application/json' || file.type.startsWith('text/')
}

const SOCKET_SLOTS = ['s1', 's2', 's3', 's4', 's5', 's6'] as const

export function ItemAltar({
  bundle,
  dictStatus,
  twBundle = null,
  twDictStatus = 'idle',
  onRetryDict,
  onRequestTwDict,
  onRetryTwDict,
  onNavigateBuild,
}: ItemAltarProps): ReactElement {
  const omenGroupName = useId()
  const confirmId = useId()
  const [activePresetId, setActivePresetId] = useState<AltarPreset['id'] | 'custom'>(
    DEFAULT_PRESET_ID,
  )
  const [rawText, setRawText] = useState<string>(() => defaultPreset().text)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerText, setDrawerText] = useState('')
  const [pasteNotice, setPasteNotice] = useState<string | null>(null)
  const [selections, setSelections] = useState<Record<number, string>>({})
  const [activeOrb, setActiveOrb] = useState<OrbId>('chaos')
  const [removeOmen, setRemoveOmen] = useState<OmenId>('none')
  const [exaltOmen, setExaltOmen] = useState<OmenId>('none')
  const [keptAffixes, setKeptAffixes] = useState<ReadonlySet<string>>(() => new Set())
  const [autoLockedPreset, setAutoLockedPreset] = useState<boolean>(true)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [buildConfirmChecked, setBuildConfirmChecked] = useState(false)
  const [handoffError, setHandoffError] = useState<string | null>(null)
  const [slamSeq, setSlamSeq] = useState(0)
  const [readoutSwapSeq, setReadoutSwapSeq] = useState(0)
  const [itemLoadSeq, setItemLoadSeq] = useState(0)

  const activeOmen: OmenId = activeOrb === 'exalt' ? exaltOmen : removeOmen
  const setOmenForOrb = (orb: OrbId, id: OmenId) => {
    if (orb === 'exalt') setExaltOmen(id)
    else setRemoveOmen(id)
  }

  const copyReqRef = useRef(0)
  const filePasteRef = useRef(0)
  const omenRadioRefs = useRef<Partial<Record<OmenId, HTMLInputElement | null>>>({})
  const prevExportTextRef = useRef<string | null>(null)

  const dictionary = useMemo(() => itemDictionaryFromBundle(bundle), [bundle])
  const twDictionary = useMemo(
    () => (twBundle ? itemDictionaryFromBundle(twBundle) : null),
    [twBundle],
  )
  const classification: PastedClassification = useMemo(() => classifyPastedText(rawText), [rawText])
  const looksLikeTwItem = useMemo(
    () =>
      classification.kind === 'item' &&
      /^(?:物品種類|物品類型|物品等級|稀有度\s*[:：]\s*(?:傳奇|傳說))/m.test(
        classification.rawText,
      ),
    [classification],
  )

  useEffect(() => {
    if (looksLikeTwItem && twDictStatus === 'idle') {
      onRequestTwDict?.()
    }
  }, [looksLikeTwItem, twDictStatus, onRequestTwDict])

  const inspected = useMemo(() => {
    if (classification.kind !== 'item') return null
    const activeDict = looksLikeTwItem && twDictionary !== null ? twDictionary : dictionary
    return inspectAltarItem(classification.rawText, activeDict, selections)
  }, [classification, looksLikeTwItem, twDictionary, dictionary, selections])

  const itemView = inspected?.ok ? inspected.view : null
  const isTwItem = looksLikeTwItem || itemView?.locale === 'zh-TW'

  useEffect(() => {
    if (isTwItem && twDictStatus === 'idle') {
      onRequestTwDict?.()
    }
  }, [isTwItem, twDictStatus, onRequestTwDict])

  const triggerOrbFeedback = (nextOrb: OrbId, nextOmen: OmenId) => {
    setReadoutSwapSeq((n) => n + 1)
    if (itemView !== null) {
      const nextLens = evaluateCurrencyLens(nextOrb, nextOmen, itemView, keptAffixes)
      if (nextLens.operable) setSlamSeq((n) => n + 1)
    }
  }

  const applyRecommendedOmen = (id: 'prefix' | 'suffix') => {
    setOmenForOrb(activeOrb, id)
    triggerOrbFeedback(activeOrb, id)
    // 推荐按钮随预警转为“安全保底”后卸载，立刻将键盘焦点交回刚选中的原生预兆单选框（A1）
    requestAnimationFrame(() => {
      omenRadioRefs.current[id]?.focus()
    })
  }
  const currentExportText = itemView?.exportText ?? null

  // 任何装备或消歧切换导致导出英文变化时，在提交阶段同步作废旧剪贴板请求并重置复制提示，
  // 避免异步 passive effect 滞后冲刷、误杀用户在词典就绪瞬间触发的新复制请求
  useLayoutEffect(() => {
    if (prevExportTextRef.current === currentExportText) return
    prevExportTextRef.current = currentExportText
    copyReqRef.current += 1
    setCopyState('idle')
  }, [currentExportText])

  // 默认双弦弓示例预锁一条未破裂前缀，让玩家一眼看到“想保词缀预警 + 预兆规避”的核心价值
  useEffect(() => {
    if (!autoLockedPreset || activePresetId !== 'bow' || itemView === null) return
    const key = firstMutablePrefixKey(itemView)
    if (key) setKeptAffixes(new Set([key]))
    setAutoLockedPreset(false)
  }, [autoLockedPreset, activePresetId, itemView])

  const applyPastedText = useCallback((text: string, source: 'clipboard' | 'drawer' | 'file') => {
    const trimmed = text.trim()
    if (!trimmed) return
    copyReqRef.current += 1
    if (source !== 'file') filePasteRef.current += 1
    setActivePresetId('custom')
    setRawText(trimmed)
    setItemLoadSeq((n) => n + 1)
    setSlamSeq(0)
    setReadoutSwapSeq(0)
    setRemoveOmen('none')
    setExaltOmen('none')
    setSelections({})
    setKeptAffixes(new Set())
    setAutoLockedPreset(false)
    setCopyState('idle')
    setBuildConfirmChecked(false)
    setHandoffError(null)
    setPasteNotice(
      source === 'file'
        ? '已读取剪贴板文件并实时解析。'
        : source === 'clipboard'
          ? '已读取剪贴板内容并实时解析。'
          : '已解析粘贴内容。',
    )
  }, [])

  // 全局 Ctrl+V 零摩擦监听：绝不劫持处于焦点中的输入框、文本域、下拉框或富文本编辑区
  useEffect(() => {
    const onWindowPaste = (event: ClipboardEvent) => {
      if (isEditableTarget(event.target)) return
      const text = event.clipboardData?.getData('text/plain') ?? ''
      if (text.trim()) {
        event.preventDefault()
        filePasteRef.current += 1
        applyPastedText(text, 'clipboard')
        return
      }
      const files = event.clipboardData?.files
      if (!files || files.length === 0) return
      const candidate = [...files].find(isReadableClipboardFile)
      if (!candidate) return
      event.preventDefault()
      const token = ++filePasteRef.current
      void candidate.text().then(
        (content) => {
          if (filePasteRef.current !== token) return
          applyPastedText(content, 'file')
        },
        () => {
          if (filePasteRef.current !== token) return
          setPasteNotice('无法读取剪贴板中的文件，请打开手动粘贴框或直接拖入构筑页。')
        },
      )
    }
    window.addEventListener('paste', onWindowPaste)
    return () => {
      filePasteRef.current += 1
      window.removeEventListener('paste', onWindowPaste)
    }
  }, [applyPastedText])

  const selectPreset = (preset: AltarPreset) => {
    copyReqRef.current += 1
    filePasteRef.current += 1
    setActivePresetId(preset.id)
    setRawText(preset.text)
    setItemLoadSeq((n) => n + 1)
    setSlamSeq(0)
    setReadoutSwapSeq(0)
    setRemoveOmen('none')
    setExaltOmen('none')
    setSelections({})
    setKeptAffixes(new Set())
    setAutoLockedPreset(preset.id === 'bow')
    setPasteNotice(null)
    setCopyState('idle')
    setBuildConfirmChecked(false)
    setHandoffError(null)
  }

  const toggleKeep = (key: string) => {
    setKeptAffixes((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const pickCandidate = (line: number, candidateId: string) => {
    copyReqRef.current += 1
    setSelections((prev) => ({ ...prev, [line]: candidateId }))
    setCopyState('idle')
  }

  const handleCopyEnglish = async (text: string) => {
    const reqId = ++copyReqRef.current
    setCopyState('idle')
    try {
      if (!navigator.clipboard?.writeText) {
        if (copyReqRef.current === reqId) setCopyState('failed')
        return
      }
      await navigator.clipboard.writeText(text)
      if (copyReqRef.current === reqId) setCopyState('copied')
    } catch {
      if (copyReqRef.current === reqId) setCopyState('failed')
    }
  }

  const handleJumpBuild = (buildRaw: string, buildName: string) => {
    const saved = saveBuildHandoff(buildRaw, buildName)
    if (!saved) {
      setHandoffError(
        '无法暂存此构筑以自动带入（体积超出浏览器临时存储上限或存储受限）。已留在当前页，请前往构筑汉化页直接拖入或粘贴文件。',
      )
      return
    }
    setHandoffError(null)
    if (onNavigateBuild) onNavigateBuild('/build/')
    else window.location.assign('/build/')
  }

  const lens = useMemo(() => {
    if (itemView === null) return null
    return evaluateCurrencyLens(activeOrb, activeOmen, itemView, keptAffixes)
  }, [activeOrb, activeOmen, itemView, keptAffixes])

  const renderExtraGroup = (title: string, list: readonly AltarExtraLineView[]) => {
    if (list.length === 0) return null
    return (
      <div className="altar-group">
        <div className="altar-group__head">
          <span>{title}</span>
          <span className="pt-num">{list.length} 条</span>
        </div>
        <ul className="altar-affix-list">
          {list.map((entry) => (
            <li
              key={entry.line}
              className={entry.english === null ? 'altar-affix altar-affix--issue' : 'altar-affix'}
            >
              <span className="altar-affix__diamond" aria-hidden="true">
                ◆
              </span>
              <div className="altar-affix__main">
                <div className="altar-stat">
                  <div className="altar-stat__raw">{entry.raw}</div>
                  {entry.candidates.length > 1 ? (
                    <fieldset className="altar-disambig">
                      <legend className="altar-disambig__hint">
                        存在 {entry.candidates.length} 个英文候选，请直接点选：
                      </legend>
                      <div className="altar-disambig__btns">
                        {entry.candidates.map((cand) => {
                          const picked =
                            selections[entry.line] === cand.id || entry.english === cand.english
                          return (
                            <button
                              key={cand.id}
                              type="button"
                              className={
                                picked
                                  ? 'pt-btn pt-btn--xs altar-cand altar-cand--picked'
                                  : 'pt-btn pt-btn--xs altar-cand'
                              }
                              aria-pressed={picked}
                              onClick={() => pickCandidate(entry.line, cand.id)}
                            >
                              <span lang="en">{cand.english}</span>
                            </button>
                          )
                        })}
                      </div>
                    </fieldset>
                  ) : entry.english ? (
                    entry.english !== entry.raw && (
                      <div className="altar-stat__en" lang="en">
                        {entry.english}
                      </div>
                    )
                  ) : (
                    <div className="altar-stat__miss">词典未收录，英文导出将保留原文</div>
                  )}
                </div>
              </div>
              <div className="altar-affix__badges" />
            </li>
          ))}
        </ul>
      </div>
    )
  }

  let rollStagger = 0
  const renderAffixGroup = (title: string, list: readonly AltarAffixView[], lockable: boolean) => {
    if (list.length === 0) return null
    const isEnglishInput = itemView?.locale === 'en'
    return (
      <div className="altar-group">
        <div className="altar-group__head">
          <span>{title}</span>
          <span className="pt-num">{list.length} 组</span>
        </div>
        <ul className="altar-affix-list">
          {list.map((af) => {
            const isFractured = af.states.includes('fractured')
            const kept = lockable && !isFractured && keptAffixes.has(af.key)
            const hasIssue = af.stats.some((s) => s.english === null)
            const eff = lens?.rowEffects.get(af.key)
            const rowClasses = [
              'altar-affix',
              isFractured ? 'altar-affix--fractured' : '',
              kept ? 'altar-affix--kept' : '',
              hasIssue ? 'altar-affix--issue' : '',
              eff ? `altar-affix--${eff.tone}` : '',
            ]
              .filter(Boolean)
              .join(' ')

            return (
              <li key={af.key} className={rowClasses}>
                {eff && slamSeq > 0 && (
                  <span
                    key={`sweep-${slamSeq}`}
                    className={`vfx-affix-sweep vfx-affix-sweep--${eff.tone}`}
                    aria-hidden="true"
                  >
                    <span className="vfx-affix-sweep__beam" />
                  </span>
                )}
                {lockable ? (
                  isFractured ? (
                    <span
                      className="altar-fracture-seal"
                      title="破裂词缀永久锁定，免疫混沌与剥离重洗"
                      aria-hidden="true"
                    >
                      <FractureSealIcon />
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="altar-keep"
                      aria-pressed={kept}
                      aria-label={
                        kept
                          ? `取消想保住：${af.stats[0]?.chinese ?? af.stats[0]?.raw ?? '该词缀'}`
                          : `标记想保住：${af.stats[0]?.chinese ?? af.stats[0]?.raw ?? '该词缀'}`
                      }
                      title={kept ? '取消想保住标记' : '标记为想保住的词缀'}
                      onClick={() => toggleKeep(af.key)}
                    >
                      <KeepLockIcon locked={kept} />
                    </button>
                  )
                ) : (
                  <span className="altar-affix__diamond" aria-hidden="true">
                    ◆
                  </span>
                )}
                <div className="altar-affix__main">
                  {af.stats.map((stat) => {
                    const rawPrimary = isEnglishInput ? (stat.chinese ?? stat.raw) : stat.raw
                    // 已有“破裂锁定”徽章时，仅在中文展示行剥离冗余的英文 (fractured) 后缀；不改动底层原文与英文导出
                    const primaryText = af.states.includes('fractured')
                      ? rawPrimary.replace(/\s*\(fractured\)\s*$/i, '')
                      : rawPrimary
                    const primaryLang = isEnglishInput && stat.chinese === null ? 'en' : undefined
                    return (
                      <div key={stat.line} className="altar-stat">
                        <div className="altar-stat__raw" lang={primaryLang}>
                          {primaryText}
                        </div>
                        {stat.candidates.length > 1 ? (
                          <fieldset className="altar-disambig">
                            <legend className="altar-disambig__hint">
                              存在 {stat.candidates.length} 个英文候选，请直接点选：
                            </legend>
                            <div className="altar-disambig__btns">
                              {stat.candidates.map((cand) => {
                                const picked =
                                  selections[stat.line] === cand.id || stat.english === cand.english
                                return (
                                  <button
                                    key={cand.id}
                                    type="button"
                                    className={
                                      picked
                                        ? 'pt-btn pt-btn--xs altar-cand altar-cand--picked'
                                        : 'pt-btn pt-btn--xs altar-cand'
                                    }
                                    aria-pressed={picked}
                                    onClick={() => pickCandidate(stat.line, cand.id)}
                                  >
                                    <span lang="en">{cand.english}</span>
                                  </button>
                                )
                              })}
                            </div>
                          </fieldset>
                        ) : isEnglishInput ? (
                          stat.chinese !== null ? (
                            <div className="altar-stat__en" lang="en">
                              {stat.english ?? stat.raw}
                            </div>
                          ) : (
                            <div className="altar-stat__miss">暂无国服词缀译文，已保留英文原文</div>
                          )
                        ) : stat.english ? (
                          <div className="altar-stat__en" lang="en">
                            {stat.english}
                          </div>
                        ) : (
                          <div className="altar-stat__miss">词典未收录，英文导出将保留原文</div>
                        )}
                        {stat.rollSummaries.map((rollSummary) => {
                          const rollIdx = Math.min(rollStagger, 6)
                          if (rollSummary.pct !== null) rollStagger += 1
                          return (
                            <div
                              key={`${stat.line}:${rollSummary.label}`}
                              className={
                                rollSummary.pct === null
                                  ? 'altar-roll altar-roll--fixed pt-num'
                                  : 'altar-roll pt-num'
                              }
                            >
                              <span className="altar-roll__label">{rollSummary.label}</span>
                              {rollSummary.pct !== null && (
                                <>
                                  <span className="altar-roll__track" aria-hidden="true">
                                    <span
                                      key={`${itemLoadSeq}:${stat.line}:${rollSummary.label}`}
                                      className="altar-roll__fill vfx-roll-animate"
                                      style={
                                        {
                                          '--roll-scale': String(rollSummary.pct / 100),
                                          '--roll-idx': String(rollIdx),
                                        } as CSSProperties
                                      }
                                    />
                                  </span>
                                  <strong
                                    className={
                                      rollSummary.pct >= 80
                                        ? 'altar-roll__pct altar-roll__pct--high'
                                        : 'altar-roll__pct'
                                    }
                                  >
                                    {rollSummary.pct}%
                                  </strong>
                                </>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )
                  })}
                </div>
                <div className="altar-affix__badges">
                  {af.tier !== null && (
                    <span
                      className={
                        af.tier === 1
                          ? 'pt-inlaid-badge pt-inlaid-badge--t1 pt-num'
                          : 'pt-inlaid-badge pt-num'
                      }
                    >
                      T{af.tier}
                    </span>
                  )}
                  {af.states.map((st) => (
                    <span key={st} className={`altar-badge altar-badge--${st}`}>
                      {STATE_LABELS[st]}
                    </span>
                  ))}
                  {eff && !(isFractured && eff.tag === '破裂免疫') && (
                    <span className={`altar-badge altar-badge--${eff.tone}`}>{eff.tag}</span>
                  )}
                  {kept && <span className="altar-badge altar-badge--kept">想保住</span>}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    )
  }

  const omenPrefixLabel = activeOrb === 'exalt' ? '仅新增前缀' : '仅移除前缀'
  const omenSuffixLabel = activeOrb === 'exalt' ? '仅新增后缀' : '仅移除后缀'

  const recoilClass =
    slamSeq > 0 ? (slamSeq % 2 === 1 ? 'vfx-card-recoil--a' : 'vfx-card-recoil--b') : ''
  const itemSwapClass =
    itemLoadSeq > 0 ? (itemLoadSeq % 2 === 1 ? 'vfx-swap--a' : 'vfx-swap--b') : ''
  const readoutSwapClass =
    readoutSwapSeq > 0 ? (readoutSwapSeq % 2 === 1 ? 'vfx-swap--a' : 'vfx-swap--b') : undefined

  return (
    <section className="pt-altar altar" data-vfx-torch="" aria-labelledby="altar-title">
      <TorchLayer />
      <div className="altar__toolbar">
        <div className="altar__label">
          <Motif symbol="gem" className="pt-attr-ext" />
          <h2 id="altar-title" className="altar__title">
            黑曜装备检视与预兆透视台
          </h2>
          {pasteNotice && (
            <span className="altar__notice" role="status" aria-live="polite">
              {pasteNotice}
            </span>
          )}
        </div>
        <fieldset className="altar__presets">
          <legend className="visually-hidden">内置自造示例</legend>
          {ALTAR_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="altar__preset-btn"
              aria-pressed={activePresetId === preset.id}
              onClick={() => selectPreset(preset)}
            >
              {preset.label}
            </button>
          ))}
        </fieldset>
      </div>

      <div className="altar__paste-bar">
        <span className="altar__paste-hint">
          <span className="altar__paste-hint-kbd">
            全页任意处直接按 <strong>Ctrl+V</strong> 贴入游戏内 <strong>Ctrl+Alt+C</strong> 装备（或{' '}
            <code className="home-code">.build</code>），即刻算 DPS 与通货预兆风险
          </span>
          <span className="altar__paste-hint-touch">
            粘贴装备文本或 <code className="home-code">.build</code> 即刻算 DPS 与通货预兆风险
          </span>
        </span>
        <button
          type="button"
          className="pt-btn pt-btn--sm altar__paste-toggle"
          aria-expanded={drawerOpen}
          aria-controls={drawerOpen ? 'altar-paste-drawer' : undefined}
          onClick={() => setDrawerOpen((open) => !open)}
        >
          {drawerOpen ? '收起粘贴框' : '手动粘贴'}
        </button>
      </div>

      {dictStatus === 'error' && (
        <div className="altar-banner altar-banner--warn" role="status">
          <span>词典加载失败，当前仅作基础结构解析。</span>
          {onRetryDict && (
            <button type="button" className="pt-btn pt-btn--xs" onClick={onRetryDict}>
              重试加载词典
            </button>
          )}
        </div>
      )}

      {isTwItem && twDictStatus === 'loading' && (
        <div className="altar-banner" role="status">
          <span>检测到台服繁體装备，正在按需载入台服词典…</span>
        </div>
      )}

      {isTwItem && twDictStatus === 'error' && (
        <div className="altar-banner altar-banner--warn" role="status">
          <span>台服繁體词典加载失败，部分繁體基底与词缀可能无法映射英文。</span>
          {onRetryTwDict && (
            <button type="button" className="pt-btn pt-btn--xs" onClick={onRetryTwDict}>
              重试加载台服词典
            </button>
          )}
        </div>
      )}

      {drawerOpen && (
        <div id="altar-paste-drawer" className="pt-forge-card altar-drawer vfx-drawer-enter">
          <label className="altar-drawer__label" htmlFor="altar-manual-textarea">
            粘贴游戏内按 Ctrl+Alt+C 复制的装备文本，或官方 .build JSON：
          </label>
          <textarea
            id="altar-manual-textarea"
            className="pt-textarea altar-drawer__textarea"
            rows={6}
            value={drawerText}
            placeholder="物品类别: 弓&#10;稀有度: 稀有&#10;..."
            onChange={(event) => setDrawerText(event.target.value)}
          />
          <div className="altar-drawer__actions">
            <button
              type="button"
              className="pt-btn pt-btn--gold pt-btn--sm"
              disabled={!drawerText.trim()}
              onClick={() => {
                applyPastedText(drawerText, 'drawer')
                setDrawerOpen(false)
              }}
            >
              立即解析
            </button>
            <button
              type="button"
              className="pt-btn pt-btn--quiet pt-btn--sm"
              onClick={() => setDrawerText('')}
            >
              清空
            </button>
          </div>
        </div>
      )}

      {classification.kind === 'build' && (
        <section
          className="pt-forge-well altar-build-handoff vfx-panel-enter"
          aria-label="构筑文件分流"
        >
          <div className="altar-build-handoff__head">
            <strong className="pt-subhead altar-build-handoff__title" data-user-text="">
              {classification.name}
            </strong>
            {classification.confidence === 'confirmed' ? (
              <span className="altar-badge altar-badge--ok">官方 .build 构筑</span>
            ) : classification.confidence === 'minimal' ? (
              <span className="altar-badge altar-badge--ok">纯标题 .build 构筑</span>
            ) : (
              <span className="altar-badge altar-badge--fractured">疑似普通 JSON 配置</span>
            )}
          </div>
          {classification.confidence === 'ambiguous' ? (
            <>
              <p className="altar-build-handoff__meta">
                仅匹配到 name 与非构筑字段（{classification.unknownKeys.slice(0, 4).join('、')}
                {classification.unknownKeys.length > 4 ? ' 等' : ''}
                ），未检测到 passives、skills、inventory_slots 等 PoE2
                构筑字段。请确认这确实是你要导入的 .build 文件后再移交。
              </p>
              <label className="altar-confirm" htmlFor={confirmId}>
                <input
                  id={confirmId}
                  type="checkbox"
                  checked={buildConfirmChecked}
                  onChange={(event) => setBuildConfirmChecked(event.target.checked)}
                />
                <span>我确认这是 PoE2 .build 文件，继续前往构筑汉化</span>
              </label>
            </>
          ) : (
            <p className="altar-build-handoff__meta pt-num">
              已识别构筑标题与结构：装备槽 {classification.slotCount} 项 · 技能{' '}
              {classification.skillCount} 组 · 天赋 {classification.passiveCount} 项
              {classification.slotCount === 0 ? '（无装备槽构筑同样支持完整汉化与导出）' : ''}。
            </p>
          )}
          <div className="altar-build-handoff__actions">
            <button
              type="button"
              className="pt-btn pt-btn--primary"
              disabled={classification.confidence === 'ambiguous' && !buildConfirmChecked}
              onClick={() => handleJumpBuild(classification.rawText, classification.name)}
            >
              带着此构筑前往构筑汉化
              <Icon name="arrow-right" />
            </button>
            <button type="button" className="pt-btn" onClick={() => selectPreset(defaultPreset())}>
              返回装备示例
            </button>
          </div>
          {handoffError && (
            <div className="altar-alert altar-alert--blocked altar-handoff-err" role="alert">
              <p>{handoffError}</p>
              <a className="pt-btn pt-btn--sm" href="/build/">
                打开构筑汉化页手动导入
                <Icon name="arrow-right" />
              </a>
            </div>
          )}
        </section>
      )}

      {(classification.kind === 'invalid-json' ||
        classification.kind === 'ordinary-json' ||
        classification.kind === 'invalid-build' ||
        classification.kind === 'invalid-item') && (
        <div className="pt-forge-well altar-error vfx-panel-enter" role="alert">
          <strong>无法按装备或构筑解析当前粘贴内容</strong>
          <p>{classification.error}</p>
          <button
            type="button"
            className="pt-btn pt-btn--sm"
            onClick={() => selectPreset(defaultPreset())}
          >
            恢复内置双弦弓示例
          </button>
        </div>
      )}

      {itemView && lens && (
        <div className="altar__stage">
          {/* 左翼（6.4fr）：Tier 1 锤纹稀有度装备圣物卡 */}
          <article
            className={[rarityFrameClass(itemView.rarity), 'altar-card', recoilClass]
              .filter(Boolean)
              .join(' ')}
            data-rarity={itemView.rarity}
            data-vfx-torch-opaque=""
            aria-label="装备鉴装圣物卡"
          >
            <span
              className={`vfx-relic-aura vfx-relic-aura--${itemView.rarity}`}
              aria-hidden="true"
            />
            <header className={`pt-nameplate pt-nameplate--${itemView.rarity} altar-plate`}>
              <ItemPlateWing rarity={itemView.rarity} side="left" />
              <ItemPlateWing rarity={itemView.rarity} side="right" />
              <div className="pt-nameplate__name altar-plate__name" data-user-text="">
                {itemView.nameDisplay}
              </div>
              {itemView.baseDisplay !== itemView.nameDisplay && (
                <div className="pt-nameplate__base altar-plate__base" data-user-text="">
                  {itemView.baseDisplay}
                </div>
              )}
              {itemView.baseCandidates.length > 1 && itemView.baseLine !== null ? (
                <div className="altar-disambig__btns altar-disambig__btns--center">
                  {itemView.baseCandidates.map((cand) => {
                    const picked =
                      selections[itemView.baseLine ?? -1] === cand.id ||
                      itemView.baseEn === cand.english
                    return (
                      <button
                        key={cand.id}
                        type="button"
                        className={
                          picked
                            ? 'pt-btn pt-btn--xs altar-cand altar-cand--picked'
                            : 'pt-btn pt-btn--xs altar-cand'
                        }
                        aria-pressed={picked}
                        onClick={() => pickCandidate(itemView.baseLine ?? -1, cand.id)}
                      >
                        <span lang="en">{cand.english}</span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="pt-nameplate__en altar-plate__en" lang="en" data-user-text="">
                  {itemView.baseEn ?? '未识别基底'}
                </div>
              )}
              <div className="altar-plate__meta pt-num">
                <span className="pt-inlaid-badge" title={itemView.classEn}>
                  {itemView.classDisplay} · {itemView.rarityLabel}
                </span>
                {itemView.itemLevel !== null && (
                  <span className="pt-inlaid-badge">物等 {itemView.itemLevel}</span>
                )}
                <span className="pt-inlaid-badge">{LOCALE_LABELS[itemView.locale]}</span>
                {itemView.flagLabels.map((flag) => (
                  <span key={flag.label} className={`altar-badge altar-badge--${flag.tone}`}>
                    {flag.label}
                  </span>
                ))}
              </div>
            </header>

            {(itemView.properties.length > 0 ||
              itemView.weaponDps !== null ||
              itemView.socketCount > 0) && (
              <div className="altar-stats pt-num">
                <div className="altar-stats__props">
                  {itemView.properties.slice(0, 5).map((line) => (
                    <span key={line}>{localizePropertyLine(line)}</span>
                  ))}
                </div>
                <div className="altar-stats__right">
                  {itemView.weaponDps && (
                    <div className="altar-dps" title="按原文武器伤害与每秒攻击次数实时换算">
                      <span className="altar-dps__label">总秒伤</span>
                      <strong className="altar-dps__val">{itemView.weaponDps.totalDps}</strong>
                      <span className="altar-dps__sub">
                        物理 {itemView.weaponDps.physDps}
                        {itemView.weaponDps.eleDps > 0
                          ? ` · 元素 ${itemView.weaponDps.eleDps}`
                          : ''}
                        {itemView.weaponDps.chaosDps > 0
                          ? ` · 混沌 ${itemView.weaponDps.chaosDps}`
                          : ''}
                      </span>
                    </div>
                  )}
                  {itemView.socketCount > 0 && (
                    <div className="altar-sockets">
                      <span className="altar-sockets__label">符文孔位</span>
                      <span className="altar-sockets__glyphs" aria-hidden="true">
                        {SOCKET_SLOTS.slice(0, itemView.socketCount).map((slotKey) => (
                          <RuneSocketGlyph key={slotKey} />
                        ))}
                      </span>
                      <span className="altar-sockets__count">{itemView.socketCount} 孔</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {(itemView.maxPrefixes > 0 || itemView.maxSuffixes > 0) && (
              <div className="altar-slots pt-num">
                {itemView.hasUncertainAffixStructure ? (
                  <span className="altar-slots__uncertain">
                    前后缀分组不完整（请按 Ctrl+Alt+C 复制高级说明以核对空位）
                  </span>
                ) : (
                  <>
                    <div
                      className={
                        lens.highlightOpenP ? 'altar-slot altar-slot--target' : 'altar-slot'
                      }
                    >
                      <span>
                        前缀 {itemView.prefixes.length}/
                        {Math.max(itemView.prefixes.length, itemView.maxPrefixes)}
                      </span>
                      <span className="altar-pips">
                        {renderSlotPips(
                          itemView.prefixes.length,
                          itemView.maxPrefixes,
                          lens.highlightOpenP,
                        )}
                      </span>
                    </div>
                    <div
                      className={
                        lens.highlightOpenS ? 'altar-slot altar-slot--target' : 'altar-slot'
                      }
                    >
                      <span>
                        后缀 {itemView.suffixes.length}/
                        {Math.max(itemView.suffixes.length, itemView.maxSuffixes)}
                      </span>
                      <span className="altar-pips">
                        {renderSlotPips(
                          itemView.suffixes.length,
                          itemView.maxSuffixes,
                          lens.highlightOpenS,
                        )}
                      </span>
                    </div>
                  </>
                )}
                {itemView.requirements[0] && (
                  <span className="altar-slots__req">
                    {localizePropertyLine(itemView.requirements[0])}
                  </span>
                )}
              </div>
            )}

            <div className="pt-filigree-divider altar-divider" aria-hidden="true">
              <span className="pt-filigree-divider__gem" />
            </div>

            <div className={['altar-affixes', itemSwapClass].filter(Boolean).join(' ')}>
              {renderExtraGroup('符文效果（Rune）', itemView.runes)}
              {renderExtraGroup('授予技能（Skill）', itemView.skills)}
              {renderAffixGroup('基底属性（Implicit）', itemView.implicits, false)}
              {renderAffixGroup('前缀（Prefix）', itemView.prefixes, true)}
              {renderAffixGroup('后缀（Suffix）', itemView.suffixes, true)}
              {renderAffixGroup('附魔 / 传奇 / 其他', itemView.others, false)}
              {itemView.unknownLines.length > 0 && (
                <div className="altar-group">
                  <div className="altar-group__head">
                    <span>未分组原文（需 Ctrl+Alt+C 获取词缀头）</span>
                    <span className="pt-num">{itemView.unknownLines.length} 行</span>
                  </div>
                  <ul className="altar-affix-list">
                    {itemView.unknownLines.map((entry) => (
                      <li key={entry.line} className="altar-affix altar-affix--issue">
                        <span className="altar-affix__diamond" aria-hidden="true">
                          ◆
                        </span>
                        <div className="altar-affix__main">
                          <div className="altar-stat">
                            <div className="altar-stat__raw">{entry.raw}</div>
                          </div>
                        </div>
                        <div className="altar-affix__badges">
                          <span className="pt-inlaid-badge pt-num">第 {entry.line} 行</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {itemView.implicits.length +
                itemView.prefixes.length +
                itemView.suffixes.length +
                itemView.others.length +
                itemView.runes.length +
                itemView.skills.length +
                itemView.unknownLines.length ===
                0 && (
                <p className="altar-affixes__empty">
                  未检测到高级词缀分组；请在游戏内使用 Ctrl+Alt+C 复制完整装备文本。
                </p>
              )}
            </div>
          </article>

          {/* 右翼（5.6fr）：3D 通货槽 + 预兆规则 + 沉静暗石读数槽 + 锻金 CoE 移交坞 */}
          <div className="altar-console" data-vfx-torch-opaque="">
            <div className="altar-console__head">
              <strong className="altar-console__title">通货与预兆影响透视仪</strong>
              <span className="altar-console__sub">纯游戏规则 · 零伪造权重</span>
            </div>

            <fieldset className="altar-orbs">
              <legend className="visually-hidden">选择 PoE2 通货查看影响</legend>
              {ALTAR_ORBS.map((orb) => {
                const hint = orbEligibilityHint(orb.id, itemView)
                const active = activeOrb === orb.id
                return (
                  <button
                    key={orb.id}
                    type="button"
                    className={[
                      'altar-orb',
                      active ? 'altar-orb--active' : '',
                      hint ? 'altar-orb--ineligible' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-pressed={active}
                    onClick={() => {
                      const nextOmen = orb.id === 'exalt' ? exaltOmen : removeOmen
                      setActiveOrb(orb.id)
                      triggerOrbFeedback(orb.id, nextOmen)
                    }}
                  >
                    <span
                      className={[
                        'altar-orb__socket',
                        active && slamSeq > 0
                          ? slamSeq % 2 === 1
                            ? 'vfx-orb-pop--a'
                            : 'vfx-orb-pop--b'
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      data-vfx-torch=""
                    >
                      <TorchLayer />
                      {active && slamSeq > 0 && (
                        <span
                          key={`ring-${slamSeq}`}
                          className="vfx-orb-ring"
                          data-orb={orb.id}
                          aria-hidden="true"
                        />
                      )}
                      <OrbGlyph id={orb.id} />
                    </span>
                    <span className="altar-orb__name">{orb.name}</span>
                    {hint && <span className="altar-orb__hint">{hint}</span>}
                  </button>
                )
              })}
            </fieldset>

            {lens.supportsOmen ? (
              <fieldset className="altar-omen">
                <legend className="visually-hidden">PoE2 预兆确定性规则开关</legend>
                <span className="altar-omen__label" aria-hidden="true">
                  预兆规则
                </span>
                <div className="pt-seg altar-omen__seg">
                  {(
                    [
                      ['none', '无预兆'],
                      ['prefix', omenPrefixLabel],
                      ['suffix', omenSuffixLabel],
                    ] as const
                  ).map(([id, label]) => (
                    <label key={id} className="pt-seg__item">
                      <input
                        ref={(el) => {
                          omenRadioRefs.current[id] = el
                        }}
                        className="visually-hidden"
                        type="radio"
                        name={omenGroupName}
                        checked={activeOmen === id}
                        onChange={() => {
                          setOmenForOrb(activeOrb, id)
                          triggerOrbFeedback(activeOrb, id)
                        }}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : (
              <div className="altar-omen altar-omen--disabled">
                <span className="altar-omen__label">预兆规则</span>
                <span className="altar-omen__placeholder">
                  {lens.operable ? '当前通货无前后缀定向预兆' : '当前装备状态不可使用常规预兆'}
                </span>
              </div>
            )}

            <div
              className={`altar-readout altar-readout--${lens.operable ? 'ok' : 'blocked'}`}
              aria-live="polite"
            >
              <div className={['altar-readout__body', readoutSwapClass].filter(Boolean).join(' ')}>
                <div className="altar-readout__head">
                  <strong className="altar-readout__title">{lens.headline}</strong>
                  {!lens.operable && (
                    <span className="altar-badge altar-badge--danger">不可用</span>
                  )}
                </div>
                <p className="altar-readout__rule">{lens.ruleText}</p>
                {lens.alertText && (
                  <div className={`altar-alert altar-alert--${lens.alertKind}`}>
                    <p className="altar-alert__text">{lens.alertText}</p>
                    {lens.recommendedOmen !== null && (
                      <button
                        type="button"
                        className="pt-btn pt-btn--gold pt-btn--xs altar-alert__quick-omen"
                        onClick={() => {
                          if (lens.recommendedOmen) applyRecommendedOmen(lens.recommendedOmen.id)
                        }}
                      >
                        一键启用 {lens.recommendedOmen.zhName}（{lens.recommendedOmen.actionLabel}）
                      </button>
                    )}
                  </div>
                )}
                {lens.operable && (
                  <p className="altar-readout__kept">
                    已锁想保词缀（{keptAffixes.size} 条）：
                    {keptAffixes.size > 0
                      ? [...itemView.prefixes, ...itemView.suffixes]
                          .filter((a) => keptAffixes.has(a.key))
                          .map((a) => a.stats[0]?.chinese ?? a.stats[0]?.raw ?? '')
                          .join(' / ')
                      : '点击左侧词缀锁标开启防手贱预警'}
                  </p>
                )}
              </div>
            </div>

            {itemView.issues.length > 0 && (
              <div className="altar-issues">
                <strong>待核对项（{itemView.issues.length} 条）</strong>
                <ul>
                  {itemView.issues.map((issue) => (
                    <li key={`${issue.line ?? 'n'}:${issue.message}`}>
                      {issue.line !== null ? `第 ${issue.line} 行：` : ''}
                      {issue.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="altar-coe">
              <div className="altar-coe__status">
                <span
                  className={`altar-dot altar-dot--${
                    itemView.coeStatus === 'verified-ready'
                      ? 'ok'
                      : itemView.coeStatus === 'export-with-boundary'
                        ? 'caution'
                        : 'miss'
                  }`}
                  aria-hidden="true"
                />
                <span>{itemView.coeNotice}</span>
              </div>
              <div className="altar-coe__actions">
                {itemView.coeUrl ? (
                  <a
                    className="pt-btn pt-btn--gold altar-coe__primary"
                    href={itemView.coeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {itemView.coeStatus === 'verified-ready'
                      ? '一键带进 CoE 测算权重'
                      : '带英文文本前往 CoE 核对'}
                    <Icon name="external" size={15} />
                  </a>
                ) : (
                  <button type="button" className="pt-btn pt-btn--gold altar-coe__primary" disabled>
                    暂不可直接带进 CoE
                  </button>
                )}
                <button
                  type="button"
                  className="pt-btn pt-btn--sm"
                  onClick={() => handleCopyEnglish(itemView.exportText)}
                >
                  {copyState === 'copied' ? '已复制英文' : '复制英文文本'}
                </button>
              </div>
              {copyState === 'failed' && (
                <p className="altar-coe__copy-err" role="status">
                  浏览器拒绝写入剪贴板，请展开下方完整英文文本手动选中复制。
                </p>
              )}
              <details className="altar-coe__details">
                <summary>展开查看英文完整文本与 CoE 边界说明</summary>
                {itemView.bridgeReasons.length > 0 && (
                  <ul className="altar-coe__reasons">
                    {itemView.bridgeReasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                )}
                <pre className="altar-coe__pre" lang="en">
                  {itemView.exportText}
                </pre>
              </details>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
