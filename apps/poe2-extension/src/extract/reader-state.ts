interface Row {
  text?: string
  pendingPaint?: boolean
  refresh?: 'pending' | 'kept'
  value?: string
  unresolved?: string
  review?: string
  error?: string
  origin?: string
  skip?: boolean
  game?: boolean
  skippedInGuide?: boolean
  pendingReward?: boolean
}
interface Flags {
  localOnly?: boolean
  active: boolean
  paused: boolean
  ask: boolean
  setup: boolean
  original: boolean
}
// 未识别的本地游戏控件没有可送译的段落，不能作为重译目标。
export function unknownName(row: Row) {
  return (
    row.skip &&
    row.skippedInGuide &&
    !row.pendingReward &&
    row.game &&
    !/^(?:[\d.,]+\s*[KMB]|(?:https?:\/\/)?[\w.-]+\.[a-z]{2,}\/\S+)$/i.test(row.text ?? '')
  )
}
export function reviewReason(row: Row) {
  if (
    !row.value ||
    row.skip ||
    row.error ||
    row.pendingPaint ||
    row.refresh === 'pending' ||
    row.origin === 'dictionary'
  )
    return
  const name =
    row.unresolved && row.value.includes(row.unresolved)
      ? row.unresolved
      : residualName(row.value, row.text)
  if (name) return { preserved: true, detail: `保留英文名 ${name}` }
  const detail = row.review || (row.unresolved && `请核对术语 ${row.unresolved}`)
  if (detail) return { preserved: false, detail }
}
export function residualName(value: string, source?: string) {
  const plain = value
    .replace(/〚[^〚〛]+〛/g, '')
    .replace(/^[-–—\s]+/, '')
    .trim()
  if (/^[A-Z][a-z]+(?: (?:of|the|at|and|[A-Z][a-z’'-]+)){1,5}$/.test(plain)) return plain
  if (!source || !/[\u3400-\u9fff]/.test(plain)) return
  // 保留在中文里的连续小写词只能提示核对，不能凭相似拼写猜成另一个技能。
  const prose = plain.replace(/https?:\/\/\S+|`[^`]*`/g, ' ')
  return prose.match(/\b[a-z]{3,}(?: [a-z]{3,})+\b/g)?.find((t) => source.includes(t))
}
export function readingState(rows: Row[], flags: Flags) {
  const unknown = new Set(rows.filter(unknownName))
  const list = rows.filter((e) => !e.skip)
  const reviews = list.map(reviewReason).filter(Boolean)
  const done = list.filter(
    (e) => e.value && !e.error && !e.pendingPaint && e.refresh !== 'pending',
  ).length
  const failed = list.filter((e) => e.error).length
  const remaining = list.length - done - failed
  const busy = !flags.localOnly && flags.active && !flags.ask && remaining > 0
  const pendingRewards = rows.some((e) => e.skip && e.pendingReward)
  const retained = rows.filter(
    (e) => e.skip && e.skippedInGuide && !e.pendingReward && !unknown.has(e),
  ).length
  const unrecognized = unknown.size
  const kept = rows.filter((e) => e.refresh === 'kept').length
  const canRetranslate =
    !busy &&
    !flags.paused &&
    !flags.ask &&
    !flags.original &&
    !flags.localOnly &&
    rows.some((e) => e.value && !e.pendingPaint && (e.origin === 'engine' || e.origin === 'cache'))
  const readable = rows.some(
    (e) => e.value && !e.error && (e.origin === 'cache' || e.origin === 'engine'),
  )
  const settled =
    !flags.localOnly &&
    remaining === 0 &&
    failed === 0 &&
    (done > 0 || unrecognized > 0) &&
    (flags.active || readable)
  const action =
    flags.original || flags.localOnly || settled
      ? 'toggle'
      : flags.ask
        ? 'limit'
        : flags.paused && remaining
          ? 'resume'
          : busy
            ? 'pause'
            : readable
              ? 'toggle'
              : flags.setup
                ? 'settings'
                : failed
                  ? 'issues'
                  : 'start'
  return {
    done,
    failed,
    total: list.length,
    remaining,
    busy,
    retained,
    unrecognized,
    review: reviews.length,
    preservedNames: reviews.filter((r) => r?.preserved).length,
    kept,
    canRetranslate,
    pendingRewards,
    settled,
    complete: settled && !unrecognized && !reviews.length && !pendingRewards && !kept,
    action,
  } as const
}
export type Phase = 'queue' | 'request' | 'stream' | 'retry' | 'rate'
export function waitLabel(ms: number, phase: Phase) {
  if (phase === 'retry') return '正在重试'
  if (phase === 'rate') return '服务限流'
  if (ms < 8000) return ''
  if (phase === 'queue') return '排队中'
  return phase === 'stream' ? '正在接收' : '等待译文'
}
export type ReaderView = ReturnType<typeof readingState> & {
  missingService: boolean
  ending: boolean
  offerCount: number
  request?: import('./popup-state').ReaderRequest | undefined
  added: number
  stalled: number
  ticket?: number | undefined
  original: boolean
  paused: boolean
  consent: boolean
  following: boolean
  status: string
  detail: string
  wait: string
  failure?: string | undefined
  slow: boolean
  elapsed: number
  located: boolean
  reviewCost?: string
  reviewDetail: string
  cached: number
}
