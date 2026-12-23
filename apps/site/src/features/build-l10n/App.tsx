// 构筑汉化页（DESIGN.md §6.2，1:1 对齐 Phase 0 v4.5 封板原型 v45-03-build-paperdoll.png）：
// 1) 导入有效 .build 后，顶部收为一体化紧凑锻铁交付条（无裸原生 <select>、全宽追加/粘贴抽屉、居中辅助行）
// 2) 下方三切签铺满 1232px 全宽工作区：默认直出「角色配装槽位盘」，可无损互切「全阶段总览表」与「文件清单与逐项核对」
// 3) 保留全部构筑解析、分组排序、失败文件隔离不导出、真实导出预览、离线零上传、焦点交接与 Toast 读屏播报契约
import type { Locale } from '@poe2-tools/build-core'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../shared/components/Icon'
import { cx } from '../../shared/components/Motif'
import { PtForgeButton } from '../../shared/components/PtForgeButton'
import { PtFrame } from '../../shared/components/PtFrame'
import { PtPanel } from '../../shared/components/PtPanel'
import { SiteFooter } from '../../shared/components/SiteFooter'
import { SiteHeader } from '../../shared/components/SiteHeader'
import { createDictLoader, type FetchJson, type LoadedDict } from '../../shared/dict/loadDict'
import { ForgeAtmosphere } from '../../shared/vfx/ForgeAtmosphere'
import { TorchLayer } from '../../shared/vfx/TorchLayer'
import { consumeBuildHandoff } from '../item-altar/clipboard'
import { Delivery } from './components/Delivery'
import { DropZone } from './components/DropZone'
import { EmptyState } from './components/EmptyState'
import { displayOrder, fileGroups } from './components/fileGroups'
import { ExportOptions, LocalePicker, OptionsBar } from './components/OptionsBar'
import { Toast } from './components/Toast'
import { saveBlob, textBlob, uniqueNames, zipBlob, zipName } from './download/download'
import { EXAMPLE_SERIES } from './example'
import { type FileReadFailure, pastedSource, readFilesSettled } from './files/readSources'
import { buildFieldRows } from './preview/fields'
import { collectMisses } from './preview/locate'
import { Preview } from './preview/Preview'
import { SeriesSwitch } from './stages/board/BoardHead'
import { buildSlices } from './stages/paperdoll/slices'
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

