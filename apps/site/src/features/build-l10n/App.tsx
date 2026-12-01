import type { Locale } from '@poe2-tools/build-core'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../shared/components/Icon'
import { PtForgeButton } from '../../shared/components/PtForgeButton'
import { PtFrame } from '../../shared/components/PtFrame'
import { PtPanel } from '../../shared/components/PtPanel'
import { SiteHeader } from '../../shared/components/SiteHeader'
import { createDictLoader, type FetchJson, type LoadedDict } from '../../shared/dict/loadDict'
import { consumeBuildHandoff } from '../item-altar/clipboard'
import { Delivery } from './components/Delivery'
import { DropZone } from './components/DropZone'
import { EmptyState } from './components/EmptyState'
import { FileList } from './components/FileList'
import { displayOrder, fileGroups } from './components/fileGroups'
import { ExportOptions, LocalePicker, OptionsBar } from './components/OptionsBar'
import { Toast } from './components/Toast'
import { saveBlob, textBlob, uniqueNames, zipBlob, zipName } from './download/download'
import { EXAMPLE_SERIES } from './example'
import { pastedSource, readFiles } from './files/readSources'
import { buildFieldRows } from './preview/fields'
import { collectMisses } from './preview/locate'
import { Preview } from './preview/Preview'
import { StageBoard, type StageBoardState } from './stages/StageBoard'
import { applyStageOrder, groupSeries, type Series } from './stages/stages'
import {
  type SourceFile,
  type TranslateOptions,
  type TranslateResult,
  translateSource,
} from './translate/runTranslation'

export type DictState =
  | { status: 'loading' }
  | { status: 'ready'; dict: LoadedDict }
  | { status: 'error'; error: string }

export interface AppProps {
  // 测试注入；生产用全局 fetch 取本站静态文件
  fetchImpl?: FetchJson
}

const BASE = import.meta.env.BASE_URL

// 词典版本一句话：只在词典状态条显示（脚注不再重复，spec §6.4.1、§6.4.2，B14）
function dictVersion(dict: LoadedDict): string {
  const league = dict.info.leagueName === null ? '' : `（${dict.info.leagueName}）`
  return `${dict.locale} ${dict.info.gameVersion ?? '?'}${league}`
}

// 页头下方的词典状态条（spec §5.12）：外层 role=status 常驻、三态只换内容，读屏按礼貌播报追踪切换；
// 失败态自带恢复动作
function DictBadge({ state, onRetry }: { state: DictState; onRetry(): void }) {
  return (
    <div className="pt-dictbar app__dictbar" role="status" aria-live="polite">
      {state.status === 'loading' && (
        <>
          <span className="pt-dictbar__dot pt-dictbar__dot--loading" aria-hidden="true" />
          <span>词典加载中…</span>
        </>
      )}
      {state.status === 'error' && (
        <>
          <span className="pt-dictbar__dot pt-dictbar__dot--failed" aria-hidden="true" />
          <span>词典加载失败</span>
          <button
            type="button"
            className="pt-btn pt-btn--quiet pt-btn--xs"
            aria-label="重试加载词典"
            onClick={onRetry}
          >
            重试
          </button>
        </>
      )}
      {state.status === 'ready' && (
        <>
          <span className="pt-dictbar__dot" aria-hidden="true" />
          <span>词典就绪</span>
          <b>{dictVersion(state.dict)}</b>
          {state.dict.missing.length > 0 && (
            <span className="app__dictbar-lack">缺少 {state.dict.missing.join('、')}</span>
          )}
        </>
      )}
    </div>
  )
}

