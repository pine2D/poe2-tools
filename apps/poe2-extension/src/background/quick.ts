import {
  acceptCachedTranslation,
  acceptTranslation,
  buildMessages,
  cacheKey,
  createMatcher,
  createTagSplitter,
  type Issue,
  type Matcher,
  type PreparedBlock,
  prepareBlock,
  type StatResult,
  TRANSLATION_CACHE_VERSION,
} from '@poe2-tools/guide-core'
import type { Paragraph } from '../extract/native'
import type { ReadingTopic } from '../extract/reading-topic'
import { EngineError } from '../guide/engines/openai'
import { MAX_RETRY_WAIT_MS } from '../guide/engines/retry'
import { protectGameNames, readerDictionary, readerRewards } from '../guide/names'
import { confirmReferences } from '../guide/references'
import type { ReaderDeps as Deps, EngineHandle } from '../guide/runtime'
import type { Locale, ReaderScope, Site } from '../guide/sites'
import type { GuideStore } from '../guide/store/types'
import type { SelectionPort } from './broker'
import { gameDetail } from './details'
import { labels, mobLabel } from './labels'
import { pool } from './pool'
import { confirmSkills, reviewTerms } from './reader-terms'
import { fixedName, personSlot, taskLine } from './task-line'

type Input = {
  id: string
  retranslate?: boolean
  text: string
  scope?: ReaderScope
  gem?: boolean
  skills?: string[]
  local: boolean
  inline?: boolean | 'fixed'
  context?: string
  topic?: ReadingTopic
  taskTags?: Paragraph['taskTags']
}
// 有 retryLimit 表示已用掉一次自动补发机会，同时限制补发的批量。
type Retry = { retryLimit: number; repairLinks?: boolean; rejectedEffort?: boolean }
type ReaderBlock = PreparedBlock & { suffix?: string; person?: string }
type Task = Partial<Retry> & {
  block: ReaderBlock
  hash: string
  force: boolean
}

// 历史格式只在当前译文不可用时准备，不随待发送任务进入队列。
interface PreparedTask {
  task: Task
  history(): Promise<{
    original: ReaderBlock
    prior: PreparedBlock | undefined
    restoreCached: ((text: string) => string) | undefined
    previousHash: string | undefined
    hashes: string[]
  }>
}

async function readCache(store: GuideStore, keys: string[], refresh = true) {
  const hashes = [...new Set(keys)]
  const hits = new Map<string, Result>()
  if (!hashes.length) return hits
  const rows =
    (await store.getCachedBatch?.(hashes, refresh).catch(() => null)) ??
    (await Promise.all(hashes.map((hash) => store.getCached(hash).catch(() => null))))
  for (const row of rows) if (row) hits.set(row.hash, row)
  return hits
}

type Result = { text: string; issues: Issue[] }
const taskChars = ({ block }: Task) =>
  block.person
    ? block.protectedText.length
    : block.source.length + (block.context?.text.length ?? 0)
// v12 及以前只把简称放在语境中，模式术语也尚未进入词表。
const previousTerms = (terms: PreparedBlock['terms']) =>
  terms.filter((t) => !t.entryId.startsWith('kw:mode-') && !t.entryId.startsWith('ref:'))
// 单批诊断只带计数与相对毫秒数，缺失值不推算，不收集正文、地址或请求头。
export interface BatchTiming {
  count: number
  chars: number
  used: number
  chunks: number
  delta: number | null
  closed: number | null
  accepted: number | null
  elapsed: number
  prompt: number | null
  completion: number | null
}
function isInlineToken(token: string) {
  return /^〚[^〚〛]+〛$/.test(token) || fixedName.test(token)
}

function inlineTags(block: PreparedBlock) {
  return block.tokens.filter(isInlineToken).flatMap((s) => s.match(/〚[^〚〛]+〛/g) ?? [])
}

function inlineMarks(block: PreparedBlock) {
  return block.tokens.flatMap((t, i) => (isInlineToken(t) ? [`⟦${i}⟧`] : []))
}

// 只列原页必须保序的标记。编号仍按整段取，不能把步骤号、数值或引用误当成链接。
function fixedOrderHint(batch: readonly Task[]) {
  const rows: string[] = []
  const repair: string[] = []
  for (const { block: b, repairLinks } of batch) {
    if (b.context?.fingerprint !== 'inline-fixed') continue
    const marks = inlineMarks(b)
    if (marks.length > 1) rows.push(`${b.id} → ${marks.join(' ')}`)
    if (repairLinks) repair.push(b.id)
  }
  if (!rows.length) return ''
  return (
    '\n以下段落的行内链接位置固定。所列占位符（含强调边界和换行）必须按给定顺序各出现一次。其余占位符也要保留。调整两端和中间的中文，不输出顺序表。\n' +
    rows.join('\n') +
    (repair.length
      ? `\n段号 ${repair.join('、')} 上次链接位置有误。先按上表固定这些链接，只在链接之前、之间和之后填写中文，空处留空。用普通译文连成一句，不输出分隔符。按原意用“先…再…”或“用…搭配…”表达动作和对象，保留其余数字占位符。`
      : '\n遇到倒装，按原顺序说明各项的关系。例如 A before B 写成“先 A，再 B”，不要写成“在 B 之前 A”。')
  )
}