type WorkspaceMode = 'paperdoll' | 'overview' | 'files' | 'detail'
type BarPanel = 'options' | 'help' | 'output' | null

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
      <div className="app__dictbar-inner">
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
  // 下载后的落地引导条。onClose 必须是稳定身份：Toast 用它做自动消失的定时器依赖。
  const [toast, setToast] = useState<{ message: string; id: number } | null>(null)
  const toastSequence = useRef(0)
  const notifyDownload = (message: string) => {
    toastSequence.current += 1
    setToast({ message, id: toastSequence.current })
  }
  const closeToast = useCallback(() => {
    setToast(null)
  }, [])
  // DESIGN §6.2：导入有效 .build 后默认直出「角色配装槽位盘」，可无损切换「全阶段总览表」与「文件清单与逐项核对」
  const [mode, setMode] = useState<WorkspaceMode>('paperdoll')
  const [returnTab, setReturnTab] = useState<'paperdoll' | 'overview'>('paperdoll')
  const [reviewId, setReviewId] = useState<string | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const detailReturnSource = useRef<'timeline' | 'inspector' | 'board' | undefined>(undefined)
  const [downloadScope, setDownloadScope] = useState<'series' | 'file' | 'all'>('series')
  const [addOpen, setAddOpen] = useState(false)
  const [pasteDraft, setPasteDraft] = useState('')
  const [readFailures, setReadFailures] = useState<FileReadFailure[]>([])
  const [confirmClear, setConfirmClear] = useState(false)
  const [mobileOptsOpen, setMobileOptsOpen] = useState(false)
  const [pendingUserReads, setPendingUserReads] = useState(0)
  const pendingUserReadsRef = useRef(0)
  const workspaceGenRef = useRef(0)
  const clearTriggerRef = useRef<HTMLButtonElement>(null)
  const readBatchSeq = useRef(0)
  // 按文件名记录最新批次的读取结果，既防止较早失败晚归误报已补传文件，也防止无关文件成功吞掉未补传失读
  const latestReadByName = useRef<Map<string, { batchId: number; ok: boolean }>>(new Map())
  const seriesMissCursor = useRef(0)
  const otherMissCursor = useRef(0)
  const [openPanel, setOpenPanel] = useState<BarPanel>(null)
  const [stageOrders, setStageOrders] = useState<ReadonlyMap<string, readonly string[]>>(
    () => new Map(),
  )
  // 实时跟踪当前是否已有文件，杜绝慢速异步导入闭包误判为空态并覆盖用户已打开的核对
  const hasSourcesRef = useRef(false)
  hasSourcesRef.current = sources.length > 0
  // 视图互换时旧区域卸载，切换前记下焦点落点，提交 DOM 后交接
  const handoff = useRef<{
    mode: WorkspaceMode
    label?: string | undefined
    fileId?: string | undefined
    source?: 'timeline' | 'inspector' | 'board' | undefined
  } | null>(null)
  // 按构筑系列 key 记住配装盘阶段与选中槽位、总览表展开格与横滚位置，切服或核对返回后无损恢复
  const boardStates = useRef<Map<string, StageBoardState>>(new Map())
  // 切构筑后交回焦点
  const seriesHandoff = useRef<string | null>(null)
  // 重试加载词典结束后交焦点（成功交主区标题，再次失败交回重试按钮避免落到 BODY）
  const retryHandoff = useRef(false)
  const retryDict = () => {
    retryHandoff.current = true
    setReloadKey((n) => n + 1)
  }
  // “查看实际导出内容”中用户选看的文件
  const [outputId, setOutputId] = useState<string | null>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey 用于显式重跑一次词典加载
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
    const active = document.activeElement
    if (active !== null && active !== document.body) return
    if (dictState.status === 'error') {
      const retryBtn =
        document.querySelector<HTMLButtonElement>('.app__error .pt-btn') ??
        document.querySelector<HTMLButtonElement>('button[aria-label="重试加载词典"]')
      retryBtn?.focus()
      return
    }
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
    if (mode === 'files') {
      document.getElementById('delivery-title')?.focus()
      return
    }
    if (mode === 'detail') {
      document.getElementById('build-title')?.focus()
      return
    }
    if (target.fileId !== undefined && target.source !== undefined) {
      for (const button of document.querySelectorAll<HTMLButtonElement>(
        'button[data-review-file-id][data-review-source]',
      )) {
        if (
          button.dataset.reviewFileId === target.fileId &&
          button.dataset.reviewSource === target.source
        ) {
          button.focus()
          return
        }
      }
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
    if (target.label !== undefined) {
      const name = `逐项核对 ${target.label}`
      for (const button of document.querySelectorAll<HTMLButtonElement>('button[aria-label]')) {
        if (button.getAttribute('aria-label') === name) {
          button.focus()
          return
        }
      }
    }
    document.getElementById('delivery-title')?.focus()
  }, [mode])

  // 承接从首页 Ctrl+V 分流带入的官方 .build 内容（一次性消费 sessionStorage，刷新不重复注入）
  useEffect(() => {
    const handedOff = consumeBuildHandoff()
    if (handedOff === null) return
    const next = pastedSource(handedOff.text, 1)
    hasSourcesRef.current = true
    setPasteCount(1)
    setSources([next])
    setSelectedId(next.id)
    setMode('paperdoll')
    setReviewId(null)
    setDetailId(null)
  }, [])

  // 兜底：拖到 DropZone 区域外松手时避免浏览器直接导航离开页面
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
  const fieldsById = useMemo(
    () =>
      new Map(
        results.flatMap((result) =>
          result.ok ? [[result.id, buildFieldRows(result.file, options.bilingual)] as const] : [],
        ),
      ),
    [results, options.bilingual],
  )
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
  const rawSelected = results.find((result) => result.id === selectedId) ?? null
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
  // 混合导入“损坏文件 + 有效文件”时，当前构筑与当前文件同步回落到首个有效构筑首文件，杜绝脱节与“当前文件”误禁用
  const activeSeries = currentSeries ?? seriesList[0] ?? null
  const activeSeriesFirstId = activeSeries?.stages[0]?.file.id
  const selected =
    rawSelected?.ok === true
      ? rawSelected
      : activeSeriesFirstId !== undefined
        ? (results.find((result) => result.id === activeSeriesFirstId) ?? null)
        : rawSelected
  const reviewResult = results.find((result) => result.id === reviewId) ?? null
  const effectiveReviewId = reviewResult?.ok ? reviewResult.id : null
  const detailResult = results.find((result) => result.id === detailId) ?? null
  const currentKey = activeSeries?.key

  useEffect(() => {
    if (currentKey === undefined || seriesHandoff.current !== currentKey) return
    seriesHandoff.current = null
    document.querySelector<HTMLInputElement>('input[name="stage-series"]:checked')?.focus()
  }, [currentKey])

  const groups = useMemo(
    () => fileGroups(sources, results, seriesList),
    [sources, results, seriesList],
  )

  const addSources = (added: SourceFile[]) => {
    if (added.length === 0) return
    const wasEmpty = !hasSourcesRef.current
    hasSourcesRef.current = true
    if (wasEmpty) {
      setMode('paperdoll')
      setReviewId(null)
      setDetailId(null)
    }
    setSources((previous) => [...previous, ...added])
    setSelectedId((current) => current ?? added[0]?.id ?? null)
  }
  const onFiles = (files: File[], origin: 'example' | 'user' = 'user') => {
    const gen = workspaceGenRef.current
    const batchId = readBatchSeq.current + 1
    readBatchSeq.current = batchId
    if (origin === 'user') {
      pendingUserReadsRef.current += 1
      setPendingUserReads(pendingUserReadsRef.current)
    }
    void readFilesSettled(files, origin)
      .then(({ sources: loaded, failures }) => {
        // 若用户在异步读取期间已清空工作区，整批丢弃过期结果与过期失读；同代并发批次仍正常累加
        if (gen !== workspaceGenRef.current) return
        if (loaded.length > 0) addSources(loaded)
        const outcomeMap = latestReadByName.current
        const succeededNames = new Set<string>()
        for (const item of loaded) {
          const prev = outcomeMap.get(item.name)
          if (prev === undefined || prev.batchId <= batchId) {
            outcomeMap.set(item.name, { batchId, ok: true })
            succeededNames.add(item.name)
          }
        }
        const activeFailures: FileReadFailure[] = []
        const batchFailureNames = new Set<string>()
        for (const item of failures) {
          if (batchFailureNames.has(item.name)) continue
          const prev = outcomeMap.get(item.name)
          // 若同名文件已在更晚的批次中补传成功，则忽略过期的旧失读，避免诱导重复导入
          if (prev?.ok && prev.batchId > batchId) continue
          if (prev === undefined || prev.batchId <= batchId) {
            outcomeMap.set(item.name, { batchId, ok: false })
          }
          batchFailureNames.add(item.name)
          activeFailures.push(item)
        }
        if (succeededNames.size > 0 || activeFailures.length > 0) {
          setReadFailures((previous) => {
            // 仅清除本批次已成功补传的同名失读，绝不因无关文件成功吞掉尚未补传的失读提示
            const kept = previous.filter((item) => !succeededNames.has(item.name))
            const seen = new Set(kept.map((item) => item.name))
            const next = [...kept]
            for (const item of activeFailures) {
              if (seen.has(item.name)) continue
              seen.add(item.name)
              next.push(item)
            }
            return next
          })
        }
      })
      .finally(() => {
        if (origin === 'user') {
          pendingUserReadsRef.current = Math.max(0, pendingUserReadsRef.current - 1)
          setPendingUserReads(pendingUserReadsRef.current)
        }
      })
  }
  const performClear = () => {
    workspaceGenRef.current += 1
    readBatchSeq.current += 1
    hasSourcesRef.current = false
    latestReadByName.current.clear()
    boardStates.current.clear()
    detailReturnSource.current = undefined
    handoff.current = null
    seriesHandoff.current = null
    seriesMissCursor.current = 0
    otherMissCursor.current = 0
    setSources([])
    setSelectedId(null)
    setMode('paperdoll')
    setReturnTab('paperdoll')
    setReviewId(null)
    setDetailId(null)
    setDownloadScope('series')
    setAddOpen(false)
    setPasteDraft('')
    setReadFailures([])
    setOpenPanel(null)
    setStageOrders(new Map())
    setOutputId(null)
    setExportError(false)
    setToast(null)
    setPasteCount(0)
    setConfirmClear(false)
    setMobileOptsOpen(false)
    requestAnimationFrame(() => {
      document.getElementById('file-input')?.focus()
    })
  }
  const needsClearConfirm =
    sources.some((s) => s.origin !== 'example') || pendingUserReads > 0 || pasteDraft.trim() !== ''
  const requestClear = () => {
    if (!needsClearConfirm) {
      performClear()
      return
    }
    setConfirmClear((open) => !open)
  }
  const dismissReadFailures = () => {
    setReadFailures([])
    requestAnimationFrame(() => {
      const target =
        document.getElementById('file-input') ??
        document.getElementById('delivery-title') ??
        document.getElementById('build-main')
      target?.focus()
    })
  }
  const onPaste = (text: string) => {
    const wasEmpty = !hasSourcesRef.current
    const n = pasteCount + 1
    setPasteCount(n)
    addSources([pastedSource(text, n)])
    if (wasEmpty) {
      requestAnimationFrame(() => {
        if (document.activeElement === null || document.activeElement === document.body) {
          document.getElementById('delivery-title')?.focus()
        }
      })
    }
  }

  const remove = (id: string) => {
    const order = displayOrder(groups, sources)
    const index = Math.max(0, order.indexOf(id))
    const rest = order.filter((item) => item !== id)
    const remaining = sources.filter((source) => source.id !== id)
    hasSourcesRef.current = remaining.length > 0
    setSources(remaining)
    if (remaining.length === 0) {
      setMode('paperdoll')
      setAddOpen(false)
      setOpenPanel(null)
      setDetailId(null)
    }
    if (reviewId === id) setReviewId(null)
    if (detailId === id) setDetailId(null)
    if (selectedId === id || selected?.id === id) {
      // 优先落在相邻的有效文件，避免落到损坏文件触发“当前文件”偷偷扩大成“全部构筑”ZIP
      const okIds = new Set(translated.map((file) => file.id))
      const start = Math.min(index, rest.length - 1)
      let nextSelected: string | null = null
      for (let i = start; i >= 0 && i < rest.length; i += 1) {
        const candidate = rest[i]
        if (candidate !== undefined && okIds.has(candidate)) {
          nextSelected = candidate
          break
        }
      }
      if (nextSelected === null) {
        for (let i = start - 1; i >= 0; i -= 1) {
          const candidate = rest[i]
          if (candidate !== undefined && okIds.has(candidate)) {
            nextSelected = candidate
            break
          }
        }
      }
      setSelectedId(nextSelected ?? rest[start] ?? null)
    }
    requestAnimationFrame(() => {
      if (remaining.length === 0) {
        document.getElementById('file-input')?.focus()
        return
      }
      const nextId = rest[Math.min(index, rest.length - 1)]
      const row = Array.from(document.querySelectorAll<HTMLElement>('.delivery__file')).find(
        (item) => item.dataset.fileId === nextId,
      )
      if (row !== undefined) {
        row.querySelector<HTMLButtonElement>('button')?.focus()
        return
      }
      document.getElementById('delivery-title')?.focus()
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

  const downloadTitle =
    translated.length === 0
      ? '先导入 .build 文件'
      : translated.length === 1
        ? `下载 ${translated[0]?.name ?? ''}`
        : `打包下载 ${translated.length} 个文件（${zipName(locale)}）`

  const empty = sources.length === 0
  const hasUniqueNames =
    dictState.status === 'ready' &&
    dictState.dict.locale === locale &&
    dictState.dict.index.uniques.size > 0
  const failedCount = dictState.status === 'ready' ? sources.length - translated.length : 0
  const activeStageIds = useMemo(
    () => new Set(activeSeries?.stages.map((stage) => stage.file.id) ?? []),
    [activeSeries],
  )
  const seriesMisses = useMemo(
    () =>
      (activeSeries?.stages ?? []).reduce(
        (sum, stage) => sum + (missCounts.get(stage.file.id) ?? 0),
        0,
      ),
    [activeSeries, missCounts],
  )
  const otherMissFiles = useMemo(
    () =>
      results.filter(
        (result) =>
          result.ok && (missCounts.get(result.id) ?? 0) > 0 && !activeStageIds.has(result.id),
      ),
    [results, missCounts, activeStageIds],
  )
  const otherMisses = useMemo(
    () => otherMissFiles.reduce((sum, result) => sum + (missCounts.get(result.id) ?? 0), 0),
    [otherMissFiles, missCounts],
  )
  const modStats = useMemo(() => {
    const scopeFiles =
      activeSeries !== null ? activeSeries.stages.map((stage) => stage.file) : translated
    let modTranslated = 0
    let modCandidates = 0
    for (const file of scopeFiles) {
      modTranslated += file.report.modTranslated
      modCandidates += file.report.modCandidates
    }
    return { modTranslated, modCandidates }
  }, [activeSeries, translated])
  const activeSliceInfo = useMemo(
    () =>
      activeSeries !== null && activeSeries.stages.length === 1
        ? buildSlices(activeSeries.stages)
        : null,
    [activeSeries],
  )
  const singleFileIntervals = activeSliceInfo?.isSingleFileInterval
    ? activeSliceInfo.slices.length
    : 0

  // 范围由用户显式选择，不随阅读视图改变。当前构筑/当前文件不可用时回落至“全部构筑”。
  const effectiveScope =
    (downloadScope === 'series' && activeSeries === null) ||
    (downloadScope === 'file' && selected?.ok !== true)
      ? 'all'
      : downloadScope
  const exportFiles =
    effectiveScope === 'all'
      ? ordered.map((file) => ({ file, label: null }))
      : effectiveScope === 'series' && activeSeries !== null
        ? activeSeries.stages.map((stage) => ({ file: stage.file, label: stage.label }))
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
          : effectiveScope === 'series' && activeSeries !== null
            ? singleFileIntervals > 1
              ? `当前构筑 · 1 份文件（${singleFileIntervals} 个等级段）`
              : activeSeries.stages.length > 1
                ? `当前构筑 · ${activeSeries.stages.length} 个阶段`
                : '当前构筑 · 1 份文件'
            : `当前文件 · ${selected?.name ?? ''}`

  const downloadSelectedScope = () =>
    attemptDownload(() => {
      if (effectiveScope === 'all') downloadAll()
      else if (effectiveScope === 'series' && activeSeries !== null) downloadSeries(activeSeries)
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
    seriesHandoff.current = key
    setSelectedId(first.file.id)
    setReviewId(null)
    if (mode === 'detail') {
      setDetailId(null)
      setMode(returnTab)
    }
  }

  // 当所有文件均无法解析（或词典加载中/失败）时自动落在文件清单，绝不把错误藏在配装盘后
  const effectiveMode: WorkspaceMode =
    dictState.status !== 'ready' || translated.length === 0
      ? 'files'
      : mode === 'detail' && detailResult?.ok !== true
        ? activeSeries !== null
          ? 'paperdoll'
          : 'files'
        : mode

  const openDetailReview = (
    id: string,
    from: 'paperdoll' | 'overview',
    source?: 'timeline' | 'inspector' | 'board',
  ) => {
    detailReturnSource.current = source
    setReturnTab(from)
    handoff.current = { mode: 'detail' }
    setDetailId(id)
    setMode('detail')
  }

  const jumpToSeriesMiss = () => {
    if (effectiveMode === 'paperdoll') {
      const btn = document.querySelector<HTMLButtonElement>('.paperdoll__miss-jump')
      if (btn !== null) {
        btn.click()
        return
      }
    }
    const missStages = (activeSeries?.stages ?? []).filter(
      (stage) => (missCounts.get(stage.file.id) ?? 0) > 0,
    )
    if (missStages.length === 0) return
    const currentIdx =
      effectiveMode === 'files' && effectiveReviewId !== null
        ? missStages.findIndex((stage) => stage.file.id === effectiveReviewId)
        : -1
    const nextIdx =
      currentIdx >= 0
        ? (currentIdx + 1) % missStages.length
        : seriesMissCursor.current % missStages.length
    const target = missStages[nextIdx]
    if (target !== undefined) {
      seriesMissCursor.current = (nextIdx + 1) % missStages.length
      // 仅展开核对内容，不改写当前选中的下载构筑或当前文件
      setReviewId(target.file.id)
      setMode('files')
      requestAnimationFrame(() => document.getElementById('build-title')?.focus())
    }
  }

  const jumpToOtherMiss = () => {
    if (otherMissFiles.length === 0) return
    const currentIdx =
      effectiveMode === 'files' && effectiveReviewId !== null
        ? otherMissFiles.findIndex((item) => item.id === effectiveReviewId)
        : -1
    const nextIdx =
      currentIdx >= 0
        ? (currentIdx + 1) % otherMissFiles.length
        : otherMissCursor.current % otherMissFiles.length
    const target = otherMissFiles[nextIdx]
    if (target?.ok) {
      otherMissCursor.current = (nextIdx + 1) % otherMissFiles.length
      // 仅在文件清单展开对应核对，绝不偷改导出所用的选中构筑/文件
      setReviewId(target.id)
      setMode('files')
      requestAnimationFrame(() => document.getElementById('build-title')?.focus())
    }
  }

  const delivery = (
    <section
      className="pt-altar build-files-panel vfx-panel-enter"
      data-vfx-torch=""
      aria-label="文件清单与逐项核对"
    >
      <TorchLayer />
      <Delivery
        sources={sources}
        results={results}
        groups={groups}
        misses={missCounts}
        currentKey={currentKey}
        reviewId={effectiveReviewId}
        onSeries={selectSeries}
        onCompare={(key) => {
          selectSeries(key)
          handoff.current = { mode: 'paperdoll' }
          setMode('paperdoll')
        }}
        onReview={(id) => {
          if (effectiveReviewId === id) {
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
          reviewResult?.ok ? (
            <Preview
              key={reviewResult.id}
              file={reviewResult.file}
              fields={fieldsById.get(reviewResult.id) ?? []}
              locale={locale}
              bilingual={options.bilingual}
              onBack={closeReview}
              backLabel="收起核对"
              initialReviewOpen={(missCounts.get(reviewResult.id) ?? 0) > 0}
            />
          ) : null
        }
      />
    </section>
  )

  const togglePanel = (panel: Exclude<BarPanel, null>) => {
    setOpenPanel((current) => (current === panel ? null : panel))
  }

  const renderMain = () => {
    if (dictState.status === 'error') {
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
          {!empty && delivery}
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
              'example',
            )
          }
        />
      )
    }
    if (effectiveMode === 'files') return delivery
    if (effectiveMode === 'detail' && detailResult?.ok) {
      return (
        <Preview
          key={detailResult.id}
          file={detailResult.file}
          fields={fieldsById.get(detailResult.id) ?? []}
          locale={locale}
          bilingual={options.bilingual}
          backLabel={returnTab === 'overview' ? '返回全阶段总览表' : '返回角色配装盘'}
          onBack={() => {
            const label = activeSeries?.stages.find(
              (stage) => stage.file.id === detailResult.id,
            )?.label
            handoff.current = {
              mode: returnTab,
              label,
              fileId: detailResult.id,
              source: detailReturnSource.current,
            }
            setMode(returnTab)
          }}
        />
      )
    }
    if (activeSeries !== null && (effectiveMode === 'paperdoll' || effectiveMode === 'overview')) {
      return (
        <StageBoard
          key={activeSeries.key}
          series={activeSeries}
          allSeries={seriesList}
          fieldsById={fieldsById}
          locale={locale}
          bilingual={options.bilingual}
          embedded
          view={effectiveMode === 'overview' ? 'table' : 'paperdoll'}
          onViewChange={(next) => setMode(next === 'table' ? 'overview' : 'paperdoll')}
          initialState={boardStates.current.get(activeSeries.key)}
          onStateChange={(next) => {
            boardStates.current.set(activeSeries.key, next)
          }}
          onSeries={selectSeries}
          onSelectFile={(fileId) => setSelectedId(fileId)}
          onOrder={(ids) =>
            setStageOrders((previous) => {
              const next = new Map(previous)
              if (ids === null) next.delete(activeSeries.key)
              else next.set(activeSeries.key, ids)
              return next
            })
          }
          onReview={(id, source) =>
            openDetailReview(id, effectiveMode === 'overview' ? 'overview' : 'paperdoll', source)
          }
        />
      )
    }
    return delivery
  }

  const barTitle =
    dictState.status === 'error'
      ? `词典加载失败（已保留 ${sources.length} 份文件）`
      : dictState.status === 'loading'
        ? `构筑文件处理中（${sources.length} 份）`
        : activeSeries !== null
          ? `${activeSeries.title}（${translated.length} 份构筑文件已就绪）`
          : `构筑文件待核查（${sources.length} 份）`

  const mobileOptsEffective =
    mobileOptsOpen || dictState.status === 'error' || openPanel !== null || confirmClear

  return (
    <div className="pt-backdrop app">
      <ForgeAtmosphere />
      <a className="skip-link" href="#build-main">
        跳到主要内容
      </a>
      <SiteHeader active="build" />
      <div className="app__body">
        <main id="build-main" tabIndex={-1} className="app__main">
          <h1 className="visually-hidden">PoE2 构筑汉化</h1>

          <div className={cx('app__status-strip', empty && 'app__status-strip--empty')}>
            <DictBadge state={dictState} onRetry={retryDict} />
            {empty && (
              <OptionsBar
                hasUniqueNames={hasUniqueNames}
                locale={locale}
                options={options}
                onLocale={setLocale}
                onOptions={setOptions}
              />
            )}
          </div>

          {readFailures.length > 0 && (
            <div className="pt-panel pt-panel--card app__read-error" role="alert">
              <div className="app__read-error-body">
                <Icon name="warning" size={18} />
                <p className="app__read-error-text">
                  以下 {readFailures.length} 份文件未能读取（文件可能已移动、被删除或无权限）：
                  <span className="app__read-error-names">
                    {readFailures.map((item) => item.name).join('、')}
                  </span>
                  。其余已读取文件已保留，请重新选择未读入的文件。
                </p>
              </div>
              <button
                type="button"
                className="pt-btn pt-btn--quiet pt-btn--xs app__read-error-close"
                onClick={dismissReadFailures}
              >
                关闭提示
              </button>
            </div>
          )}

          {!empty && (
            <>
              {/* 一体化紧凑锻铁交付条（对齐 v45-03-build-paperdoll.png，零裸 <select>） */}
              <section
                className={cx(
                  'pt-altar build-bar',
                  !mobileOptsEffective && 'build-bar--compact-mobile',
                )}
                data-vfx-torch=""
                aria-label="导出构筑"
              >
                <TorchLayer />
                <div className="build-bar__top">
                  <div className="build-bar__heading">
                    <h2
                      id="delivery-title"
                      className="pt-stagehead build-bar__title"
                      tabIndex={-1}
                      data-user-text={activeSeries !== null ? '' : undefined}
                    >
                      {barTitle}
                    </h2>
                    <div className="build-bar__meta">
                      {dictState.status === 'ready' ? (
                        <>
                          <strong className="build-bar__ready-count pt-num">
                            {translated.length} 份可下载
                          </strong>
                          {modStats.modCandidates > 0 ? (
                            <span className="build-bar__mod-stats">
                              词缀命中{' '}
                              <b className="pt-num">
                                {modStats.modTranslated}/{modStats.modCandidates}
                              </b>
                            </span>
                          ) : translated.length > 0 ? (
                            <span className="build-bar__mod-stats">无编号词缀</span>
                          ) : null}
                          <span>{locale === 'zh-CN' ? '国服简体' : '台服繁体'}</span>
                          {seriesMisses > 0 ? (
                            <button
                              type="button"
                              className="build-bar__miss-pill pt-num"
                              data-quiet="true"
                              onClick={jumpToSeriesMiss}
                            >
                              {otherMisses > 0
                                ? `本构筑待核对 ${seriesMisses} 处 ↓`
                                : `待核对 ${seriesMisses} 处 ↓`}
                            </button>
                          ) : otherMisses > 0 ? (
                            <span>本构筑无待核对</span>
                          ) : (
                            <span>无待核对，未收录保留原文</span>
                          )}
                          {otherMisses > 0 && (
                            <button
                              type="button"
                              className="build-bar__miss-pill pt-num"
                              data-quiet="true"
                              onClick={jumpToOtherMiss}
                            >
                              {seriesMisses > 0
                                ? `其他构筑另有 ${otherMisses} 处`
                                : `其他构筑待核对 ${otherMisses} 处`}
                            </button>
                          )}
                          {failedCount > 0 && (
                            <button
                              type="button"
                              className="build-bar__fail-pill pt-num"
                              data-quiet="true"
                              onClick={() => setMode('files')}
                            >
                              {failedCount} 份解析失败，不会导出
                            </button>
                          )}
                          <span className="build-bar__caveat">
                            尚未在游戏里实测加载。请保留原文件备份。
                          </span>
                        </>
                      ) : dictState.status === 'error' ? (
                        <span>词典加载失败，已保留导入文件，请重试加载词典</span>
                      ) : (
                        <span>等待词典就绪…</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="build-bar__controls">
                  <div className="build-bar__segs">
                    <LocalePicker locale={locale} onLocale={setLocale} labels="full" />
                    <div
                      className="pt-seg build-bar__scope"
                      role="radiogroup"
                      aria-label="下载范围"
                    >
                      <label className={cx('pt-seg__item', activeSeries === null && 'is-disabled')}>
                        <input
                          type="radio"
                          name="download-scope"
                          value="series"
                          className="visually-hidden"
                          disabled={activeSeries === null}
                          checked={effectiveScope === 'series'}
                          onChange={() => setDownloadScope('series')}
                        />
                        <span>
                          当前构筑
                          {activeSeries !== null && activeSeries.stages.length > 1
                            ? `（${activeSeries.stages.length}份）`
                            : singleFileIntervals > 1
                              ? `（${singleFileIntervals}段）`
                              : ''}
                        </span>
                      </label>
                      <label className={cx('pt-seg__item', selected?.ok !== true && 'is-disabled')}>
                        <input
                          type="radio"
                          name="download-scope"
                          value="file"
                          className="visually-hidden"
                          disabled={selected?.ok !== true}
                          checked={effectiveScope === 'file'}
                          onChange={() => setDownloadScope('file')}
                        />
                        <span>当前文件</span>
                      </label>
                      <label className="pt-seg__item">
                        <input
                          type="radio"
                          name="download-scope"
                          value="all"
                          className="visually-hidden"
                          checked={effectiveScope === 'all'}
                          onChange={() => setDownloadScope('all')}
                        />
                        <span>全部构筑</span>
                      </label>
                    </div>
                  </div>

                  <div className="build-bar__actions">
                    <PtForgeButton
                      aria-label="下载中文文件"
                      title={effectiveScope === 'all' ? downloadTitle : exportScope}
                      disabled={exportFiles.length === 0}
                      onClick={downloadSelectedScope}
                    >
                      <Icon name="download" size={18} />
                      <span>
                        {exportFiles.length > 1
                          ? `下载中文构筑（${exportFiles.length} 份）`
                          : `下载 ${exportFiles.length} 份`}
                      </span>
                    </PtForgeButton>
                    <button
                      type="button"
                      className={cx('pt-btn build-bar__add-btn', addOpen && 'is-active')}
                      aria-expanded={addOpen}
                      aria-controls={addOpen ? 'build-add-drawer' : undefined}
                      onClick={() => setAddOpen((v) => !v)}
                    >
                      <span>{addOpen ? '收起追加面板' : '追加 / 粘贴 .build'}</span>
                    </button>
                    <button
                      type="button"
                      className="pt-btn build-bar__mobile-toggle"
                      aria-expanded={mobileOptsEffective}
                      onClick={() => setMobileOptsOpen((v) => !v)}
                    >
                      {mobileOptsEffective ? '收起设置' : '语言与导出设置'}
                    </button>
                  </div>
                </div>

                {exportError && (
                  <p className="app__export-error" role="alert">
                    下载未能开始。文件和设置已保留，请再次点击下载。
                  </p>
                )}

                <div className="build-bar__foot">
                  <p className="build-bar__scope-desc">
                    <span>{exportScope}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {options.bilingual ? '附英文原行' : '不附英文原行'} ·{' '}
                      {!hasUniqueNames
                        ? '传奇名保留英文'
                        : options.annotateUniques
                          ? '补充传奇中文名'
                          : '不补传奇中文名'}
                    </span>
                  </p>
                  <div className="build-bar__toggles">
                    <button
                      type="button"
                      className="pt-btn pt-btn--quiet pt-btn--xs build-bar__toggle build-bar__toggle--gold"
                      aria-expanded={openPanel === 'help'}
                      aria-controls={openPanel === 'help' ? 'build-panel-help' : undefined}
                      onClick={() => togglePanel('help')}
                    >
                      下载后怎么使用？
                    </button>
                    <button
                      type="button"
                      className="pt-btn pt-btn--quiet pt-btn--xs build-bar__toggle"
                      aria-expanded={openPanel === 'options'}
                      aria-controls={openPanel === 'options' ? 'build-panel-options' : undefined}
                      onClick={() => togglePanel('options')}
                    >
                      导出选项
                    </button>
                    {shown !== undefined && (
                      <button
                        type="button"
                        className="pt-btn pt-btn--quiet pt-btn--xs build-bar__toggle"
                        aria-expanded={openPanel === 'output'}
                        aria-controls={openPanel === 'output' ? 'build-panel-output' : undefined}
                        onClick={() => togglePanel('output')}
                      >
                        查看实际导出内容
                      </button>
                    )}
                    <span className="build-bar__foot-sep" aria-hidden="true" />
                    <button
                      ref={clearTriggerRef}
                      type="button"
                      className="pt-btn pt-btn--quiet pt-btn--xs build-bar__toggle build-bar__toggle--clear"
                      aria-expanded={needsClearConfirm ? confirmClear : undefined}
                      aria-controls={confirmClear ? 'build-clear-confirm' : undefined}
                      onClick={requestClear}
                    >
                      清空 / 换新构筑
                    </button>
                  </div>
                </div>

                {confirmClear && (
                  <section
                    id="build-clear-confirm"
                    className="pt-forge-well build-bar__confirm vfx-drawer-enter"
                    aria-label="确认清空构筑"
                  >
                    <p className="build-bar__confirm-text">
                      当前共有 <b className="pt-num">{sources.length}</b> 份文件
                      {pasteDraft.trim() !== '' ? '与未提交粘贴内容' : ''}
                      {pendingUserReads > 0 ? '（另有文件读取中）' : ''}
                      ，清空后将回到导入页。
                    </p>
                    <div className="build-bar__confirm-actions">
                      <button
                        type="button"
                        className="pt-btn pt-btn--danger pt-btn--sm"
                        onClick={performClear}
                      >
                        确认清空
                      </button>
                      <button
                        type="button"
                        className="pt-btn pt-btn--quiet pt-btn--sm"
                        onClick={() => {
                          setConfirmClear(false)
                          clearTriggerRef.current?.focus()
                        }}
                      >
                        取消
                      </button>
                    </div>
                  </section>
                )}

                {openPanel === 'options' && (
                  <div
                    id="build-panel-options"
                    className="pt-forge-well build-bar__subpanel vfx-drawer-enter"
                  >
                    <ExportOptions
                      hasUniqueNames={hasUniqueNames}
                      options={options}
                      onOptions={setOptions}
                    />
                    <p className="app__export-note">预览中的“对照 / 译文”只改变阅读方式。</p>
                  </div>
                )}

                {openPanel === 'help' && (
                  <div
                    id="build-panel-help"
                    className="pt-forge-well build-bar__subpanel vfx-drawer-enter"
                  >
                    <p className="app__export-note">
                      将 <code className="build-code">.build</code> 文件放入文档目录下的{' '}
                      <code className="build-code">My Games / Path of Exile 2 / BuildPlanner</code>
                      ；多文件 ZIP 包请先解压。
                    </p>
                  </div>
                )}

                {openPanel === 'output' && shown !== undefined && (
                  <div
                    id="build-panel-output"
                    className="pt-forge-well build-bar__subpanel app__output vfx-drawer-enter"
                  >
                    {exportFiles.length > 1 && (
                      <div className="app__output-pick">
                        <p>{`共 ${exportFiles.length} 份，当前显示第 ${shownIndex + 1} 份`}</p>
                        <div
                          className="pt-seg build-bar__output-seg"
                          role="radiogroup"
                          aria-label="选择要查看的导出文件"
                        >
                          {exportFiles.map((item, index) => (
                            <label key={item.file.id} className="pt-seg__item">
                              <input
                                type="radio"
                                name="output-preview-file"
                                value={item.file.id}
                                className="visually-hidden"
                                checked={shown.file.id === item.file.id}
                                onChange={() => setOutputId(item.file.id)}
                              />
                              <span>
                                {item.label === null
                                  ? entryNames[index]
                                  : `${item.label} · ${entryNames[index]}`}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                    <p className="app__output-name">{entryNames[shownIndex]}</p>
                    <textarea
                      className="pt-textarea"
                      readOnly
                      rows={12}
                      aria-label="下载文件内容"
                      value={shown.file.output}
                    />
                  </div>
                )}
              </section>

              {/* 全宽追加与粘贴抽屉（展开后独占整行，桌面端粘贴井 ≥520px；收起保留未提交草稿） */}
              {addOpen && (
                <div id="build-add-drawer" className="build-drawer vfx-drawer-enter">
                  <DropZone
                    variant="drawer"
                    draft={pasteDraft}
                    onDraftChange={setPasteDraft}
                    onFiles={onFiles}
                    onPaste={onPaste}
                  />
                </div>
              )}

              {/* 一级工作区锻铁卡舌页签（底座 .pt-tabs，保留 radiogroup 语义与键盘交互）+ 多构筑切换 */}
              {dictState.status === 'ready' && (
                <div className="pt-tabs-row build-tabs-row">
                  <div className="pt-tabs build-tabs" role="radiogroup" aria-label="构筑视图">
                    <label className={cx('pt-tab', activeSeries === null && 'is-disabled')}>
                      <input
                        type="radio"
                        name="build-workspace-tab"
                        value="paperdoll"
                        className="visually-hidden"
                        disabled={activeSeries === null}
                        checked={effectiveMode === 'paperdoll'}
                        onChange={() => setMode('paperdoll')}
                      />
                      <span>角色配装槽位盘</span>
                    </label>
                    <label className={cx('pt-tab', activeSeries === null && 'is-disabled')}>
                      <input
                        type="radio"
                        name="build-workspace-tab"
                        value="overview"
                        className="visually-hidden"
                        disabled={activeSeries === null}
                        checked={effectiveMode === 'overview'}
                        onChange={() => setMode('overview')}
                      />
                      <span>全阶段总览表</span>
                    </label>
                    <label className="pt-tab">
                      <input
                        type="radio"
                        name="build-workspace-tab"
                        value="files"
                        className="visually-hidden"
                        checked={effectiveMode === 'files'}
                        onChange={() => setMode('files')}
                      />
                      <span className="visually-hidden">文件清单与逐项核对</span>
                      <span aria-hidden="true">
                        文件<span className="pt-wide-only">清单</span>与
                        <span className="pt-wide-only">逐项</span>核对
                      </span>
                      <span className="pt-tab__count build-tabs__count pt-num">
                        {sources.length}
                      </span>
                    </label>
                    {effectiveMode === 'detail' && (
                      <label className="pt-tab">
                        <input
                          type="radio"
                          name="build-workspace-tab"
                          value="detail"
                          className="visually-hidden"
                          checked
                          onChange={() => {}}
                        />
                        <span>单文件核对</span>
                      </label>
                    )}
                  </div>
                  {seriesList.length > 1 && activeSeries !== null && (
                    <div className="pt-tabs-row__tools build-tabs-row__tools">
                      <SeriesSwitch
                        allSeries={seriesList}
                        currentKey={activeSeries.key}
                        onSeries={selectSeries}
                      />
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <div className="app__workspace" data-view={effectiveMode} data-empty={empty}>
            <div className="app__content">{renderMain()}</div>
          </div>
        </main>
      </div>
      <SiteFooter />
      {/* Toast 自带常驻 role="status" 容器，永不随 message === null 卸载 */}
      <Toast message={toast?.message ?? null} eventId={toast?.id ?? 0} onClose={closeToast} />
    </div>
  )
}