// 阻断性错误（spec §5.4、§6.4.1）：pt-panel card，一句人话 + 恢复动作（默认 pt-btn）+ 折叠起来的原始错误
function ErrorCard(props: {
  title: string
  hint: ReactNode
  detail: string
  action?: { label: string; onClick(): void }
  /** 标题元素：框外为 h2（默认）；放在标题栏为 h2 的 pt-frame 里时用 h3，读屏大纲才有层次 */
  headingAs?: 'h2' | 'h3'
}) {
  const { title, hint, detail, action, headingAs: Heading = 'h2' } = props
  return (
    <PtPanel as="section" variant="card" className="app__error">
      <Heading className="app__error-title">
        <Icon name="warning" size={18} />
        {title}
      </Heading>
      <p className="app__error-hint">{hint}</p>
      {action !== undefined && (
        <button type="button" className="pt-btn" onClick={action.onClick}>
          <Icon name="refresh" />
          {action.label}
        </button>
      )}
      <details className="app__error-detail">
        <summary>查看原始错误</summary>
        <code>{detail}</code>
      </details>
    </PtPanel>
  )
}

const IMPORT_TITLE = (
  <>
    导入 <span className="pt-ext">.build</span>
  </>
)

export function App({ fetchImpl }: AppProps) {
  const [loader] = useState(() => createDictLoader(BASE, fetchImpl))
  const [locale, setLocale] = useState<Locale>('zh-CN')
  const [options, setOptions] = useState<TranslateOptions>({
    bilingual: false,
    annotateUniques: true,
  })
  const [dictState, setDictState] = useState<DictState>({ status: 'loading' })
  const [sources, setSources] = useState<SourceFile[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pasteCount, setPasteCount] = useState(0)
  // 重试用：createDictLoader 不缓存失败结果，所以再调一次就是真的重来一遍
  const [reloadKey, setReloadKey] = useState(0)
  // 下载后的落地引导条。onClose 必须是稳定身份：Toast 用它做自动消失的定时器依赖，
  // 每次渲染换一个新函数会让 4 秒的倒计时被不断重置，条永远不会自己消失。
  const [toast, setToast] = useState<{ message: string; id: number } | null>(null)
  const toastSequence = useRef(0)
  const notifyDownload = (message: string) => {
    toastSequence.current += 1
    setToast({ message, id: toastSequence.current })
  }
  const closeToast = useCallback(() => {
    setToast(null)
  }, [])
  // 默认先交付文件；详细核对就地展开，阶段比较由用户主动进入。
  const [mode, setMode] = useState<'delivery' | 'board' | 'detail'>('delivery')
  const [reviewId, setReviewId] = useState<string | null>(null)
  const [downloadScope, setDownloadScope] = useState<'series' | 'file' | 'all'>('series')
  const [stageOrders, setStageOrders] = useState<ReadonlyMap<string, readonly string[]>>(
    () => new Map(),
  )
  // 看板与逐项核对互换时旧视图整块卸载，焦点会掉回 <body>：切换前记下要交给谁，提交 DOM 后再聚焦。
  // 进入逐项核对落在构筑标题；返回看板优先按文件 ID 落回刚才那一列的“逐项核对”按钮（同名文件不错位）。
  const handoff = useRef<{
    mode: 'delivery' | 'board' | 'detail'
    label?: string | undefined
    fileId?: string | undefined
  } | null>(null)
  // 按构筑系列 key 记住看板视图（配装盘/全局表）、当前阶段与选中槽位，切服或核对返回后无损恢复
  const boardStates = useRef<Map<string, StageBoardState>>(new Map())
  // 看板按构筑 key 整块重挂：“切换构筑”单选组随之卸载，记下目标构筑，重挂后把焦点交给新的选中项
  const seriesHandoff = useRef<string | null>(null)
  // 重试加载词典：按钮随加载态卸载，焦点会掉回 <body>；成功后交给主区标题
  const retryHandoff = useRef(false)
  const retryDict = () => {
    retryHandoff.current = true
    setReloadKey((n) => n + 1)
  }
  // 导出栏“查看实际导出内容”里用户选看的文件；不在当前导出范围内时退回第一份
  const [outputId, setOutputId] = useState<string | null>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey 不出现在 effect 体里是故意的——它就是「重跑一次」的开关，删掉重试按钮会失效
  useEffect(() => {
    let cancelled = false
    setDictState({ status: 'loading' })
    loader(locale).then((result) => {
      if (cancelled) return
      setDictState(
        result.ok
          ? { status: 'ready', dict: result.dict }
          : { status: 'error', error: result.error },
      )
    })
    return () => {
      cancelled = true
    }
  }, [loader, locale, reloadKey])

  useEffect(() => {
    if (dictState.status === 'loading' || !retryHandoff.current) return
    retryHandoff.current = false
    if (dictState.status !== 'ready') return
    // 用户已把焦点移到别处时不抢
    const active = document.activeElement
    if (active !== null && active !== document.body) return
    for (const id of ['delivery-title', 'build-title', 'board-title', 'empty-hero', 'build-main']) {
      const target = document.getElementById(id)
      if (target === null) continue
      target.focus()
      return
    }
  }, [dictState])

  // 输入方式只影响反馈动效，不进入翻译或预览状态。
  useEffect(() => {
    const root = document.documentElement
    const pointer = () => {
      root.dataset.input = 'pointer'
    }
    const keyboard = () => {
      root.dataset.input = 'keyboard'
    }
    window.addEventListener('pointerdown', pointer, true)
    window.addEventListener('keydown', keyboard, true)
    return () => {
      window.removeEventListener('pointerdown', pointer, true)
      window.removeEventListener('keydown', keyboard, true)
      delete root.dataset.input
    }
  }, [])

  useEffect(() => {
    const target = handoff.current
    if (target === null || target.mode !== mode) return
    handoff.current = null
    if (mode === 'delivery') {
      document.getElementById('delivery-title')?.focus()
      return
    }
    if (mode === 'detail') {
      document.getElementById('build-title')?.focus()
      return
    }
    if (target.fileId !== undefined) {
      for (const button of document.querySelectorAll<HTMLButtonElement>(
        'button[data-review-file-id]',
      )) {
        if (button.dataset.reviewFileId === target.fileId) {
          button.focus()
          return
        }
      }
    }
    if (target.label === undefined) {
      document.getElementById('board-title')?.focus()
      return
    }
    const name = `逐项核对 ${target.label}`
    for (const button of document.querySelectorAll<HTMLButtonElement>('button[aria-label]')) {
      if (button.getAttribute('aria-label') === name) {
        button.focus()
        return
      }
    }
    document.getElementById('board-title')?.focus()
  }, [mode])

  // 承接从首页 Ctrl+V 分流带入的官方 .build 内容（一次性消费 sessionStorage，刷新不重复注入）
  useEffect(() => {
    const handedOff = consumeBuildHandoff()
    if (handedOff === null) return
    const next = pastedSource(handedOff.text, 1)
    setPasteCount(1)
    setSources([next])
    setSelectedId(next.id)
    setMode('delivery')
    setReviewId(null)
  }, [])

  // 兜底：拖到 DropZone 区域外松手时浏览器会打开/导航到该文件，丢失当前页面状态；
  // DropZone 自身的 onDrop 已 preventDefault，这里在冒泡到 window 时再挡一次
  useEffect(() => {
    const stop = (event: Event) => event.preventDefault()
    window.addEventListener('dragover', stop)
    window.addEventListener('drop', stop)
    return () => {
      window.removeEventListener('dragover', stop)
      window.removeEventListener('drop', stop)
    }
  }, [])

  const results = useMemo<TranslateResult[]>(
    () =>
      dictState.status === 'ready' && dictState.dict.locale === locale
        ? sources.map((source) => translateSource(source, dictState.dict, options))
        : [],
    [dictState, sources, options, locale],
  )
  // 翻译结果与导出选项共同生成行模型，预览视图不参与翻译。
  const fieldsById = useMemo(
    () =>
      new Map(
        results.flatMap((result) =>
          result.ok ? [[result.id, buildFieldRows(result.file, options.bilingual)] as const] : [],
        ),
      ),
    [results, options.bilingual],
  )
  // 侧栏文件项的“待核对 n”：与信息行同一口径，按文件用 collectMisses 计算（spec §5.12，B1）
  const missCounts = useMemo(
    () =>
      new Map(
        results.flatMap((result) =>
          result.ok
            ? [
                [
                  result.id,
                  collectMisses(fieldsById.get(result.id) ?? [], result.file.preview).length,
                ] as const,
              ]
            : [],
        ),
      ),
    [results, fieldsById],
  )
  const selected = results.find((result) => result.id === selectedId) ?? null
  const translated = useMemo(
    () => results.flatMap((result) => (result.ok ? [result.file] : [])),
    [results],
  )
  const seriesList = useMemo(
    () =>
      groupSeries(translated).map((series) => {
        const order = stageOrders.get(series.key)
        return order === undefined ? series : applyStageOrder(series, order)
      }),
    [translated, stageOrders],
  )
  const currentSeries =
    seriesList.find((item) => item.stages.some((stage) => stage.file.id === selectedId)) ?? null
  const currentKey = currentSeries?.key
  useEffect(() => {
    if (currentKey === undefined || seriesHandoff.current !== currentKey) return
    seriesHandoff.current = null
    document.querySelector<HTMLInputElement>('input[name="stage-series"]:checked')?.focus()
  }, [currentKey])
  // 左列按构筑分组，组序与组内顺序同看板（B4-15）；词典未就绪时为 null，平铺
  const groups = useMemo(
    () => fileGroups(sources, results, seriesList),
    [sources, results, seriesList],
  )
  // 看板同时展示多个阶段：侧栏文件只是阶段来源清单，不标单份当前项（修订 1：侧栏让位）
  const boardStages =
    selected?.ok === true && mode === 'board' && currentSeries !== null
      ? currentSeries.stages.length
      : 0
  const stagesList = boardStages > 1

  const addSources = (added: SourceFile[]) => {
    if (added.length === 0) return
    if (sources.length === 0) {
      setMode('delivery')
      setReviewId(null)
    }
    setSources((previous) => [...previous, ...added])
    setSelectedId((current) => current ?? added[0]?.id ?? null)
  }
  const onFiles = (files: File[]) => {
    readFiles(files).then(addSources)
  }
  const onPaste = (text: string) => {
    const n = pasteCount + 1
    setPasteCount(n)
    addSources([pastedSource(text, n)])
  }
  const selectFile = (id: string) => {
    // 看板已并排展示本构筑的各阶段：点其中一份没有新的看板可换，直接进入它的逐项核对
    if (stagesList && currentSeries?.stages.some((stage) => stage.file.id === id) === true) {
      handoff.current = { mode: 'detail' }
      setSelectedId(id)
      setMode('detail')
      return
    }
    setSelectedId(id)
    setMode('board')
  }
  const remove = (id: string) => {
    // 相邻文件按左列的显示顺序（分组后与导入顺序不同）
    const order = displayOrder(groups, sources)
    const index = Math.max(0, order.indexOf(id))
    const rest = order.filter((item) => item !== id)
    const remaining = sources.filter((source) => source.id !== id)
    setSources(remaining)
    if (remaining.length === 0) setMode('delivery')
    if (reviewId === id) setReviewId(null)
    if (selectedId === id) {
      setSelectedId(rest[Math.min(index, rest.length - 1)] ?? null)
    }
    // 移除按钮即将消失，提交 DOM 后交给相邻文件；最后一份回到导入入口。
    requestAnimationFrame(() => {
      if (remaining.length === 0) {
        document.getElementById('file-input')?.focus()
      } else {
        if (mode === 'delivery') {
          const nextId = rest[Math.min(index, rest.length - 1)]
          const row = Array.from(document.querySelectorAll<HTMLElement>('.delivery__file')).find(
            (item) => item.dataset.fileId === nextId,
          )
          row?.querySelector<HTMLButtonElement>('button')?.focus()
          return
        }
        // 看板多阶段时没有 aria-current，退到移除位置上的相邻文件（DOM 顺序即显示顺序）
        const picks = document.querySelectorAll<HTMLButtonElement>('.pt-file__pick')
        const current = document.querySelector<HTMLButtonElement>(
          '.pt-file__pick[aria-current="true"]',
        )
        ;(current ?? picks[Math.min(index, picks.length - 1)])?.focus()
      }
    })
  }
  const [exportError, setExportError] = useState(false)
  const attemptDownload = (action: () => void) => {
    try {
      action()
      setExportError(false)
    } catch {
      setExportError(true)
    }
  }
  const downloadOne = (id: string) => {
    const result = results.find((item) => item.id === id)
    if (!result?.ok) return
    saveBlob(textBlob(result.file.output), result.file.name)
    notifyDownload(`已开始下载 ${result.file.name}`)
  }
  // 批量下载按看板的阶段顺序（含手动调序）排列，与“下载当前构筑”一致；不在任何构筑里的（理论上没有）排在最后
  const ordered = useMemo(() => {
    const files = seriesList.flatMap((series) => series.stages.map((stage) => stage.file))
    const seen = new Set(files.map((file) => file.id))
    return [...files, ...translated.filter((file) => !seen.has(file.id))]
  }, [seriesList, translated])
  const downloadAll = () => {
    if (translated.length === 1) {
      const only = translated[0]
      if (only === undefined) return
      saveBlob(textBlob(only.output), only.name)
      notifyDownload(
        `已开始下载 ${only.name}，共 1 份${sources.length > 1 ? `；另有 ${sources.length - 1} 份失败未导出` : ''}`,
      )
    } else if (translated.length > 1) {
      const name = zipName(locale)
      saveBlob(zipBlob(ordered), name)
      notifyDownload(
        `已开始下载 ${name}，共 ${translated.length} 份${sources.length > translated.length ? `；另有 ${sources.length - translated.length} 份失败未导出` : ''}`,
      )
    }
  }
  // 看板的主按钮：只打包当前构筑的各阶段；单阶段时等同单文件下载
  const downloadSeries = (series: Series) => {
    const files = series.stages.map((stage) => stage.file)
    const first = files[0]
    if (files.length === 1 && first !== undefined) {
      downloadOne(first.id)
      return
    }
    const name = zipName(locale)
    saveBlob(zipBlob(files), name)
    notifyDownload(`已开始下载 ${name}，共 ${files.length} 个阶段`)
  }
  // 批量操作只导出成功结果，界面明确给出实际份数。
  const downloadTitle =
    translated.length === 0
      ? '先导入 .build 文件'
      : translated.length === 1
        ? `下载 ${translated[0]?.name ?? ''}`
        : `打包下载 ${translated.length} 个文件（${zipName(locale)}）`

  const empty = sources.length === 0

  // 范围由用户显式选择，不随阅读方式改变。当前文件不可用时回到“全部”，保留其他成功结果的下载入口。
  const effectiveScope =
    (downloadScope === 'series' && currentSeries === null) ||
    (downloadScope === 'file' && selected?.ok !== true)
      ? 'all'
      : downloadScope
  const exportFiles =
    effectiveScope === 'all'
      ? ordered.map((file) => ({ file, label: null }))
      : effectiveScope === 'series' && currentSeries !== null
        ? currentSeries.stages.map((stage) => ({ file: stage.file, label: stage.label }))
        : selected?.ok === true
          ? [{ file: selected.file, label: null }]
          : []
  const entryNames = uniqueNames(exportFiles.map((item) => item.file.name))
  const shownIndex = Math.max(
    0,
    exportFiles.findIndex((item) => item.file.id === outputId),
  )
  const shown = exportFiles[shownIndex]
  const exportScope =
    dictState.status === 'error'
      ? '词典未加载，暂时不能导出。文件已保留。'
      : dictState.status === 'loading'
        ? '词典加载中…'
        : effectiveScope === 'all'
          ? `全部构筑 · ${exportFiles.length} 份`
          : effectiveScope === 'series' && currentSeries !== null
            ? `当前构筑 · ${currentSeries.stages.length} 个阶段`
            : `当前文件 · ${selected?.name ?? ''}`
  const downloadSelectedScope = () =>
    attemptDownload(() => {
      if (effectiveScope === 'all') downloadAll()
      else if (effectiveScope === 'series' && currentSeries !== null) downloadSeries(currentSeries)
      else if (selected?.ok) downloadOne(selected.id)
    })
  const closeReview = () => {
    const id = reviewId
    setReviewId(null)
    requestAnimationFrame(() => {
      Array.from(document.querySelectorAll<HTMLButtonElement>('[data-review-id]'))
        .find((button) => button.dataset.reviewId === id)
        ?.focus()
    })
  }
  const selectSeries = (key: string) => {
    if (key === currentKey) {
      setReviewId(null)
      return
    }
    const first = seriesList.find((item) => item.key === key)?.stages[0]
    if (first === undefined) return
    setSelectedId(first.file.id)
    setReviewId(null)
  }

  const delivery = (
    <Delivery
      sources={sources}
      results={results}
      groups={groups}
      misses={missCounts}
      currentKey={currentKey}
      reviewId={reviewId}
      onSeries={selectSeries}
      onCompare={(key) => {
        selectSeries(key)
        handoff.current = { mode: 'board' }
        setMode('board')
      }}
      onReview={(id) => {
        if (reviewId === id) {
          closeReview()
          return
        }
        setSelectedId(id)
        setReviewId(id)
        requestAnimationFrame(() => document.getElementById('build-title')?.focus())
      }}
      onDownload={(id) => attemptDownload(() => downloadOne(id))}
      onRemove={remove}
      review={
        selected?.ok && selected.id === reviewId ? (
          <Preview
            key={selected.id}
            file={selected.file}
            fields={fieldsById.get(selected.id) ?? []}
            locale={locale}
            bilingual={options.bilingual}
            onBack={closeReview}
            backLabel="收起核对"
            initialReviewOpen={(missCounts.get(selected.id) ?? 0) > 0}
          />
        ) : null
      }
    />
  )

  // 主区（spec §6.4.1）：词典失败 → 空态引导 → 解析失败 → 预览 → 等词典。
  // 写成带早返回的函数而不是多层嵌套三元：嵌套三元既难读，也可能撞上 lint 规则。
  const renderMain = () => {
    if (dictState.status === 'error') {
      // 词典失败：ErrorCard 在框外（spec §5.4 唯一例外）。没有文件时下面再放一扇“导入 .build”框，
      // 框内只有 DropZone hero（默认 pt-btn，本状态没有 pt-forge-btn）；有文件时同时保留结果列表。
      return (
        <>
          <ErrorCard
            title="词典没能加载"
            hint={
              <>
                无法加载词典，请重试或检查<span className="nw">网络连接</span>。
              </>
            }
            detail={dictState.error}
            action={{ label: '重新加载词典', onClick: retryDict }}
          />
          {!empty && mode === 'delivery' && delivery}
          {empty && (
            <PtFrame
              variant="hero"
              className="app__import"
              titlebar={{ title: IMPORT_TITLE, as: 'p' }}
            >
              <DropZone variant="hero" onFiles={onFiles} onPaste={onPaste} />
            </PtFrame>
          )}
        </>
      )
    }
    if (empty) {
      return (
        <EmptyState
          onFiles={onFiles}
          onPaste={onPaste}
          onExample={() =>
            onFiles(
              EXAMPLE_SERIES.map(
                (item) => new File([item.text], item.name, { type: 'application/json' }),
              ),
            )
          }
        />
      )
    }
    if (mode === 'delivery') return delivery
    if (selected !== null && !selected.ok) {
      return (
        <PtFrame titlebar={{ title: selected.name, fullText: selected.name, userText: true }}>
          <ErrorCard
            headingAs="h3"
            title="这个文件没法解析"
            hint="文件内容不是有效的 .build（JSON），可能未复制完整或选错了文件。"
            detail={selected.error}
            action={{ label: `移除 ${selected.name}`, onClick: () => remove(selected.id) }}
          />
        </PtFrame>
      )
    }
    if (selected?.ok) {
      if (mode === 'board' && currentSeries !== null) {
        return (
          <StageBoard
            key={currentSeries.key}
            series={currentSeries}
            allSeries={seriesList}
            fieldsById={fieldsById}
            locale={locale}
            bilingual={options.bilingual}
            initialState={boardStates.current.get(currentSeries.key)}
            onStateChange={(next) => {
              boardStates.current.set(currentSeries.key, next)
            }}
            onSeries={(key) => {
              const first = seriesList.find((item) => item.key === key)?.stages[0]
              if (first === undefined) return
              seriesHandoff.current = key
              setSelectedId(first.file.id)
            }}
            onOrder={(ids) =>
              setStageOrders((previous) => {
                const next = new Map(previous)
                if (ids === null) next.delete(currentSeries.key)
                else next.set(currentSeries.key, ids)
                return next
              })
            }
            onReview={(id) => {
              handoff.current = { mode: 'detail' }
              setSelectedId(id)
              setMode('detail')
            }}
          />
        )
      }
      return (
        <Preview
          key={selected.id}
          file={selected.file}
          fields={fieldsById.get(selected.id) ?? []}
          locale={locale}
          bilingual={options.bilingual}
          onBack={() => {
            const label = currentSeries?.stages.find(
              (stage) => stage.file.id === selected.id,
            )?.label
            handoff.current = { mode: 'board', label, fileId: selected.id }
            setMode('board')
          }}
        />
      )
    }
    const waiting = sources.find((source) => source.id === selectedId)?.name ?? ''
    return (
      <PtFrame titlebar={{ title: waiting, fullText: waiting, userText: true }}>
        <p className="app__hint" role="status">
          正在准备{locale === 'zh-CN' ? '简体' : '繁体'}中文词典…
        </p>
      </PtFrame>
    )
  }

  // 深入比较时保留文件切换；添加文件与导出始终放在结果区。
  const side = (
    <>
      <div className="app__rail-h">
        <span>本次文件</span>
        <span className="pt-num">{sources.length}</span>
      </div>
      <FileList
        sources={sources}
        results={results}
        misses={missCounts}
        selectedId={selectedId}
        stages={stagesList}
        groups={groups}
        currentKey={currentKey}
        onSelect={selectFile}
        onRemove={remove}
      />
    </>
  )

  return (
    <div className="pt-backdrop app">
      <a className="skip-link" href="#build-main">
        跳到主要内容
      </a>
      <SiteHeader active="build">
        {empty ? (
          <OptionsBar
            locale={locale}
            options={options}
            onLocale={setLocale}
            onOptions={setOptions}
          />
        ) : (
          <LocalePicker locale={locale} onLocale={setLocale} />
        )}
      </SiteHeader>
      <DictBadge state={dictState} onRetry={retryDict} />
      <div className="app__body">
        <main id="build-main" tabIndex={-1} className="app__main">
          <h1 className="visually-hidden">PoE2 构筑汉化</h1>
          {!empty && (
            <>
              <header className="delivery__head">
                <div>
                  <h2 id="delivery-title" className="pt-subhead pt-subhead--lg" tabIndex={-1}>
                    处理结果
                  </h2>
                  <p className="delivery__summary">
                    {dictState.status === 'ready' ? (
                      <>
                        <strong>{translated.length} 份可下载</strong>
                        <span>{locale === 'zh-CN' ? '国服简体' : '台服繁体'}</span>
                        <span>
                          {Array.from(missCounts.values()).reduce((sum, count) => sum + count, 0)}{' '}
                          处待核对，未收录保留原文
                        </span>
                      </>
                    ) : (
                      '等待词典就绪…'
                    )}
                  </p>
                  {dictState.status === 'ready' && sources.length > translated.length && (
                    <p className="app__export-error">
                      {sources.length - translated.length} 份解析失败，不会导出
                    </p>
                  )}
                </div>
                <div className="delivery__head-actions">
                  {mode !== 'delivery' && (
                    <button
                      type="button"
                      className="pt-btn pt-btn--quiet"
                      onClick={() => {
                        setReviewId(null)
                        handoff.current = { mode: 'delivery' }
                        setMode('delivery')
                      }}
                    >
                      返回处理结果
                    </button>
                  )}
                  <details className="delivery__add">
                    <summary>添加文件</summary>
                    <DropZone onFiles={onFiles} onPaste={onPaste} />
                  </details>
                </div>
              </header>
              <section className="app__export" aria-label="导出构筑">
                <div className="app__export-main">
                  <div>
                    <h2 className="visually-hidden">导出构筑</h2>
                    <p className="app__export-scope">{exportScope}</p>
                    <p className="app__export-note">
                      {options.bilingual ? '附英文原行' : '不附英文原行'} ·{' '}
                      {options.annotateUniques ? '补充传奇中文名' : '不补传奇中文名'}
                    </p>
                  </div>
                  <div className="app__export-actions">
                    <label className="app__scope-picker">
                      <span>下载范围</span>
                      <select
                        value={effectiveScope}
                        onChange={(event) => {
                          const value = event.target.value
                          if (value === 'series' || value === 'file' || value === 'all')
                            setDownloadScope(value)
                        }}
                      >
                        <option value="series" disabled={currentSeries === null}>
                          当前构筑
                        </option>
                        <option value="file" disabled={selected?.ok !== true}>
                          当前文件
                        </option>
                        <option value="all">全部构筑</option>
                      </select>
                    </label>
                    <PtForgeButton
                      aria-label="下载中文文件"
                      title={effectiveScope === 'all' ? downloadTitle : exportScope}
                      disabled={exportFiles.length === 0}
                      onClick={downloadSelectedScope}
                    >
                      <Icon name="download" size={18} />
                      下载 {exportFiles.length} 份
                    </PtForgeButton>
                  </div>
                </div>
                <p className="app__export-note">尚未在游戏里实测加载。请保留原文件备份。</p>
                {exportError && (
                  <p className="app__export-error" role="alert">
                    下载未能开始。文件和设置已保留，请再次点击下载。
                  </p>
                )}
                <div className="app__export-details">
                  <details className="app__export-options">
                    <summary>导出选项</summary>
                    <ExportOptions options={options} onOptions={setOptions} />
                    <p className="app__export-note">预览中的“对照 / 译文”只改变阅读方式。</p>
                  </details>
                  <details className="app__download-help">
                    <summary className="pt-textbtn pt-textbtn--underline">下载后怎么使用？</summary>
                    <p>
                      将 .build 文件放入文档目录下的 My Games / Path of Exile 2 /
                      BuildPlanner；多文件 ZIP 包请先解压。
                    </p>
                  </details>
                  {shown !== undefined && (
                    <details className="app__output">
                      <summary>查看实际导出内容</summary>
                      {exportFiles.length > 1 && (
                        <div className="app__output-pick">
                          <p>{`共 ${exportFiles.length} 份，当前显示第 ${shownIndex + 1} 份`}</p>
                          <select
                            aria-label="选择要查看的导出文件"
                            value={shown.file.id}
                            onChange={(event) => setOutputId(event.target.value)}
                          >
                            {exportFiles.map((item, index) => (
                              <option key={item.file.id} value={item.file.id}>
                                {item.label === null
                                  ? entryNames[index]
                                  : `${item.label} · ${entryNames[index]}`}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <p className="app__output-name">{entryNames[shownIndex]}</p>
                      <textarea
                        readOnly
                        rows={12}
                        aria-label="下载文件内容"
                        value={shown.file.output}
                      />
                    </details>
                  )}
                </div>
              </section>
            </>
          )}
          <div className="app__workspace" data-view={mode} data-empty={empty}>
            {!empty && mode !== 'delivery' && (
              <aside id="app-side" className="app__side" aria-label="导入文件">
                <div className="app__side-inner">{side}</div>
              </aside>
            )}
            <div className="app__content">{renderMain()}</div>
          </div>
        </main>
      </div>
      {/* Toast 自带一个始终渲染的空容器承载 role="status"，这里不再按 toast !== null 整体卸载/挂载——
          那样每次都是一个新 live region，读屏不保证追踪到。 */}
      <Toast message={toast?.message ?? null} eventId={toast?.id ?? 0} onClose={closeToast} />
    </div>
  )
}
