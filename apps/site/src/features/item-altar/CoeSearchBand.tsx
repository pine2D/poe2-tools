// 首页下方 CoE 双语中文搜索体验带（1:1 对齐 Phase 0 v4.5 封板原型）：
// 接入本站已加载的真实国服简体词典（items.bases / uniques / stats / gems），支持方向键与 Enter 预览回填；
// 方向键滚动与鼠标指针位移解耦、词典切换/重试清空旧选、空列表不悬空 aria-controls、缺表/空池/离线态诚实标明来源并提供重试。
import type { DictBundle } from '@poe2-tools/build-core'
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Icon } from '../../shared/components/Icon'
import type { DictTable } from '../../shared/dict/loadDict'
import { L1_DEMO_CANDIDATES } from '../../shared/l1Demo'
import { scrollRespectingMotion } from '../../shared/motion/scroll'

export interface SearchCandidate {
  id: string
  zh: string
  en: string
  kind: '基底' | '传奇' | '词缀' | '宝石'
}

const FALLBACK_CANDIDATES: readonly SearchCandidate[] = L1_DEMO_CANDIDATES.map(([zh, en], i) => ({
  id: `demo:${i}:${en}`,
  zh,
  en,
  kind: '词缀',
}))

const SEARCH_MISSING_LABELS: Partial<Record<DictTable, string>> = {
  items: '基底与传奇',
  gems: '宝石',
  stats: '词缀',
}

function buildRealSearchPool(bundle: DictBundle | null): readonly SearchCandidate[] {
  if (bundle === null) return []
  const pool: SearchCandidate[] = []
  for (const [en, zh] of Object.entries(bundle.items?.bases ?? {})) {
    if (zh) pool.push({ id: `base:${en}`, zh, en, kind: '基底' })
  }
  for (const [en, zh] of Object.entries(bundle.items?.uniques ?? {})) {
    if (zh) pool.push({ id: `unique:${en}`, zh, en, kind: '传奇' })
  }
  for (const entry of bundle.stats?.entries ?? []) {
    if (entry.text && entry.en) {
      pool.push({ id: `stat:${entry.id}`, zh: entry.text, en: entry.en, kind: '词缀' })
    }
  }
  for (const [gameId, entry] of Object.entries(bundle.gems?.entries ?? {})) {
    if (entry.text && entry.en) {
      pool.push({ id: `gem:${gameId}`, zh: entry.text, en: entry.en, kind: '宝石' })
    }
  }
  // 英文索引独立可搜，不把同名的多个宝石 ID 算成多个候选。
  for (const en of bundle.items?.originals?.bases ?? [])
    pool.push({ id: 'base:' + en, zh: '', en, kind: '基底' })
  for (const en of bundle.items?.originals?.uniques ?? [])
    pool.push({ id: 'unique:' + en, zh: '', en, kind: '传奇' })
  for (const en of new Set(Object.values(bundle.gems?.originals ?? {})))
    pool.push({ id: 'gem-name:' + en, zh: '', en, kind: '宝石' })
  return pool
}

/** 计算当前真实已载入词典的可搜条目总数（不含离线回退示意）。 */
export function countSearchPool(bundle: DictBundle | null): number {
  return buildRealSearchPool(bundle).length
}

function rankCandidates(
  pool: readonly SearchCandidate[],
  rawQuery: string,
  limit = 5,
): readonly SearchCandidate[] {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return pool.slice(0, limit)
  const exact: SearchCandidate[] = []
  const prefix: SearchCandidate[] = []
  const contains: SearchCandidate[] = []
  for (const item of pool) {
    const zh = item.zh.toLowerCase()
    const en = item.en.toLowerCase()
    if (zh === q || en === q) {
      exact.push(item)
      if (exact.length >= limit) break
    } else if (zh.startsWith(q) || en.startsWith(q)) {
      if (prefix.length < limit) prefix.push(item)
    } else if (zh.includes(q) || en.includes(q)) {
      if (contains.length < limit) contains.push(item)
    }
  }
  return [...exact, ...prefix, ...contains].slice(0, limit)
}

export interface CoeSearchBandProps {
  bundle: DictBundle | null
  dictStatus?: 'loading' | 'ready' | 'error'
  missingTables?: readonly DictTable[]
  reloading?: boolean
  retryFailed?: boolean
  onRetryDict?: (() => void) | undefined
}

