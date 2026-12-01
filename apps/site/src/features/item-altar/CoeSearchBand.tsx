// 首页下方 CoE 双语中文搜索体验带（DESIGN §6.1）：
// 接入本站已加载的真实国服简体词典（items.bases / uniques / stats / gems），支持方向键与 Enter 预览回填；
// 未加载完成时退回共用示意候选，明确标注本区为站内词典检索体验，网页内直接使用请安装扩展。
import type { DictBundle } from '@poe2-tools/build-core'
import { type KeyboardEvent, type ReactElement, useId, useMemo, useRef, useState } from 'react'
import { L1_DEMO_CANDIDATES } from '../../shared/l1Demo'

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
  kind: '基底',
}))

function buildSearchPool(bundle: DictBundle | null): readonly SearchCandidate[] {
  if (bundle === null) return FALLBACK_CANDIDATES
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
  return pool.length > 0 ? pool : FALLBACK_CANDIDATES
}

function rankCandidates(
  pool: readonly SearchCandidate[],
  rawQuery: string,
  limit = 6,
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
}

export function CoeSearchBand({ bundle }: CoeSearchBandProps): ReactElement {
  const inputId = useId()
  const listId = useId()
  const [query, setQuery] = useState('水晶')
  const [activeIndex, setActiveIndex] = useState(0)
  const [picked, setPicked] = useState<SearchCandidate | null>(null)
  const composingRef = useRef(false)

  const pool = useMemo(() => buildSearchPool(bundle), [bundle])
  const matches = useMemo(() => rankCandidates(pool, query, 6), [pool, query])
  const safeIndex = matches.length === 0 ? -1 : Math.min(activeIndex, matches.length - 1)
  const activeItem = safeIndex >= 0 ? (matches[safeIndex] ?? null) : null
  const preview = picked ?? activeItem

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
      setActiveIndex((prev) => (prev + 1) % matches.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) => (prev - 1 + matches.length) % matches.length)
    } else if (event.key === 'Enter' && activeItem !== null) {
      event.preventDefault()
      setPicked(activeItem)
    }
  }

  return (
    <section className="coe-live" aria-label="CoE 中文术语检索体验">
      <div className="coe-live__head">
        <label className="coe-live__label" htmlFor={inputId}>
          输中文搜英文（基底 / 传奇 / 词缀 / 宝石）
        </label>
        <span className="coe-live__scope">{bundle ? '真实国服简体词典' : '离线示意候选'}</span>
      </div>
      <div className="coe-live__input-row">
        <input
          id={inputId}
          type="text"
          className="coe-live__input"
          value={query}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={matches.length > 0}
          aria-controls={listId}
          aria-activedescendant={activeItem ? `${listId}-opt-${safeIndex}` : undefined}
          placeholder="试试输入：水晶、双弦弓、火焰抗性、生命上限…"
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
        <fieldset className="coe-live__quick">
          <legend className="visually-hidden">快捷示例词</legend>
          {['水晶', '双弦弓', '生命上限', '火焰抗性'].map((term) => (
            <button
              key={term}
              type="button"
              className="pt-btn pt-btn--xs coe-live__chip"
              onClick={() => {
                setQuery(term)
                setActiveIndex(0)
                setPicked(null)
              }}
            >
              {term}
            </button>
          ))}
        </fieldset>
      </div>

      {matches.length === 0 ? (
        <p className="coe-live__empty">
          未在国服简体词典中匹配到“{query.trim()}”，可换用更短关键词。
        </p>
      ) : (
        <div id={listId} className="coe-live__list" role="listbox" aria-label="匹配词条">
          {matches.map((item, index) => {
            const selected = index === safeIndex
            return (
              <button
                key={item.id}
                id={`${listId}-opt-${index}`}
                type="button"
                role="option"
                aria-selected={selected}
                className={selected ? 'coe-live__opt coe-live__opt--selected' : 'coe-live__opt'}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => {
                  setActiveIndex(index)
                  setPicked(item)
                }}
              >
                <span className="coe-live__opt-main">
                  <strong className="coe-live__zh">{item.zh}</strong>
                  <span className="coe-live__en" lang="en">
                    {item.en}
                  </span>
                </span>
                <span className="coe-live__kind">{item.kind}</span>
              </button>
            )
          })}
        </div>
      )}

      {preview && (
        <div className="coe-live__preview" aria-live="polite">
          <span className="coe-live__preview-label">选中后填入 CoE 原站搜索框</span>
          <code className="coe-live__preview-en" lang="en">
            {preview.en}
          </code>
          <span className="coe-live__preview-zh">{preview.zh}</span>
        </div>
      )}
      <p className="coe-live__foot">
        上下方向键切换，Enter 确认回填预览；直接在 CoE Beta 网页内使用中文搜索请安装中文助手扩展。
      </p>
    </section>
  )
}