// 补译和普通段使用相同的正文格式。若服务仍给出旧式数组，须与原链接逐项一致。
function readLinkRepair(value: string, block: PreparedBlock) {
  if (!/\p{Script=Han}/u.test(value)) return
  if (!value.startsWith('['))
    return /[[\]{}`~\\]|["']\s*[,，]\s*["']/.test(value) ? undefined : value
  try {
    const slots: unknown = JSON.parse(value)
    const links = inlineMarks(block)
    if (
      Array.isArray(slots) &&
      slots.length === links.length * 2 + 1 &&
      slots.every((s, i) => typeof s === 'string' && (i % 2 === 0 || s === links[(i - 1) / 2]))
    )
      return slots.join('')
  } catch {
    return
  }
}

// 已恢复文本还要校验行内标记，防止错误的强调边界或额外控件进入预览和缓存。
function validInline(block: PreparedBlock, text: string) {
  const fixed = block.context?.fingerprint === 'inline-fixed'
  if (!fixed && block.context?.fingerprint !== 'inline-v1') return true
  const expected = inlineTags(block)
  const actual = text.match(/〚[^〚〛]+〛/g) ?? []
  if (!fixed) {
    expected.sort()
    actual.sort()
  }
  if (actual.length !== expected.length || actual.some((t, i) => t !== expected[i])) return false
  return !/[〚〛]/.test(
    text.replace(/〚\+(\d+)〛[^〚〛]+〚-\1〛/g, '').replace(/〚(?![+-]\d+〛)[^〚〛]+〛/g, ''),
  )
}
type Incomplete = EngineError | Retry | { message: string } | null
type SharedResult = Result | Incomplete
type SharedRequest = {
  owner: symbol
  service: string
  promise: Promise<SharedResult>
  result?: Result
}
const shared = new Map<string, SharedRequest>()
const emptyReply = (e: EngineError) => e.kind === 'empty' || e.kind === 'output-limit'
// 所有队列都可能在第一个请求发出前完成预览。认领时同步通知已排队的其他端口。
const readers = new Map<() => void, () => boolean>()
// 当前标签页的进度无法说明其他攻略是否已结束，设置页只取一个布尔值。
export const readerBusy = () => Array.from(readers.values()).some((busy) => busy())

// 普通装备卡不采用圣所遗物词缀。保留一条且仅一条原始显式候选时才能消歧。
function equipmentStat(stat: StatResult) {
  if (stat.status !== 'ambiguous') return
  const candidates = stat.candidates
  if (
    !candidates.every(
      (c) => c.path === 'source' && /^(explicit|sanctum)\./.test(c.term.sourceId ?? ''),
    )
  )
    return
  const explicit = candidates.filter((c) => c.term.sourceId?.startsWith('explicit.'))
  if (explicit.length === 1) return explicit[0]?.text
}

function add(map: Map<string, string>, key: string, zh: string) {
  map.set(key, map.has(key) && map.get(key) !== zh ? '' : zh)
}

// 原键优先。仅撇号不同的多个键若有异译，空串表示冲突，不能再借用别类的同名译文。
function withApostrophes(exact: Map<string, string>) {
  const folded = new Map<string, string>()
  const fold = (s: string) => s.replace(/’/g, "'")
  for (const [key, zh] of exact) if (/['’]/.test(key)) add(folded, fold(key), zh)
  return (key: string) => exact.get(key) ?? folded.get(fold(key))
}

function detailText(lookup: (s: string) => string | undefined, text: string, title?: string) {
  const clean = text.replace(/\s+/g, ' ')
  const direct = lookup(clean)
  if (direct) return direct
  if (title) {
    const scoped = lookup(`${title.replace(/\s+/g, ' ')}\n${clean}`)
    if (scoped) return scoped
  }
  // 宝石表以逗号列出完整标签，站点用间隔号独立显示第一个标签。
  if (/^Support\s*·/.test(clean)) {
    const tags = lookup(clean.replace(/^Support\s*·\s*/, 'Support, '))
    return tags?.replace(/^([辅輔]助)、/, '$1 · ')
  }
}

// 每个端口只属于一个文档。切换阶段移除旧队列，已发出的结果仍可入缓存。
export function runQuick(
  port: SelectionPort,
  load: () => Promise<Deps>,
  site: Site,
  locale: Locale,
  usage?: { initial: number; save(n: number): void },
) {
  let closed = false,
    active = false,
    paused = false,
    foreground = true,
    used = usage?.initial ?? 0,
    ticket = 0,
    epoch = 0,
    first = true
  let current = new Set<string>()
  let only: Set<string> | undefined
  let visible = new Set<string>()
  let ranks = new Map<string, number>()
  const pending = new Map<string, Task>()
  // 只授权确认时在队的这组任务各发一次。换文、补发都会创建新对象，不能挪用额度。
  let offer: { ticket: number; tasks: Set<Task>; approved: boolean } | undefined
  const send = (data: object) => {
    if (!closed) port.postMessage(data)
  }
  function withdraw() {
    if (offer && !offer.approved) send({ type: 'withdraw', ticket: offer.ticket })
    offer = undefined
  }
  function removePending(id: string) {
    const task = pending.get(id)
    if (!task) return
    pending.delete(id)
    // 确认前范围改变需重算。确认后只移除离页、命中缓存、共享或已发出的任务。
    if (offer?.tasks.delete(task) && (!offer.approved || !offer.tasks.size)) withdraw()
  }
  const emit = (id: string, data: object) => {
    if (current.has(id)) send({ id, ...data })
  }
  const deliver = (
    block: ReaderBlock,
    text: string,
    origin: 'cache' | 'engine',
    issues?: Issue[],
  ) => {
    const result = reviewTerms(block, text, locale, issues)
    const person = block.person
    if (person) result.text = result.text.replace(personSlot, () => person)
    if (block.suffix) result.text += block.suffix
    emit(block.id, { type: 'text', origin, ...result })
  }
  const local = labels(locale)
  let consecutiveFailures = 0
  let hasTranslation = false
  let omitDefaultEffort = false
  const deps = load().then(async (d) => {
    const dict = readerDictionary(await d.dictionary())
    const names = new Map<string, string>()
    const gems = new Map<string, string>()
    const passives = new Map<string, string>()
    const ascendancies = new Map<string, string>()
    const equipmentNames = new Map<string, string>()
    for (const e of dict.entries) {
      const key = e.en.toLowerCase()
      add(names, key, e.zh)
      if (e.id.startsWith('item:')) add(names, `${key}s`, e.zh)
      if (e.kind === 'passive') add(passives, key, e.zh)
      if (e.kind === 'ascendancy') add(ascendancies, key, e.zh)
      if (e.kind === 'base' || e.kind === 'unique') add(equipmentNames, key, e.zh)
      if (e.kind === 'gem') {
        add(gems, key, e.zh)
        const rank = / (I|II|III|IV|V)$/.exec(e.en)
        const translatedRank = rank && / ?([IV]+)$/.exec(e.zh)
        if (rank && translatedRank && rank[1] === translatedRank[1])
          add(gems, key.slice(0, rank.index), e.zh.slice(0, translatedRank.index))
      }
    }
    const readerNames = new Map(dict.readerNames)
    // Mobalytics 的天赋链接仍使用改名前的标签，悬停详情已显示同一节点的新名称。
    const sword = dict.entries.find(
      (e) => e.id === 'passive:sword18' && e.en === 'Spirit of Daresso',
    )
    if (sword && !names.has('stance breaker'))
      for (const scope of ['passive', 'tooltip']) {
        const key = `${scope}:Stance Breaker`
        if (!readerNames.has(key)) readerNames.set(key, sword.zh)
      }
    const matcher = createMatcher(dict)
    const legacyMatcher: Matcher = {
      ...matcher,
      find: (text, ctx) => matcher.find(text, { ...ctx, excludeIdPrefix: 'item:' }),
    }
    return {
      ...d,
      matcher,
      legacyMatcher,
      rewards: readerRewards(dict),
      details: withApostrophes(new Map(dict.details)),
      readerNames: withApostrophes(readerNames),
      names: withApostrophes(names),
      equipmentNames: withApostrophes(equipmentNames),
      gems: withApostrophes(gems),
      passives: withApostrophes(passives),
      ascendancies: withApostrophes(ascendancies),
      limit: (await d.prefs()).charLimit,
    }
  })
  // 不为命中缓存的页面启动模型。更换同一服务的 Key 后，回到原页也能刷新状态。
  function checkService() {
    void deps
      .then(async (d) => {
        const k = await d.store.getKey()
        // 只给受信任的扩展界面显示收件方，不暴露私有路径和查询参数。
        const host = k?.origin ? new URL(k.origin).host : ''
        const provider =
          host === 'api.deepseek.com'
            ? 'DeepSeek'
            : host === 'generativelanguage.googleapis.com'
              ? 'Google Gemini'
              : host
        send({ type: 'service', available: !!k, provider, limit: d.limit })
      })
      .catch(() => send({ type: 'service', available: false }))
  }
  checkService()
  let engine: EngineHandle | null = null
  let loadingEngine = false
  let queued = 0
  let inflight = 0
  let preparing = 0
  let waitForResults = false
  // 第一批先发，收到可读正文就放行同篇后续请求。慢请求最多只挡八秒。
  let headTimer: ReturnType<typeof setTimeout> | undefined
  function clearHead() {
    clearTimeout(headTimer)
    headTimer = undefined
  }
  function continuePage() {
    if (headTimer === undefined) return
    clearHead()
    schedule()
  }
  // 连接连续失败后不再开新请求，已付费的其他批次仍有机会返回。
  let stopping: { error: string; setup: boolean } | undefined
  let abort = new AbortController()
  function halt(error?: string, setup = false) {
    const targets = only
    const unsent = stopping
      ? Array.from(pending.values())
          .filter((t) => !t.retryLimit)
          .map((t) => t.block.id)
      : []
    clearHead()
    first = true
    active = paused = false
    only = undefined
    engine = null
    hasTranslation = false
    omitDefaultEffort = false
    loadingEngine = false
    pending.clear()
    stopping = undefined
    waitForResults = false
    withdraw()
    epoch++
    abort.abort()
    abort = new AbortController()
    // 只有显式等待收尾的页面接收停止回执，硬中断不影响下一次启动。
    // failed 可能已经让页面退出单段模式，仍需携带本次操作的范围。
    if (error)
      send({
        type: 'halt',
        error,
        setup,
        ...(targets && { only: [...targets] }),
        ...(unsent.length && { unsent }),
      })
  }
  // 接口拒绝参数时还没开始翻译，保留正文的阅读顺序。其他失败段仍在本轮正文之后合并补发。
  const rank = (id: string) => {
    const task = pending.get(id)
    const later = task?.retryLimit && !task.rejectedEffort
    return (foreground ? 0 : 200000) + (later ? 100000 : 0) + (ranks.get(id) ?? 50000)
  }
  const sorted = () =>
    Array.from(pending.keys())
      .filter((id) => current.has(id) && (!only || only.has(id)))
      .sort((a, b) => rank(a) - rank(b))
  function schedule() {
    if (closed) return
    if (stopping) {
      if (!inflight && !preparing) halt(stopping.error, stopping.setup)
      return
    }
    if (headTimer !== undefined || !active || (offer && !offer.approved) || !pending.size) return
    // 授权范围决定发哪些段，只有单段操作才始终只需一个队列名额。
    const count = only ? sorted().length : pending.size
    if (!count) return
    if (waitForResults && (inflight || preparing)) return
    waitForResults = false
    // 仅对用户允许发送且缓存未命中的正文初始化模型；全命中时保持本地跟随。
    if (!engine) {
      if (loadingEngine) return
      loadingEngine = true
      const gen = epoch
      void deps
        .then((d) => d.engine())
        .then((e) => {
          if (closed || gen !== epoch) return
          loadingEngine = false
          if (!active || !pending.size) return
          if (!e) {
            send({ type: 'service', available: false })
            return halt('请先配置翻译服务', true)
          }
          engine = e
          schedule()
        })
        .catch(() => {
          if (closed || gen !== epoch) return
          loadingEngine = false
          if (active && pending.size) halt('无法读取翻译服务', true)
        })
      return
    }
    joinShared()
    // 每页只排一个尚未取到名额的任务。真正发出后即可并发派下一批。
    if (pending.size && queued === inflight && queued < 6 && (!first || !queued)) {
      queued++
      const gen = epoch
      void pool
        .submit(
          () => rank(sorted()[0] ?? ''),
          () => execute(gen),
          engine.origin,
        )
        .catch((e) => {
          // 其他批次或划词收到长时间限流时，任务可能尚未进入 execute。
          if (
            gen === epoch &&
            e instanceof EngineError &&
            (e.retryAfterMs ?? 0) > MAX_RETRY_WAIT_MS
          )
            stopping ??= { error: e.message, setup: false }
        })
        .finally(() => {
          queued--
          schedule()
        })
    }
  }
  function incomplete(task: Task, outcome: Incomplete) {
    const id = task.block.id
    if (outcome && 'retryLimit' in outcome && !task.retryLimit)
      pending.set(id, { ...task, ...outcome })
    else
      emit(id, {
        type: 'failed',
        message: outcome && 'message' in outcome ? outcome.message : '译文缺失或格式有误，请重试。',
      })
  }
  function follow(task: Task, entry: SharedRequest, gen: number) {
    const { block } = task
    preparing++
    return entry.promise
      .then((r) => {
        if (closed || gen !== epoch || !current.has(block.id)) return
        const sameService = engine && entry.service === serviceKey(engine)
        if (r && 'text' in r && validInline(block, r.text)) {
          // 缓存可以跨服务复用，但只有同一服务的在途成功才说明本次配置可用。
          if (sameService) hasTranslation = true
          return deliver(block, r.text, 'cache')
        }
        if (sameService && r && 'retryLimit' in r && r.rejectedEffort) omitDefaultEffort = true
        // 跟随同一请求的标签页也继承其重试上限，不能把最后一次失败重新当成首发。
        incomplete(task, r && 'text' in r ? null : r)
        if (
          r instanceof EngineError &&
          (r.kind === 'bad-request' ||
            (r.kind === 'translation-format' && !hasTranslation) ||
            r.kind === 'refused' ||
            (!hasTranslation && emptyReply(r)))
        )
          stopping = { error: r.message, setup: r.kind === 'bad-request' }
      })
      .finally(() => {
        preparing--
        schedule()
      })
  }
  function serviceKey(service: EngineHandle) {
    return JSON.stringify([
      service.provider,
      service.host,
      service.model,
      service.params,
      omitDefaultEffort,
    ])
  }
  function joinShared() {
    if (!active || closed || stopping || !engine || !shared.size) return
    for (const [id, task] of pending) {
      if (only && !only.has(id)) continue
      const entry = shared.get(task.hash)
      if (!entry || (task.force && entry.service !== serviceKey(engine))) continue
      removePending(id)
      void follow(task, entry, epoch)
    }
  }
  readers.set(
    joinShared,
    () =>
      !!stopping ||
      !!inflight ||
      ((active || paused) &&
        !!(preparing || loadingEngine || queued || (only ? sorted().length : pending.size))),
  )
  async function execute(gen: number) {
    const d = await deps
    const ready = () =>
      gen === epoch &&
      headTimer === undefined &&
      active &&
      !closed &&
      !stopping &&
      (!offer || offer.approved)
    if (!ready() || !engine) return false
    const service = engine
    // 普通阅读共用已译内容；用户指定重译时仅合并同一接口、模型和有效参数的在途请求。
    const identity = serviceKey(service)
    joinShared()
    // 追加确认和网络分批相互独立。读完已确认的段落后，才询问新加入的任务。
    const confirmed = offer
    const batch: Task[] = []
    let chars = 0
    let markers = 0
    const signal = abort.signal
    for (const id of sorted()) {
      const t = pending.get(id)
      if (!t || (confirmed && !confirmed.tasks.has(t))) continue
      // 任务的尾部奖励可能不同，正文相同的条目复用这一批的在途结果。
      if (batch.some((row) => row.hash === t.hash)) continue
      const size = taskChars(t)
      // prepareBlock 已保护链接、强调边界、数值等。固定顺序额外占一个名额，
      // 只影响分批，不影响字数、用量确认或缓存。超长单段仍可独立发出。
      const cost = t.block.tokens.length + Number(t.block.context?.fingerprint === 'inline-fixed')
      const head = batch[0]
      if (
        head &&
        (t.retryLimit !== head.retryLimit ||
          (first && visible.has(head.block.id) && !visible.has(id)) ||
          chars + size > (first ? 240 : t.retryLimit ? 1400 : 2600) ||
          markers + cost > (first ? 6 : t.retryLimit ? 8 : 18) ||
          batch.length >= Math.min(first ? 3 : 18, t.retryLimit ?? 18))
      )
        break
      // 先用完限额内的批次。已确认的段落只按正常分批规则拆分。
      if (!confirmed && batch.length && used + chars <= d.limit && used + chars + size > d.limit)
        break
      batch.push(t)
      chars += size
      markers += cost
    }
    if (!batch.length) return false
    // 页面可能预览后才启动，或在另一页写完缓存后才出队。扣字数前只复查本批普通段落。
    const normal = batch.filter((t) => !t.force)
    if (normal.length) {
      const hits = d.store.getCachedBatch
        ? await d.store.getCachedBatch(normal.map((t) => t.hash)).catch(() => [])
        : await Promise.all(normal.map((t) => d.store.getCached(t.hash).catch(() => null)))
      if (!ready() || offer !== confirmed) return false
      for (const [i, t] of normal.entries()) {
        const hit = hits[i]
        if (pending.get(t.block.id) !== t || !hit || !validInline(t.block, hit.text)) continue
        const checked = acceptCachedTranslation(t.block, hit.text, hit.issues)
        if (!checked.accepted) continue
        removePending(t.block.id)
        deliver(t.block, checked.text, 'cache', checked.issues)
      }
    }
    if (batch.some((t) => pending.get(t.block.id) !== t || (only && !only.has(t.block.id))))
      return false
    if (!confirmed && used + chars > d.limit) {
      // 已发出的结果应先交付。否则此时拒绝下一批，会连带中止上一批。
      if (inflight || preparing) {
        waitForResults = true
        return false
      }
      const tasks = new Set<Task>()
      // 确认覆盖每个位置，显示的段数和字符数按实际会送出的正文去重。
      const outgoing = new Set<string>()
      let remainingChars = 0
      let retryCount = 0
      for (const id of sorted()) {
        const task = pending.get(id)
        if (!task) continue
        tasks.add(task)
        if (outgoing.has(task.hash)) continue
        outgoing.add(task.hash)
        remainingChars += taskChars(task)
        if (task.retryLimit) retryCount++
      }
      offer = { ticket: ++ticket, tasks, approved: false }
      send({
        type: 'ask',
        ticket,
        used,
        chars: remainingChars,
        count: outgoing.size,
        retryCount,
        provider: service.host ?? service.provider,
      })
      return false
    }
    // 单段重试不消耗随后整篇翻译的首屏机会。
    const opening = first && only?.size !== 1
    if (opening) first = false
    used += chars
    usage?.save(used)
    const owner = Symbol()
    const finish = new Map<string, (v: SharedResult) => void>()
    const writes: Promise<void>[] = []
    const blocks = batch.map(({ block }) => block)
    const repairing = batch.some((t) => t.repairLinks)
    const reordered = new Set<string>()
    for (const {
      block: { id },
      hash,
    } of batch) {
      removePending(id)
      shared.set(hash, {
        owner,
        service: identity,
        promise: new Promise((resolve) => finish.set(id, resolve)),
      })
    }
    for (const join of readers.keys()) join()
    const sample: BatchTiming = {
      count: batch.length,
      chars,
      used,
      chunks: 0,
      delta: null,
      closed: null,
      accepted: null,
      elapsed: 0,
      prompt: null,
      completion: null,
    }
    const started = performance.now()
    const elapsed = () => Math.round(performance.now() - started)
    const stream = createTagSplitter(blocks, (id, value) => {
      const task = batch.find((t) => t.block.id === id)
      if (!task || closed || epoch !== gen) return
      sample.closed ??= elapsed()
      // 分隔器只交付显式闭合的段落。尾段断流或被截断不能撤回前面通过校验的译文。
      const { block, hash } = task
      // 不把服务额外生成的数组或代码围栏当成普通段落。
      if (repairing && !task.repairLinks && /^\s*(?:```|~~~|\[\s*["'])/.test(value)) return
      const text = task.repairLinks ? readLinkRepair(value, block) : value
      if (!text) return
      const r = acceptTranslation(block, text, null)
      if (!r.accepted) return
      if (!validInline(block, r.text)) {
        reordered.add(id)
        return
      }
      sample.accepted ??= elapsed()
      hasTranslation = true
      deliver(block, r.text, 'engine', r.issues)
      const entry = shared.get(hash)
      // 旧请求仍可交付给原标签页，但不能覆盖后来主动重译的结果。
      if (entry?.owner === owner) {
        entry.result = r
        writes.push(d.store.putCached({ hash, text: r.text, issues: r.issues }).catch(() => {}))
      }
      finish.get(id)?.(r)
      finish.delete(id)
      if (opening && current.has(id) && headTimer !== undefined) {
        // 先处理同一帧携带的拒绝信号，再开放后续批次。
        clearHead()
        headTimer = setTimeout(continuePage, 0)
      }
    })
    let failure: EngineError | undefined
    let recoverFormat = false
    inflight++
    try {
      if (opening) headTimer = setTimeout(continuePage, 8000)
      send({
        type: 'request',
        chars,
        used,
        ids: blocks.map((b) => b.id),
        retry: !!batch[0]?.retryLimit,
      })
      if (!opening) schedule()
      const messages = buildMessages(blocks, d.random(), locale)
      if (messages[0] && blocks.some((b) => b.tokens.some((t) => /^〚[+-]\d+〛$/.test(t))))
        messages[0].content +=
          '\n正文中每个编号占位符逐字复制一次，保留其前后的文字位置。例如「⟦0⟧Example⟦1⟧」译成「⟦0⟧示例⟦1⟧」。段内只写纯文本和原有占位符，勿添加尖括号或标签。'
      if (messages[0]) messages[0].content += fixedOrderHint(batch)
      if (messages[0] && batch.some((t) => t.retryLimit && !t.rejectedEffort))
        messages[0].content +=
          '\n补译时逐段核对原句，段内只写译文和该段已有的编号占位符，不得新增编号、复制修饰词标签或添加标记。'
      let last = 0
      const result = await service.runner.run(
        messages,
        (delta) => {
          if (gen !== epoch) return
          const content = /\S/.test(delta)
          if (content) {
            sample.chunks++
            sample.delta ??= elapsed()
          }
          if (content && Date.now() - last >= 1500) {
            send({ type: 'stream' })
            last = Date.now()
          }
          stream.push(delta)
        },
        signal,
        { omitDefaultEffort },
      )
      stream.end()
      if (signal.aborted) return false
      sample.elapsed = elapsed()
      sample.prompt = result.usage?.prompt ?? null
      sample.completion = result.usage?.completion ?? null
      send({ type: 'batch', sample })
      // 链接补译前服务已正确返回过段号。此时漏掉外层标签只拒收本批缺段。
      if (
        !repairing &&
        sample.chunks &&
        sample.closed === null &&
        result.finishReason !== 'length' &&
        !(blocks.length === 1 && blocks[0] && stream.hasOpening(blocks[0].id))
      ) {
        // 只有本次服务已译出过正文、且这次明确正常结束，才把整批漏标签视为可恢复。
        recoverFormat = hasTranslation && result.finishReason === 'stop'
        throw new EngineError('translation-format', '无法识别译文的分段格式，请重试或更换模型。')
      }
      consecutiveFailures = 0
    } catch (error) {
      if (signal.aborted || gen !== epoch) return false
      const e = error instanceof EngineError ? error : new EngineError('network', '连接中断')
      failure = e
      // 兼容处理只在当前服务会话生效，补发仍走队列，消耗字符并受超限确认约束。
      if (e.kind === 'unsupported-effort') omitDefaultEffort = true
      if (e.kind === 'rate') {
        send({ type: 'rate' })
        if ((e.retryAfterMs ?? 0) > MAX_RETRY_WAIT_MS)
          stopping ??= { error: e.message, setup: false }
      } else if (
        ['auth', 'bad-request', 'balance', 'refused'].includes(e.kind) ||
        (e.kind === 'translation-format' && !recoverFormat)
      )
        stopping = {
          error: e.message,
          setup: e.kind !== 'refused' && e.kind !== 'translation-format',
        }
      // 首次就是空回复时不盲目重发。明确的输出截断可缩批一次，仍无正文则停。
      if (emptyReply(e) || recoverFormat) {
        consecutiveFailures++
        const firstCutoff =
          e.kind === 'output-limit' && !batch[0]?.retryLimit && consecutiveFailures === 1
        if ((!hasTranslation && !firstCutoff) || consecutiveFailures >= 4)
          stopping ??= { error: e.message, setup: false }
      } else if (finish.size < batch.length) consecutiveFailures = 0
      else if (
        ['network', 'timeout', 'server', 'rate'].includes(e.kind) &&
        ++consecutiveFailures >= 4
      )
        stopping ??= {
          error: e.kind === 'timeout' ? e.message : '连续连接失败，请检查翻译服务后重试',
          setup: false,
        }
    } finally {
      if (opening && gen === epoch) clearHead()
      // 共享结果一直保留到写入完成，重访不在这段时间内重复请求。
      await Promise.all(writes)
      inflight--
      // 正常结束但缺段、格式不合格或输出截断时缩批补一次。传输结果不明则交给用户。
      const unavailable = failure?.kind === 'rate' || failure?.kind === 'server'
      const incompatible = failure?.kind === 'unsupported-effort'
      const canRetry =
        !signal.aborted &&
        !stopping &&
        !batch[0]?.retryLimit &&
        (!failure ||
          recoverFormat ||
          (!sample.chunks && (incompatible || unavailable || emptyReply(failure))))
      const outcome: Incomplete = canRetry
        ? incompatible
          ? { retryLimit: 18, rejectedEffort: true }
          : { retryLimit: unavailable ? 8 : Math.min(4, Math.ceil(batch.length / 2)) }
        : (failure ?? null)
      for (const t of batch) {
        const id = t.block.id
        if (shared.get(t.hash)?.owner === owner) shared.delete(t.hash)
        if (!finish.has(id)) continue
        let next = outcome
        // 只有纯链接换序才改用补译提示，强调边界和换行仍按原段处理。
        if (
          reordered.has(id) &&
          outcome &&
          'retryLimit' in outcome &&
          t.block.context?.fingerprint === 'inline-fixed' &&
          !t.block.tokens.some((s) => /^〚(?:[+-]\d+|line break)〛$/.test(s))
        )
          next = { ...outcome, repairLinks: true }
        else if (!outcome && (t.repairLinks || reordered.has(id)))
          next = { message: '译文的链接顺序或格式有误，请重试。' }
        finish.get(id)?.(next)
        if (gen !== epoch || !current.has(id) || closed) continue
        incomplete(t, next)
      }
    }
    if (failure) throw failure
    return finish.size === 0
  }
  function deliverCached(block: ReaderBlock, hit: Result) {
    if (!validInline(block, hit.text)) return false
    const checked = acceptCachedTranslation(block, hit.text, hit.issues)
    if (!checked.accepted) return false
    deliver(block, checked.text, 'cache', checked.issues)
    return true
  }
  async function prepare(input: Input[], force: boolean, gen: number) {
    const d = await deps
    // 本地标签不占首批正文的缓存查询名额。
    input.sort((a, b) => Number(a.local) - Number(b.local) || rank(a.id) - rank(b.id))
    for (let offset = 0; offset < input.length; offset += 48) {
      if (closed || epoch !== gen) return
      const tasks: Promise<PreparedTask>[] = []
      const items = input.slice(offset, offset + 48)
      for (const {
        id,
        text,
        local: only,
        taskTags,
        context,
        topic: reading,
        inline,
        gem,
        scope,
        skills,
        retranslate,
      } of items) {
        if (!current.has(id)) continue
        // 混合列表等无法合句时，就地处理相邻片段间的小写连接词。大写搜索运算符不在此列。
        if (!only && !inline && context && (text === 'and' || text === 'or')) {
          emit(id, { type: 'text', text: text === 'and' ? '和' : '或', origin: 'dictionary' })
          continue
        }
        // 仅在标题或天赋链接已经确认含义时，兼容攻略作者的异拼。
        const choice =
          site === 'mobalytics' &&
          inline &&
          /^〚Traditions of Combat〛 - Vaal Art[ie]facts$/.test(text) &&
          d.readerNames('passive:Vaal Artefacts')
        const equipment = only && site === 'mobalytics' && scope === 'equipment'
        const support = only && site === 'mobalytics' && scope === 'support'
        const key = text.toLowerCase()
        if (only && scope === 'npc') {
          const name = d.readerNames(`npc:${text}`)
          emit(id, name ? { type: 'text', text: name, origin: 'dictionary' } : { type: 'skip' })
          continue
        }
        if (
          only &&
          site === 'mobalytics' &&
          (scope === 'gem-title' || scope === 'passive-title' || (support && !context))
        ) {
          // 只有缺项才允许天赋专名和升华补位。辅助卡标题不回落到机制词。
          const title =
            scope === 'passive-title'
              ? (d.passives(key) ?? d.readerNames(`passive:${text}`) ?? d.ascendancies(key))
              : d.gems(key)
          emit(id, title ? { type: 'text', text: title, origin: 'dictionary' } : { type: 'skip' })
          continue
        }
        const rewards = d.rewards(text)
        const term =
          (rewards[0]?.start === 0 && rewards[0].end === text.length && rewards[0].zh) ||
          (choice && `〚Traditions of Combat〛 - ${choice}`) ||
          (site === 'mobalytics' &&
            scope === 'ascendancy' &&
            text === 'Master of Arms' &&
            d.names('master at arms')) ||
          (equipment && d.equipmentNames(key)) ||
          (only &&
            site === 'mobalytics' &&
            scope &&
            d.readerNames(`${equipment || support ? 'tooltip' : scope}:${text}`)) ||
          (only &&
            detailText(d.details, text, support || scope === 'tooltip' ? context : undefined)) ||
          (only && site === 'mobalytics' && mobLabel(text, locale)) ||
          (only && gem && d.gems(key)) ||
          local(text) ||
          d.names(key)
        const stat = term ? null : d.stats.resolve(text)
        const value =
          term ||
          (stat?.status === 'source-untranslated' ? undefined : stat?.text) ||
          (equipment && stat && equipmentStat(stat)) ||
          (only && stat?.status !== 'source-untranslated' && gameDetail(text, locale))
        if (value) {
          emit(id, { type: 'text', text: value, origin: 'dictionary' })
          continue
        }
        if (
          only ||
          stat?.status === 'ambiguous' ||
          stat?.status === 'source-untranslated' ||
          text.length > 5000
        ) {
          emit(id, { type: text.length > 5000 ? 'failed' : 'skip', message: '原文过长' })
          continue
        }
        const line =
          site === 'domistae' && taskTags && inline
            ? taskLine(
                text,
                taskTags,
                (s) => d.readerNames(`npc:${s}`) || s,
                (s) => {
                  const first = d.rewards(s)[0]
                  if (first?.start === 0 && first.end === s.length) return first.zh
                  return d.details(s) || local(s) || d.names(s.toLowerCase()) || s
                },
              )
            : undefined
        const subject = typeof reading === 'string' ? reading : reading?.subject
        function prepareText(source: string, previous: boolean) {
          const markers = inline
            ? Array.from(
                source.matchAll(/〚[^〚〛]+〛/g),
                (m) => [m.index, m.index + m[0].length] as const,
              )
            : []
          const replacements = previous
            ? rewards
            : [...(line?.people ?? []), ...rewards.filter(({ end }) => end <= source.length)]
          const prepared: ReaderBlock = prepareBlock(
            {
              id,
              text: source,
              kind: 'paragraph',
              verbatim: [
                ...markers,
                ...replacements.map(({ start, end }) => [start, end] as const),
              ],
            },
            d.matcher,
            d.stats.resolve,
          )
          if (subject) prepared.topic = subject
          protectGameNames(prepared, previous ? undefined : locale)
          const before = prepared.terms
          const refs =
            typeof reading === 'object'
              ? confirmReferences(prepared, reading.references, d.matcher)
              : []
          // 只替换独立、完整命中的范围。不得覆盖相交的代码或检索式。
          for (const { start, end, zh } of replacements) {
            const i = prepared.protectedRanges.findIndex(([a, b]) => a === start && b === end)
            if (i < 0) continue
            prepared.restoreTokens ??= [...prepared.tokens]
            prepared.restoreTokens[i] = zh
          }
          return { prepared, markers, before, refs }
        }
        const {
          prepared: block,
          markers: verbatim,
          before: beforeReferences,
          refs,
        } = prepareText(line?.instruction ?? text, false)
        if (line?.suffix) block.suffix = line.suffix
        const topic = [subject, ...refs].filter(Boolean).join('，') || undefined
        // 只剩一个受保护的原名（例如没有本服译名的完整阶级），无需付费翻译。
        if (block.protectedText === '⟦0⟧' && block.restoreTokens?.[0] === text) {
          emit(id, { type: 'skip' })
          continue
        }
        if (inline && (verbatim.length || !line?.suffix)) {
          if (!verbatim.length || inlineTags(block).length !== verbatim.length) {
            emit(id, { type: 'failed', message: '无法保留行内链接' })
            continue
          }
          // 仅向模型解释真实链接。强调边界已经占位，再命名会诱使服务把它改写成格式标签。
          const entities = block.tokens.flatMap((token, i) =>
            isInlineToken(token) && !fixedName.test(token) && !/^〚[+-]\d+〛$/.test(token)
              ? [{ placeholder: `⟦${i}⟧`, name: token.slice(1, -1) }]
              : [],
          )
          block.context = {
            text: entities.length || topic ? JSON.stringify({ entities, topic }) : '[]',
            fingerprint: inline === 'fixed' ? 'inline-fixed' : 'inline-v1',
          }
        } else if (context || topic)
          block.context = {
            text: JSON.stringify(
              context ? [{ relation: 'paragraph', text: context, topic }] : [{ topic }],
            ),
            fingerprint: context || '',
          }
        const original = block.terms
        block.terms = confirmSkills(block, skills)
        // 只缓存不带姓名的动作。角色仍在各自的段落中，写回时才取用。
        const person = line?.person
        const outgoing: ReaderBlock =
          person &&
          !context &&
          !topic &&
          block.context?.text === '[]' &&
          block.tokens.length === 1 &&
          block.restoreTokens?.[0] === person.zh &&
          !block.terms.length &&
          !block.modifiers.length &&
          !block.abbreviations.length
            ? {
                ...block,
                person: person.zh,
                source: block.protectedText.replace('⟦0⟧', personSlot),
                tokens: [personSlot],
                restoreTokens: [personSlot],
                protectedRanges: [[person.start, person.start + personSlot.length]],
              }
            : block
        const hashFor = (
          prepared: PreparedBlock,
          promptVersion: string = TRANSLATION_CACHE_VERSION,
          fingerprint = block.context?.fingerprint,
        ) =>
          cacheKey({
            text: prepared.source,
            protectedText: prepared.protectedText,
            tokens: prepared.tokens,
            game: 'poe2',
            locale,
            dictHash: JSON.stringify([
              fingerprint || undefined,
              prepared.modifiers,
              prepared.abbreviations,
              prepared.restoreTokens,
              ...(topic && promptVersion !== 'guide-v10' && promptVersion !== 'guide-v9'
                ? [topic]
                : []),
            ]),
            terms: prepared.terms,
            provider: 'native',
            model: '',
            params: '',
            promptVersion,
          }).then((key) => `${site}:${key}`)
        const history = async () => {
          // 旧版多链接段只允许原序。仍用原键读取，并按当前结构重新验收。
          const previousFormat =
            inline === true && verbatim.length > 1 && !/〚[+-]\d+〛/.test(text)
              ? 'inline-fixed'
              : block.context?.fingerprint
          const legacy: Promise<string>[] = []
          let priorBlock: PreparedBlock | undefined
          // v14 已分离奖励，缓存中仍有本行的真实人物，不能当作可跨人物复用的动作。
          legacy.push(hashFor(block, 'guide-v14'))
          // 任务标签和简写属性原先是普通正文。先按原范围验收旧缓存，再按新角色还原。
          const old =
            line || /\barmou?r applies to elemental\b/i.test(text)
              ? prepareText(text, true)
              : undefined
          if (old) {
            priorBlock = old.prepared
            if (inline)
              priorBlock.context = {
                text: '[]',
                fingerprint: inline === 'fixed' ? 'inline-fixed' : 'inline-v1',
              }
            priorBlock.terms = confirmSkills(priorBlock, skills)
          }
          const v13 = priorBlock ?? block
          legacy.push(hashFor(v13, 'guide-v13', v13.context?.fingerprint))
          let prior = { ...v13, terms: previousTerms(old?.before ?? beforeReferences) }
          prior.terms = confirmSkills(prior, skills)
          legacy.push(hashFor(prior, 'guide-v12', v13.context?.fingerprint))
          // 更早的版本没有简称语境，不能让不同指代的段落互借旧译文。
          if (
            !refs.length &&
            (rewards.length ||
              block.terms.some((t) => t.entryId.startsWith('item:')) ||
              block.tokens.some((s) => /\b(?:AND|OR|NOT)\b|^[A-Z]{2}\//.test(s)))
          ) {
            prior = prepareBlock(
              { id, text, kind: 'paragraph', verbatim: old?.markers ?? verbatim },
              d.legacyMatcher,
              d.stats.resolve,
              'legacy-cache',
            )
            protectGameNames(prior)
            prior.terms = previousTerms(confirmSkills(prior, skills))
            if (
              prior.protectedText !== block.protectedText ||
              prior.tokens.length !== block.tokens.length
            )
              legacy.push(hashFor(prior, 'guide-v12'))
          }
          if (!refs.length) {
            for (const v of ['guide-v11', 'guide-v10', 'guide-v9'])
              legacy.push(hashFor(prior, v, previousFormat))
          }
          const [previousHash, hashes] = await Promise.all([
            original !== block.terms ? hashFor({ ...block, terms: original }) : undefined,
            Promise.all(legacy),
          ])
          return {
            original: block,
            prior: priorBlock,
            restoreCached: line?.restoreCached,
            previousHash,
            hashes,
          }
        }
        tasks.push(
          hashFor(outgoing).then((hash) => ({
            task: { block: outgoing, hash, force: force || !!retranslate },
            history,
          })),
        )
      }
      const live = (t: Task) => !closed && epoch === gen && current.has(t.block.id)
      const prepared = (await Promise.all(tasks)).filter(({ task }) => live(task))
      const work = prepared.map(({ task }) => task)
      const currentHits = await readCache(
        d.store,
        work.filter((t) => !t.force).map((t) => t.hash),
      )
      const misses = []
      for (const { task, history } of prepared) {
        if (!live(task)) continue
        const { block, hash } = task
        if (task.force) {
          pending.set(block.id, task)
          continue
        }
        const entry = shared.get(hash)
        const hit = currentHits.get(hash) ?? entry?.result
        if (hit && deliverCached(block, hit)) continue
        // 暂停切章也要接收本页已发的同文结果。
        if (paused && engine && entry && entry.service === serviceKey(engine)) {
          void follow(task, entry, gen)
          continue
        }
        misses.push(history().then((old) => ({ task, ...old })))
      }

      if (misses.length) {
        const older = (await Promise.all(misses)).filter(({ task }) => live(task))
        const hits = await readCache(
          d.store,
          older.flatMap((t) => (t.previousHash ? [t.previousHash, ...t.hashes] : t.hashes)),
          false,
        )
        const used = new Set<string>()
        for (const { task, previousHash, hashes, original, prior, restoreCached } of older) {
          if (!live(task)) continue
          // 技能栏比正文晚挂载时，先复用已发出的同段请求。
          if (previousHash) {
            const entry = shared.get(previousHash)
            if (entry) {
              void follow(task, entry, gen)
              continue
            }
            const hit = hits.get(previousHash)
            if (hit && deliverCached(task.block, hit)) {
              used.add(previousHash)
              continue
            }
          }
          const found = hashes.find((hash, index) => {
            const hit = hits.get(hash)
            if (!hit) return false
            // 第一项 v14 已分离奖励。更早的段落先按原范围验收，再按当前角色还原。
            if (index === 0 || !prior) return deliverCached(original, hit)
            if (!restoreCached) return deliverCached(prior, hit)
            if (!validInline(prior, hit.text)) return false
            const checked = acceptCachedTranslation(prior, hit.text, hit.issues)
            return (
              checked.accepted &&
              deliverCached(original, { text: restoreCached(checked.text), issues: checked.issues })
            )
          })
          if (found) used.add(found)
          else {
            removePending(task.block.id)
            pending.set(task.block.id, task)
          }
        }
        // 只刷新实际采用的旧译文，避免无关的历史记录长期占用缓存。
        if (used.size) void d.store.getCachedBatch?.([...used]).catch(() => {})
      }
      // 预估和实际发送按同一组去重。只回传字数和任务分组，不传姓名或译文。
      if (
        !closed &&
        epoch === gen &&
        items.some((item) => !item.local && (item.inline || item.context || item.topic))
      )
        send({
          type: 'estimates',
          sizes: work
            .filter((t) => t.block.context || t.block.suffix)
            .map((t) => [
              t.block.id,
              taskChars(t),
              t.block.person || t.block.suffix ? t.hash : undefined,
            ]),
        })
      schedule()
    }
  }
  const pulse = setInterval(() => {
    if (inflight || (active && (queued || preparing || loadingEngine))) send({ type: 'working' })
  }, 15000)
  port.onDisconnect.addListener(() => {
    readers.delete(joinShared)
    clearHead()
    closed = true
    epoch++
    abort.abort()
    clearInterval(pulse)
    pending.clear()
  })
  port.onMessage.addListener((data) => {
    const m = data as {
      type: string
      only?: string | string[]
      ids: string[]
      visible?: string[]
      items: Input[]
      foreground: boolean
      used?: number
      hold?: boolean
      settle?: boolean
      ticket?: number
      force?: boolean
    }
    if (
      m.type === 'usage' &&
      typeof m.used === 'number' &&
      Number.isSafeInteger(m.used) &&
      m.used > used
    ) {
      used = m.used
      usage?.save(used)
      withdraw()
      schedule()
    }
    if (m.type === 'sync') {
      current = new Set(m.ids)
      // 确认前按当前待译正文重算，等新增段查完缓存再提示。已确认的范围绝不扩张。
      if (offer && !offer.approved && m.items.some((e) => !e.local && (!only || only.has(e.id))))
        withdraw()
      for (const id of pending.keys()) if (!current.has(id)) removePending(id)
      // 切阶段时先移除上一阶段的待译项，再判断是否需要优先翻译新首屏。
      if (!inflight && (m.force || (!pending.size && !preparing && m.items.some((e) => !e.local))))
        first = true
      for (const item of m.items) removePending(item.id)
      const gen = epoch
      preparing++
      void prepare(m.items, !!m.force, gen)
        .catch(() => {
          if (!closed && gen === epoch) halt('无法读取词库或缓存')
        })
        .finally(() => {
          preparing--
          schedule()
        })
      schedule()
    } else if (m.type === 'rank') {
      if (!foreground && m.foreground && !active) checkService()
      foreground = m.foreground
      visible = new Set(m.visible)
      ranks = new Map(m.ids.map((id, i) => [id, i]))
    } else if (m.type === 'start') {
      if (stopping) return
      withdraw()
      paused = false
      if (only && !m.only && !inflight) first = true
      only = m.only ? new Set(typeof m.only === 'string' ? [m.only] : m.only) : undefined
      consecutiveFailures = 0
      active = true
      schedule()
    } else if (m.type === 'pause') {
      paused = m.hold === true
      active = false
      withdraw()
    } else if (m.type === 'stop') {
      // 仍在阅读时只收完已发请求。关闭文档或放弃连接仍按原路径立即中断。
      if (m.settle) {
        active = paused = false
        withdraw()
        stopping = { error: '已停止', setup: false }
        schedule()
      } else halt()
    } else if (
      m.type === 'approve' &&
      active &&
      offer &&
      !offer.approved &&
      m.ticket === offer.ticket
    ) {
      offer.approved = true
      schedule()
    }
  })
}