export function CoeSearchBand({
  bundle,
  dictStatus = bundle ? 'ready' : 'loading',
  missingTables = [],
  reloading = false,
  retryFailed = false,
  onRetryDict,
}: CoeSearchBandProps): ReactElement {
  const inputId = useId()
  const listId = useId()
  const scopeId = useId()
  const [query, setQuery] = useState('闪电抗性')
  const [activeIndex, setActiveIndex] = useState(0)
  const [picked, setPicked] = useState<SearchCandidate | null>(null)
  const composingRef = useRef(false)
  const keyboardNavRef = useRef(false)
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])

  const realPool = useMemo(() => buildRealSearchPool(bundle), [bundle])
  const usingRealDict = realPool.length > 0
  // 已就绪但实际可搜词条为 0 时不再回退到离线示意，避免把无关示例当作真实可确认的匹配结果
  const isEmptyReadyPool = dictStatus === 'ready' && realPool.length === 0
  const usingOfflineFallback = !usingRealDict && !isEmptyReadyPool
  const activePool = usingRealDict ? realPool : usingOfflineFallback ? FALLBACK_CANDIDATES : []

  const missingSearchLabels = useMemo(
    () =>
      missingTables
        .map((table) => SEARCH_MISSING_LABELS[table])
        .filter((label): label is string => Boolean(label)),
    [missingTables],
  )

  const rawMatches = useMemo(() => rankCandidates(activePool, query, 5), [activePool, query])
  // 仅在加载中或整包加载失败的离线示意态下，未命中少量离线示例时退回展示全部离线示意；空词池保持零结果
  const matches = usingOfflineFallback && rawMatches.length === 0 ? FALLBACK_CANDIDATES : rawMatches
  const safeIndex = matches.length === 0 ? -1 : Math.min(activeIndex, matches.length - 1)
  const activeItem = safeIndex >= 0 ? (matches[safeIndex] ?? null) : null
  // 只允许仍存在于当前结果集中的 picked 生效，杜绝词典切换/重试后残留旧离线选择（B6）
  const validPicked = picked && matches.some((item) => item.id === picked.id) ? picked : null
  const preview = validPicked ?? activeItem

  // 词典源切换（例如重试成功从离线切回真实词典）时立即清空旧选择与游标
  useEffect(() => {
    void realPool
    setPicked(null)
    setActiveIndex(0)
  }, [realPool])

  // 键盘上下键切换候选时，将当前 aria-activedescendant 项滚入列表可视区（B4）
  useEffect(() => {
    if (!keyboardNavRef.current || safeIndex < 0) return
    keyboardNavRef.current = false
    const el = optionRefs.current[safeIndex]
    scrollRespectingMotion(el, { block: 'nearest' })
  }, [safeIndex])

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (
      event.nativeEvent.isComposing ||
      composingRef.current ||
      event.key === 'Process' ||
      event.keyCode === 229
    )
      return
    if (matches.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      keyboardNavRef.current = true
      setPicked(null)
      setActiveIndex((prev) => (prev + 1) % matches.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      keyboardNavRef.current = true
      setPicked(null)
      setActiveIndex((prev) => (prev - 1 + matches.length) % matches.length)
    } else if (event.key === 'Enter' && activeItem !== null) {
      event.preventDefault()
      setPicked(activeItem)
    }
  }

  // 仅当指针发生真实位移时跟随高亮，防止键盘 scrollIntoView 滚动在静止鼠标下触发虚假 mouseover 覆盖键盘游标（B4）
  const onOptionPointerMove = (index: number, event: PointerEvent<HTMLButtonElement>) => {
    const prev = lastPointerRef.current
    if (prev && prev.x === event.clientX && prev.y === event.clientY) return
    lastPointerRef.current = { x: event.clientX, y: event.clientY }
    if (activeIndex !== index) setActiveIndex(index)
  }

  const scopeLabel = usingRealDict
    ? missingSearchLabels.length > 0
      ? `国服词典（缺少${missingSearchLabels.join('、')}）`
      : '真实国服简体词典'
    : isEmptyReadyPool
      ? '词典无可搜词条'
      : dictStatus === 'error'
        ? '词典加载失败 · 离线示意'
        : '正在加载词典 · 离线示意'

  const statusNotice = isEmptyReadyPool
    ? reloading
      ? '正在重试加载国服简体词典…'
      : retryFailed
        ? '重试加载失败，当前词典仍无可搜词条。'
        : '当前载入的国服词典无可搜词条，暂无法检索。'
    : !usingRealDict
      ? dictStatus === 'error'
        ? '国服简体词典加载失败，以下先展示离线示意词条。'
        : '正在加载国服简体词典，以下先展示离线示意词条…'
      : missingSearchLabels.length > 0
        ? reloading
          ? `正在重试加载缺失词表（${missingSearchLabels.join('、')}），当前保留已载入词条…`
          : retryFailed
            ? `重试加载失败，当前保留已载入词条（缺少${missingSearchLabels.join('、')}）。`
            : `部分词典表加载缺失（${missingSearchLabels.join('、')}），相关分类暂不可搜。`
        : null

  const canRetry = Boolean(
    onRetryDict &&
      (dictStatus === 'error' ||
        (dictStatus === 'ready' && (isEmptyReadyPool || missingSearchLabels.length > 0))),
  )

  return (
    <section
      className="pt-forge-card pt-forge-card--featured coe-live"
      aria-label="CoE 中文术语检索体验"
    >
      <div className="coe-live__input-wrap" data-focus-ring="host">
        <Icon name="search" size={16} className="coe-live__icon" />
        <label className="visually-hidden" htmlFor={inputId}>
          试搜真实 CoE 中文词典
        </label>
        <input
          id={inputId}
          type="text"
          className="coe-live__input"
          data-focus-ring="delegate"
          value={query}
          role="combobox"
          aria-autocomplete="list"
          aria-describedby={scopeId}
          aria-expanded={matches.length > 0}
          aria-controls={matches.length > 0 ? listId : undefined}
          aria-activedescendant={activeItem ? `${listId}-opt-${safeIndex}` : undefined}
          placeholder="试搜闪电抗性、生命上限或英文基底名"
          onCompositionStart={() => {
            composingRef.current = true
          }}
          onCompositionEnd={() => {
            composingRef.current = false
          }}
          onChange={(event) => {
            setQuery(event.target.value)
            setActiveIndex(0)
            setPicked(null)
          }}
          onKeyDown={onKeyDown}
        />
        <span id={scopeId} className="coe-live__scope">
          {scopeLabel}
        </span>
      </div>

      {statusNotice && (
        <div className="coe-live__offline-note" role="status">
          <span>{statusNotice}</span>
          {canRetry && onRetryDict && (
            <button
              type="button"
              className="pt-btn pt-btn--xs"
              disabled={reloading}
              onClick={onRetryDict}
            >
              {reloading ? '正在重试…' : '重试加载词典'}
            </button>
          )}
        </div>
      )}

      {matches.length === 0 ? (
        <p className="coe-live__empty">
          {isEmptyReadyPool
            ? '当前词典无可搜词条，请点击上方“重试加载词典”后重试。'
            : missingSearchLabels.length > 0
              ? `未在已载入词条中匹配到“${query.trim()}”（缺少${missingSearchLabels.join('、')}表，可重试加载或换用更短关键词）。`
              : `未在国服简体词典中匹配到“${query.trim()}”，可换用更短关键词。`}
        </p>
      ) : (
        <div id={listId} className="coe-live__list" role="listbox" aria-label="匹配词条">
          {matches.map((item, index) => {
            const selected = index === safeIndex
            return (
              <button
                key={item.id}
                ref={(node) => {
                  optionRefs.current[index] = node
                }}
                id={`${listId}-opt-${index}`}
                type="button"
                role="option"
                aria-selected={selected}
                className={selected ? 'coe-live__opt coe-live__opt--selected' : 'coe-live__opt'}
                onPointerMove={(event) => onOptionPointerMove(index, event)}
                onClick={() => {
                  setActiveIndex(index)
                  setPicked(item)
                }}
              >
                <span className="coe-live__opt-main">
                  {item.zh && <strong className="coe-live__zh">{item.zh}</strong>}
                  <span className="coe-live__en" lang="en">
                    {item.en}
                  </span>
                </span>
                <span className="pt-inlaid-badge coe-live__kind">{item.kind}</span>
              </button>
            )
          })}
        </div>
      )}

      {preview && (
        <div className="coe-live__preview" aria-live="polite">
          <span className="coe-live__preview-label">选中回填英文</span>
          <code key={preview.id} className="coe-live__preview-en vfx-panel-enter" lang="en">
            {preview.en}
          </code>
        </div>
      )}
    </section>
  )
}
