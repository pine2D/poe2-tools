import type { SelectionPort } from '../background/broker'
import type { BatchTiming } from '../background/quick'
import type { Site } from '../guide/sites'
import { articleScope, Paragraph, type Part, scanPage, tooltipRegion } from './native'
import { orb, type Position } from './orb'
import { originalSelection } from './original'
import { estimatedChars, offerText, type PopupState, popupPlans, type Scope } from './popup-state'
import { type Phase, readingState, reviewReason, unknownName, waitLabel } from './reader-state'
import { type ReadingTopic, readingTopics } from './reading-topic'

declare const chrome: {
  runtime: { connect(o: { name: string }): SelectionPort; sendMessage(m: object): Promise<unknown> }
  storage: {
    local: { get(keys: string[]): Promise<Record<string, unknown>>; set(v: object): Promise<void> }
  }
}
interface Entry {
  estimatedChars?: number
  estimateGroup?: string | undefined
  sent?: boolean
  id: string
  text: string
  scope: Part['scope']
  gem: boolean
  local: boolean
  parts: Part[]
  skills: string[]
  unresolved?: string
  review?: string
  terms?: [string, string][]
  pendingPaint?: boolean
  refresh?: 'pending' | 'kept'
  value?: string
  origin?: string
  error?: string
  game?: boolean
  skippedInGuide?: boolean
  pendingReward?: boolean
  skip?: boolean
  inline: boolean | 'fixed'
  taskTags?: Paragraph['taskTags']
  context?: string
  topic: ReadingTopic
}
export function startQuick(site: Site, allowAuto = true, initialOriginal = false) {
  const timing = {
    mounted: performance.now(),
    ready: 0,
    scan: 0,
    firstLocal: 0,
    firstCache: 0,
    firstRequest: 0,
    firstDelta: 0,
    firstAccepted: 0,
    firstWrite: 0,
    batches: [] as BatchTiming[],
    restored: 0,
    lastComplete: 0,
    writes: 0,
  }
  const path = location.pathname
  let port: SelectionPort | undefined
  let connecting: Promise<boolean> | undefined
  let finishConnection: ((ok: boolean) => void) | undefined
  let ready = false,
    closed = false,
    enabled = true,
    initialized = false,
    active = false,
    paused = false,
    ending = false,
    original = initialOriginal,
    missingService = false,
    setup = false
  let ticket: number | undefined
  let offer: PopupState['offer']
  let provider = '',
    limit = 0,
    serviceKnown = false
  let popupSession = crypto.randomUUID()
  let baseline: Set<string> | undefined
  let grant: unknown
  let realm = 'zh-CN'
  const manualScope = () => JSON.stringify([realm, provider])
  const approvedGuide = () => consent || (!!provider && grant === manualScope())
  let rewardTimer = 0
  let rewardExpired = false
  let localOnly = site !== 'mobalytics'
  let autoPending = false
  let automatic = false
  let message = '',
    seq = 0,
    requests = 0,
    sent = 0,
    used = 0,
    started = 0,
    first = 0,
    focus = 0
  const known = new Map<Text, Part>()
  let article: Element | null = null
  let removeOriginal = () => {}
  let entries = new Map<string, Entry>()
  const byId = new Map<string, Entry>()
  const live = () => !closed && location.pathname === path
  const post = (m: object) => {
    if (!ready || !live() || !port) return
    try {
      port.postMessage(m)
    } catch {
      disconnected(port)
    }
  }
  const ui = orb(command, (pos) => void chrome.storage.local.set({ guidePos: pos }))
  let phase: Phase = 'queue',
    lastChange = 0,
    lastPacket = 0,
    clock = 0,
    elapsed = 0
  let hiddenSites: string[] = [],
    full = false,
    consent = false
  let waking: string | undefined
  function waitingForEstimate() {
    for (const e of entries.values()) {
      if (
        !e.local &&
        (e.inline || e.context || e.topic) &&
        e.estimatedChars === undefined &&
        !e.skip &&
        !e.error &&
        e.origin !== 'dictionary'
      )
        return true
    }
    return false
  }
  function afterWake() {
    if (!ready || !serviceKnown || !waking || waitingForEstimate()) return
    const action = waking
    waking = undefined
    command(action)
  }
  let confirmation: import('./popup-state').ReaderRequest | undefined
  function requested(action: string) {
    if (action === 'one') {
      const item = errors()[focus % errors().length]
      if (
        !item ||
        !highlight ||
        !item.parts.some(
          (p) => (p instanceof Paragraph ? p.host : p.node.parentElement) === highlight,
        )
      )
        return
      return {
        action,
        provider,
        count: 1,
        chars: estimatedChars(item),
        stamp: popupSession + ':one:' + item.id,
        approved: !!item.sent,
      }
    }
    const scope = action as Scope
    const plan = popupPlans(entries, baseline, popupSession, state().canRetranslate).plans[scope]
    if (plan) return { ...plan, provider, action }
  }
  // 只重试失败段或重译指定段时，后续展开的正文仍可查缓存，但不随本次操作发出。
  let targetKeys: Set<string> | undefined
  const targetIds = () => targetKeys && [...targetKeys].flatMap((key) => entries.get(key)?.id ?? [])
  let forceOnReady = false
  let highlight: Element | undefined
  let reviewed: Entry | undefined
  let confirming: Entry | undefined
  function revoke(keepClick = false) {
    popupSession = crypto.randomUUID()
    confirmation = confirming = undefined
    if (!keepClick) waking = undefined
    for (const e of entries.values()) delete e.sent
  }
  const errors = () => Array.from(entries.values()).filter((e) => e.error)
  const waitMessage = (now: number) =>
    waitLabel(now - lastChange, phase === 'stream' && now - lastPacket > 5000 ? 'request' : phase)
  const state = () =>
    readingState([...entries.values()], {
      active,
      paused,
      ask: ticket !== undefined,
      setup,
      original,
      localOnly,
    })
  function update() {
    if (targetKeys && ready) {
      for (const key of targetKeys) {
        const target = entries.get(key)
        if (
          !target ||
          target.error ||
          target.skip ||
          (target.value && target.refresh !== 'pending')
        )
          targetKeys.delete(key)
      }
      if (!targetKeys.size) {
        targetKeys = undefined
        active = paused = false
        post({ type: 'pause' })
      }
    }
    const list = [...entries.values()]
    if (reviewed && (byId.get(reviewed.id) !== reviewed || !reviewReason(reviewed)))
      reviewed = confirming = undefined
    if (paused && !state().remaining) {
      paused = false
      post({ type: 'pause' })
      message = ''
    }
    const v = state()
    const now = performance.now()
    if (v.busy && !clock) {
      lastChange = started = now
      clock = window.setInterval(update, 1000)
    } else if (!v.busy && clock) {
      elapsed += now - started
      clearInterval(clock)
      clock = 0
    }
    const stalled = now - lastChange
    const wait = v.busy ? waitMessage(now) : ''
    const count = (origin: string) =>
      list.filter(
        (e) => e.origin === origin && !e.error && !e.pendingPaint && e.refresh !== 'pending',
      ).length
    const failed = errors()
    const selected = failed[focus % failed.length]
    const cached = count('cache')
    const unknown = list.filter(unknownName)
    const sample = unknown
      .slice(0, 3)
      .map((e) => e.text.slice(0, 36))
      .join('、')
    ui.update({
      ...v,
      done: v.done - count('dictionary'),
      total: v.total - count('dictionary'),
      ending,
      request: confirmation,
      offerCount: offer?.count ?? 0,
      added:
        baseline &&
        !v.busy &&
        !paused &&
        !original &&
        !missingService &&
        !ending &&
        ticket === undefined
          ? (popupPlans(entries, baseline, popupSession, false).plans.added?.count ?? 0)
          : 0,
      stalled: Math.floor(stalled / 1000),
      ticket,
      original,
      paused,
      consent: approvedGuide(),
      following: active,
      missingService,
      cached,
      located: !!highlight,
      reviewCost:
        reviewed && provider
          ? '向 ' + provider + ' 重新发送 ' + estimatedChars(reviewed) + ' 字符，可能产生费用。'
          : '',
      reviewDetail: reviewed ? (reviewReason(reviewed)?.detail ?? '') : '',
      wait,
      failure: selected?.error,
      slow: !!wait && stalled >= 20000,
      elapsed: Math.floor((elapsed + (clock ? now - started : 0)) / 1000),
      status:
        message ||
        (localOnly
          ? '未找到攻略正文'
          : paused
            ? '已暂停'
            : v.failed
              ? `${v.failed} 处未翻译`
              : v.settled && v.kept
                ? `有 ${v.kept} 段沿用原译文`
                : v.settled && v.review
                  ? `${v.review} 段待核对`
                  : v.settled && v.unrecognized
                    ? `还有 ${v.unrecognized} 项未识别`
                    : v.settled && v.pendingRewards
                      ? '正在加载任务奖励'
                      : v.complete
                        ? '正文翻译完成'
                        : v.busy
                          ? '正在翻译'
                          : v.total
                            ? '本地汉化'
                            : '未找到攻略正文'),
      detail: [
        `本地 ${count('dictionary')} · 缓存 ${cached} · AI ${count('engine')}`,
        `请求 ${requests} 次 · ${sent} 字`,
        v.retained ? `保留原文 ${v.retained} 项` : '',
        v.preservedNames ? `保留英文名 ${v.preservedNames} 段` : '',
        v.review > v.preservedNames ? `译文存疑 ${v.review - v.preservedNames} 段` : '',
        sample ? `未识别 ${v.unrecognized} 项 · ${sample}` : '',
        first ? `首段 ${first} ms` : '',
        selected?.error,
      ]
        .filter(Boolean)
        .join('\n'),
    })
  }
  // 锚定视口上缘的宿主段落。若浏览器已补偿，则差值自然为零。
  function preserve(write: () => void) {
    const anchor =
      window.scrollY > 0
        ? document
            .elementFromPoint(innerWidth * 0.4, innerHeight * 0.28)
            ?.closest('p,li,h1,h2,h3,h4,section')
        : null
    const top = anchor?.getBoundingClientRect().top
    write()
    if (top === undefined || !anchor?.isConnected) return
    const delta = anchor.getBoundingClientRect().top - top
    if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: 'instant' })
  }
  // 服务端输出的正文可能还在由页面脚本接管。读取、查缓存和请求照常进行。
  // 异步脚本在 load 之后仍可能重建正文。等这一轮变动结束，再按当时的节点写入。
  let waitingForPage =
    document.readyState !== 'complete' &&
    !!document.querySelector('script[async][src],script[defer][src],script[type="module"]')
  let loadTimer = 0
  let quietTimer = 0
  function cancelPageWait() {
    window.removeEventListener('load', afterLoad)
    clearTimeout(loadTimer)
    clearTimeout(quietTimer)
  }
  function allowWrite() {
    cancelPageWait()
    waitingForPage = false
    flush(true)
  }
  function afterLoad() {
    clearTimeout(quietTimer)
    quietTimer = window.setTimeout(allowWrite, 400)
  }
  function apply(e: Entry) {
    if (waitingForPage && e.value) return
    const writing = e.pendingPaint && e.origin === 'engine' && !original
    e.pendingPaint = false
    if (e.error === '原文已变化') delete e.error
    for (const part of e.parts) {
      if (e.terms) part.terms = e.terms
      else delete part.terms
      if (original || !e.value) part.restore()
      else if (!part.write(e.value)) e.error = '原文已变化'
    }
    if (writing && !e.error && timing.firstRequest) timing.firstWrite ||= performance.now()
  }
  // 同批缓存只测量一次阅读位置。写入前再次确认仍属于当前阶段。
  const dirty = new Set<Entry>()
  let paint = 0
  function flush(rebind = false) {
    clearTimeout(paint)
    paint = 0
    if (!live() || !dirty.size || waitingForPage) return
    preserve(() => {
      if (rebind) scan()
      else for (const e of dirty) if (byId.get(e.id) === e) apply(e)
    })
    dirty.clear()
    timing.writes++
    update()
    if (state().settled) {
      timing.lastComplete = performance.now()
      timing.restored ||= timing.lastComplete
    }
  }
  function rank() {
    const ordered = Array.from(entries.values())
      .filter((e) => !e.local)
      .map((e) => {
        let group = 4
        let distance = Infinity
        for (const p of e.parts) {
          const el = p.node.parentElement
          if (!el) continue
          const r = el.getBoundingClientRect()
          if (!r.width || !r.height) continue
          const onScreen = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth
          // Mobalytics 只送译攻略章节内的正文，作者也会用 H4–H6 写说明，按屏内位置一起排序。
          const priority = onScreen
            ? site === 'mobalytics' || el.closest('p,li,dd,blockquote,figcaption,td')
              ? 0
              : 1
            : r.top >= innerHeight
              ? 2
              : 3
          const offset = priority === 3 ? Math.abs(r.bottom) : r.top
          if (priority < group || (priority === group && offset < distance)) {
            group = priority
            distance = offset
          }
        }
        return { id: e.id, group, distance }
      })
      .sort((a, b) => a.group - b.group || a.distance - b.distance)
    const visible = ordered.filter((e) => e.group === 0).map((e) => e.id)
    post({ type: 'rank', ids: ordered.map((e) => e.id), visible, foreground: !document.hidden })
  }
  function visibilityChanged() {
    if (!document.hidden && missingService && !active && !port) connect()
    else rank()
  }
  // 首次打开时，同一段先以静态 HTML 出现，再由 Lexical 分几次挂载。
  // 只等首个正文节点稳定一轮，脚本未加载时最多等 3 秒，仍能读静态攻略。
  let firstText: Element | null = null
  let firstSeen = 0
  function waitingForEditor() {
    if (site !== 'mobalytics' || timing.scan || performance.now() - timing.mounted >= 3000)
      return false
    const editor = document.querySelector('main section .lexical-rich-text-content')
    if (!editor) return false
    const text = editor.matches('[data-lexical-editor]')
      ? editor.querySelector('[data-lexical-text]')
      : null
    if (text !== firstText) {
      firstText = text
      firstSeen = performance.now()
    }
    return !text || performance.now() - firstSeen < 200
  }
  function scan({ force = false, reconnect = false, starting = false, restoreOnly = false } = {}) {
    if (!live() || !enabled) return
    if (!ui.host.isConnected) document.documentElement.append(ui.host)
    if (waitingForEditor()) {
      refresh()
      return
    }
    firstText = null
    const skillNames = new Set<string>()
    const scope = articleScope(document, site, article)
    article = scope.root
    const parts = scanPage(document, site, known, skillNames, scope)
    // 筛选控件异常时仍须报告真正留下的缺词。翻译和缓存读取不等这个定时器。
    if (!parts.some((p) => p.pendingReward)) {
      clearTimeout(rewardTimer)
      rewardTimer = 0
      rewardExpired = false
    } else if (!rewardTimer && !rewardExpired) {
      rewardTimer = window.setTimeout(() => {
        rewardTimer = 0
        rewardExpired = true
        scan()
      }, 10000)
    }
    localOnly = scope.frozen || (site !== 'mobalytics' && !parts.some((p) => !p.local))
    if (localOnly && (active || paused)) {
      active = paused = false
      ticket = undefined
      message = ''
      post({ type: 'pause' })
    }
    if (!timing.scan && parts.length) timing.scan = performance.now()
    const next = new Map<string, Entry>()
    const fresh: Entry[] = []
    const retained = new Set(parts)
    const topics = readingTopics(parts)
    for (const p of known.values()) if (!retained.has(p)) p.restore()
    known.clear()
    for (const part of parts) known.set(part.node, part)
    for (const p of parts) {
      // 只给短片段附相邻原文，不重复传整段或混入被排除的节点。
      const parent = p.node.parentElement
      const inline =
        p instanceof Paragraph && (p.fixed ? 'fixed' : p.links.size > 0 || p.styles.size > 0)
      let context = p.cardTitle
      if (
        !(p instanceof Paragraph) &&
        !p.local &&
        p.text.length < 100 &&
        parent?.matches('p,li') &&
        parent.childNodes.length > 1
      ) {
        const fragments = Array.from(parent.childNodes, (n) => known.get(n as Text)?.text).filter(
          Boolean,
        )
        if (fragments.length > 1) context = fragments.join(' ').slice(0, 96)
      }
      const skills =
        !p.local && skillNames.size
          ? [...new Set(p.text.match(/\b[A-Z][a-z]+\b/g))].filter((name) => skillNames.has(name))
          : []
      const topic = topics.get(p) ?? ''
      const taskTags = site === 'domistae' && p instanceof Paragraph ? p.taskTags : undefined
      const key = JSON.stringify([
        p.local,
        p.text,
        context,
        inline,
        p.gem,
        p.scope,
        topic,
        taskTags,
      ])
      let entry = next.get(key)
      if (!entry) {
        entry = entries.get(key)
        // 同一段只在首次获得技能栏证据时补核。折叠或重绘技能栏不能丢弃在途请求和已读译文。
        // 段落离开当前页面或主动重译后，再按此刻展开的内容判断。
        const replace = force && !p.local && (!targetKeys || targetKeys.has(key))
        // 用户正在确认或等待重译时，不能因迟到的技能栏给同一段换号。
        if (
          !entry ||
          replace ||
          (!entry.skills.length && skills.length && !targetKeys?.has(key) && !entry.refresh)
        ) {
          if (restoreOnly) {
            // 技能控件可能只挂上了空壳，下轮必须重新取原文和链接。
            p.restore()
            known.delete(p.node)
            continue
          }
          // 重译仍用新段号隔离迟到的响应。相同原文、结构和语境下，新译文到达前继续显示旧结果。
          const previous = replace && entry?.value && !entry.error ? entry : undefined
          entry = {
            ...(previous ? { ...previous, refresh: 'pending' as const } : {}),
            id: `b${++seq}`,
            text: p.text,
            skills,
            gem: p.gem,
            scope: p.scope,
            local: p.local,
            parts: [],
            inline,
            taskTags,
            context,
            topic,
          }
          fresh.push(entry)
        }
        entry.parts = []
        next.set(key, entry)
      }
      entry.parts.push(p)
    }
    if (restoreOnly) {
      // 只重绑相同的段落，保留原请求。过渡中的增删待常规扫描统一核对。
      for (const [key, e] of entries) {
        if (!next.has(key)) e.parts = []
        else if (e.value && !e.pendingPaint) apply(e)
      }
      return
    }
    const changed = next.size !== entries.size || fresh.length > 0
    // 上限提示出现后、后台收到同步前，旧按钮也不能再确认已变化的范围。
    const expanded = !targetKeys && fresh.some((e) => !e.local)
    if (expanded && ticket !== undefined) {
      ticket = undefined
      message = ''
    }
    entries = next
    byId.clear()
    for (const e of entries.values()) {
      e.pendingReward =
        !rewardExpired && e.scope === 'quest' && e.parts.every((p) => p.pendingReward)
      e.skippedInGuide =
        e.local &&
        e.parts.some((p) => p.node.parentElement?.closest(`main section,article,${tooltipRegion}`))
      e.game = e.parts.some(
        (p) =>
          p.gem ||
          !!p.scope ||
          !!p.node.parentElement?.closest(
            '[data-lexical-decorator],[data-tippy-trigger-hover],[data-gem],[data-item],a[href*="/skills/"]',
          ),
      )
      byId.set(e.id, e)
      apply(e)
    }
    if (starting || changed || reconnect) rank()
    if (changed || reconnect) {
      if (!port) connect()
      // 唤醒时，保留在页面上的旧译文不能抵消用户刚确认的重译。
      const unsent = reconnect
        ? [...entries.values()].filter(
            (e) => (!e.value || e.refresh === 'pending') && !e.skip && !e.error,
          )
        : fresh
      post({
        type: 'sync',
        ids: [...byId.keys()],
        items: unsent.map(
          ({ id, text, local, context, inline, gem, scope, skills, topic, taskTags }) => ({
            id,
            ...(force && targetKeys && targetIds()?.includes(id) ? { retranslate: true } : {}),
            text,
            ...(skills.length ? { skills } : {}),
            gem,
            scope,
            local,
            context,
            inline,
            ...(topic ? { topic } : {}),
            ...(taskTags ? { taskTags } : {}),
          }),
        ),
        force: force && !targetKeys,
      })
    }
    if (autoPending && ready && !original && !localOnly) {
      autoPending = false
      automatic = true
      active = true
      started = performance.now()
      post({ type: 'start' })
    }
    update()
    return expanded
  }
  let settling = false
  let delay = 0,
    scroll = 0
  const refresh = () => {
    if (!delay)
      delay = window.setTimeout(() => {
        delay = 0
        settling = false
        scan()
      }, 220)
  }
  const onscroll = () => {
    clearTimeout(scroll)
    scroll = window.setTimeout(rank, 100)
  }
  // 动画结束时计算样式可从不可见变成可见，DOM 本身不一定再发生变化。
  const revealed = (event: Event) => {
    if (
      !(event.target instanceof Element) ||
      !event.target.closest(`main,article,[role=main],${tooltipRegion}`)
    )
      return
    if (
      event instanceof TransitionEvent &&
      !['opacity', 'visibility', 'display', 'content-visibility'].includes(event.propertyName)
    )
      return
    refresh()
  }
  const visibilityEvents = ['animationend', 'animationcancel', 'transitionend', 'transitioncancel']
  // 原站编辑器可能整组替换已译段落，也可能只把文字写回原句。用相同的原文、
  // 行内结构和语境重新匹配，不能按旧节点位置覆盖新阶段。其余变动仍合并扫描。
  function needsRepair(records: MutationRecord[]) {
    if (site !== 'mobalytics' || original || !live()) return false
    let added = false
    const changed = new Set<Text>()
    for (const r of records) {
      if (r.type === 'childList' && r.addedNodes.length) added = true
      if (r.type === 'characterData') changed.add(r.target as Text)
    }
    if (!added && !changed.size) return false
    for (const p of known.values()) {
      if (p.local || p.written === null) continue
      if (added && !p.node.isConnected) return true
      if (p instanceof Paragraph) {
        for (const [node, raw] of p.prose) {
          if (added && !node.isConnected) return true
          if (changed.has(node) && node.data === raw && !p.valid()) return true
        }
      } else if (changed.has(p.node) && p.node.data === p.original && !p.valid()) return true
    }
    return false
  }
  let repairing = 0
  const observer = new MutationObserver((records) => {
    if (waitingForPage && quietTimer) afterLoad()
    if (!repairing && needsRepair(records)) {
      // 避免与在同一轮微任务里反复写回文字的宿主互相触发。
      repairing = window.setTimeout(() => {
        repairing = 0
      }, 0)
      scan({ restoreOnly: true })
      clearTimeout(delay)
      delay = 0
      settling = true
      refresh()
      return
    }
    if (
      records.some(
        (r) =>
          r.target !== ui.host &&
          (r.attributeName !== 'data-state' ||
            (r.target instanceof Element && r.target.closest(tooltipRegion))) &&
          (r.type !== 'characterData' || !known.get(r.target as Text)?.valid()),
      )
    )
      refresh()
  })
  function finishMissing(
    reason: string,
    targets = targetIds(),
    sentOnly = false,
    unsent?: Set<string>,
  ) {
    for (const e of entries.values()) {
      if (targets && !targets.includes(e.id)) continue
      if (e.refresh === 'pending') e.refresh = 'kept'
      if (e.skip || e.value || e.error || unsent?.has(e.id) || (sentOnly && !e.sent)) continue
      e.error = reason
      apply(e)
    }
  }
  function disconnected(current: SelectionPort) {
    if (port !== current || !live()) return
    ending = false
    confirmation = confirming = waking = undefined
    const opening = !ready
    finishConnection?.(false)
    ready = false
    port = undefined
    ticket = undefined
    forceOnReady = false
    autoPending = false
    flush()
    if (targetKeys) {
      message = opening ? '未能连接扩展，请重试' : '连接中断'
      finishMissing(message)
      targetKeys = undefined
      active = paused = false
      update()
      return
    }
    let interrupted = false
    for (const e of entries.values())
      if (e.refresh === 'pending') {
        interrupted = true
        e.refresh = 'kept'
      }
    if (opening) {
      message = '未能连接扩展，请重试'
      if (active) finishMissing(message)
      active = false
    } else if (active && state().remaining) {
      paused = true
      active = false
      message = '连接中断，点击继续'
    } else if (interrupted) {
      active = false
      message = '重译中断，已保留原译文'
    } else if (!paused) message = ''
    update()
  }
  function launch() {
    if (!active || original || !ready) return
    const ids = targetIds()
    if (!ids) return post({ type: 'start' })
    if (ids.length) post({ type: 'start', only: ids.length === 1 ? ids[0] : ids })
  }
  function connect() {
    if (!live() || !enabled || port) return
    let current: SelectionPort
    try {
      current = chrome.runtime.connect({ name: `native:${location.origin}${path}` })
    } catch {
      active = paused = autoPending = false
      message = '扩展连接已失效，请刷新攻略页'
      finishMissing(message)
      targetKeys = undefined
      forceOnReady = false
      update()
      return
    }
    port = current
    popupSession = crypto.randomUUID()
    serviceKnown = false
    connecting = new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        disconnected(current)
        current.disconnect()
      }, 10000)
      finishConnection = (ok) => {
        clearTimeout(timer)
        connecting = finishConnection = undefined
        resolve(ok)
      }
    })
    current.onDisconnect.addListener(() => disconnected(current))
    current.onMessage.addListener((data) => {
      if (!live() || port !== current) return
      const m = data as {
        type: string
        only?: string[]
        ids?: string[]
        sizes: [string, number, string?][]
        unsent?: string[]
        id: string
        terms?: [string, string][]
        unresolved?: string
        review?: string
        text: string
        message: string
        origin: string
        setup: boolean
        error: string
        chars: number
        available: boolean
        retry: boolean
        used: number
        ticket: number
        count: number
        retryCount: number
        provider: string
        limit: number
        locale?: string
        sample: BatchTiming
      }
      if (m.type === 'ready') {
        if (realm !== (m.locale ?? 'zh-CN')) revoke(true)
        realm = m.locale ?? 'zh-CN'
        timing.ready = performance.now()
        ready = true
        finishConnection?.(true)
        used = Math.max(used, m.used ?? 0)
        post({ type: 'usage', used })
        const resume = active
        scan({ force: forceOnReady && (resume || paused), reconnect: true })
        forceOnReady = false
        if (resume) launch()
        afterWake()
        return
      }
      if (m.type === 'service') {
        if (provider !== (m.provider ?? '')) {
          revoke(true)
          if (provider) {
            consent = false
            paused = false
            ui.open(false)
          }
        }
        serviceKnown = true
        provider = m.provider ?? ''
        limit = m.limit ?? 0
        // 本地没有可用服务才拦截发送。远端拒绝、余额不足或协议中止允许用户主动再试。
        missingService = setup = !m.available
        afterWake()
        update()
        return
      }
      if (m.type === 'working') return post({ type: 'ack' })
      if (m.type === 'estimates') {
        for (const [id, chars, group] of m.sizes) {
          const e = byId.get(id)
          if (!e) continue
          e.estimatedChars = chars
          e.estimateGroup = group
        }
        afterWake()
        update()
        return
      }
      if (m.type === 'batch') {
        // 仅保留当前文档的前 24 个已返回批次，避免长时间跟随时持续增长。
        if (timing.batches.length < 24) timing.batches.push(m.sample)
        return
      }
      if (m.type === 'stream' || m.type === 'rate' || m.type === 'queue') {
        phase = m.type
        lastPacket = performance.now()
        if (m.type === 'stream' && timing.firstRequest) timing.firstDelta ||= lastPacket
        return
      }
      if (m.type === 'ask') {
        if (!active || original || !Number.isSafeInteger(m.ticket)) return
        // 页面可能还有一轮合并扫描待执行，先核对新挂载的正文再展示费用。
        if (scan() || !active || localOnly) return
        ticket = m.ticket
        offer = {
          ticket,
          provider: m.provider,
          chars: m.chars,
          count: m.count,
          retryCount: m.retryCount,
          stamp: popupSession + ':' + ticket,
        }
        used = m.used
        message = `本篇已用 ${m.used.toLocaleString('en-US')} 字符。${offerText(offer)}`
        ui.host.hidden = false
        update()
        ui.show('limit')
      } else if (m.type === 'withdraw') {
        if (ticket !== m.ticket) return
        ticket = undefined
        message = ''
      } else if (m.type === 'halt') {
        ending = false
        baseline ??= new Set(entries.keys())
        const targets = m.only ?? targetIds()
        targetKeys = undefined
        setup = !!m.setup
        message = m.error
        active = paused = false
        ticket = undefined
        finishMissing(message, targets, message === '已停止', new Set(m.unsent))
        // 未发出的正文保持待译，不能并入失败重试。只登记，不主动发送。
        if ((targets || message === '已停止' || m.unsent?.length) && ready)
          scan({ reconnect: true })
        update()
        if (!original && !localOnly && m.error !== '已停止') {
          const menu = setup ? 'settings' : 'error'
          if (targets) ui.show(menu, false)
          else ui.show(menu)
        }
      } else if (m.type === 'request') {
        for (const id of m.ids ?? []) {
          const e = byId.get(id)
          if (e) e.sent = true
        }
        timing.firstRequest ||= performance.now()
        phase = m.retry ? 'retry' : 'request'
        requests++
        sent += m.chars
        used = Math.max(used + m.chars, m.used ?? 0)
      } else {
        const e = byId.get(m.id)
        if (!e) return
        if (m.type === 'skip' && e.refresh !== 'pending') e.skip = true
        if ((m.type === 'failed' || m.type === 'skip') && e.refresh === 'pending') {
          e.refresh = 'kept'
          update()
          return
        }
        if (m.type === 'text') {
          delete e.refresh
          lastChange = performance.now()
          if (m.terms) e.terms = m.terms
          else delete e.terms
          if (m.unresolved) e.unresolved = m.unresolved
          else delete e.unresolved
          if (m.review) e.review = m.review
          else delete e.review
          if (m.origin === 'dictionary' && !timing.firstLocal) timing.firstLocal = performance.now()
          if (m.origin === 'cache' && !timing.firstCache) timing.firstCache = performance.now()
          e.pendingPaint = true
          e.value = m.text
          e.origin = m.origin
          delete e.error
        }
        if (
          !timing.firstAccepted &&
          timing.firstRequest &&
          m.type === 'text' &&
          m.origin === 'engine'
        ) {
          timing.firstAccepted = performance.now()
          first = Math.round(timing.firstAccepted - timing.firstRequest)
        }
        if (m.type === 'failed') e.error = m.message
        dirty.add(e)
        if (!paint) paint = window.setTimeout(flush, 12)
        return
      }
      update()
    })
  }
  function popup(action = 'status', stamp?: string, remember = false): PopupState {
    if (!live()) return { ok: false }
    if (!initialized) return { ok: action === 'status', loading: true }
    if (!enabled) return { ok: true, disabled: true }
    if (!port) connect()
    // 只有确认时强制重扫。普通进度查询复用原页的合并扫描，不能反复打断懒加载。
    if (stamp && ready && !settling) scan()
    const status = command('status')
    const v = state()
    const estimating = !v.busy && !paused && ticket === undefined && waitingForEstimate()
    const locked =
      ending ||
      !ready ||
      !serviceKnown ||
      settling ||
      estimating ||
      localOnly ||
      missingService ||
      v.busy ||
      paused ||
      original ||
      ticket !== undefined
    const { plans, ids }: ReturnType<typeof popupPlans> = locked
      ? { plans: {}, ids: {} }
      : popupPlans(entries, baseline, popupSession, v.canRetranslate)
    if (action === 'status') {
      const result: PopupState = {
        ok: true,
        active: v.busy || ending,
        ending,
        paused,
        original,
        localOnly,
        settled: v.settled,
        used,
        local: status.local ?? 0,
        done: v.done - (status.local ?? 0),
        total: v.total - (status.local ?? 0),
        remaining: v.remaining,
        failed: v.failed,
        preservedNames: v.preservedNames,
        cached: status.cached ?? 0,
        orbHidden: !!ui.host.hidden,
        missingService,
        provider,
        limit,
        plans,
        loading:
          (!ready || !serviceKnown || settling || estimating || (!localOnly && !timing.scan)) &&
          !!port,
        consent: approvedGuide(),
        error:
          !v.busy && !paused && ticket === undefined ? message || errors()[0]?.error || '' : '',
        wait: v.busy ? waitMessage(performance.now()) : '',
      }
      if (ticket !== undefined && offer?.ticket === ticket) result.offer = offer
      return result
    }
    if (action === 'show') {
      ui.host.hidden = false
      update()
      return { ok: true }
    }
    if (action === 'approve') {
      if (!ticket || !stamp || offer?.stamp !== stamp || offer.ticket !== ticket)
        return { ok: false }
      return command('approve', ticket)
    }
    if (action === 'resume') {
      if (!paused || missingService || !ready || !serviceKnown) return { ok: false }
      if (original) command('toggle')
      return command('resume')
    }
    if (['toggle', 'pause', 'stop', 'locate', 'review-locate'].includes(action)) {
      const result = command(action)
      if (result.ok && action === 'locate') ui.show('issues')
      if (result.ok && action === 'review-locate') ui.show('review')
      return result
    }
    const scope = action as Scope
    if (!stamp || !Object.hasOwn(plans, scope) || plans[scope]?.stamp !== stamp)
      return { ok: false }
    const selected =
      scope === 'added' || scope === 'kept' || scope === 'force' ? new Set(ids[scope]) : undefined
    const result = command(
      scope === 'kept' || scope === 'force'
        ? 'force-start'
        : scope === 'added'
          ? 'remaining'
          : scope,
      undefined,
      true,
      selected,
    )
    if (result.ok && remember && scope !== 'force' && scope !== 'kept') {
      grant = manualScope()
      void chrome.storage.local.set({ readerGuideConsent: grant })
    }
    return result
  }
  function command(
    action: string,
    approvedTicket?: number,
    approved = false,
    selectedIds?: Set<string>,
  ) {
    if (!enabled || !live()) return { ok: false }
    flush()
    if (action === 'status') {
      // 先结清宿主刚刚触发的重绘，避免把失效节点计入已完成。
      if (delay && ready && !settling) {
        clearTimeout(delay)
        delay = 0
        scan()
      }
      const v = state()
      return {
        ok: true,
        timing,
        localOnly,
        local: [...entries.values()].filter(
          (e) => e.origin === 'dictionary' && !e.error && !e.pendingPaint,
        ).length,
        cached: [...entries.values()].filter(
          (e) => e.origin === 'cache' && !e.error && !e.pendingPaint && e.refresh !== 'pending',
        ).length,
        remaining: v.remaining,
        retained: v.retained,
        unrecognized: v.unrecognized,
        review: v.review,
        preservedNames: v.preservedNames,
        pendingRewards: v.pendingRewards,
        settled: v.settled,
        active: v.busy,
        original,
        paused,
        complete: v.complete,
        following: active,
        done: v.done,
        total: v.total,
        failed: v.failed,
        requests,
        sent,
        first,
        used,
        ask: ticket !== undefined,
        setup,
      }
    }
    if (
      ending &&
      !['stop', 'toggle', 'return-settings', 'hide', 'hide-once', 'settings-page'].includes(action)
    )
      return { ok: false }
    if (action === 'popup-start') ui.host.hidden = false
    if (action === 'toggle' || action === 'stop' || action === 'hide' || action.startsWith('hide-'))
      waking = confirmation = undefined
    if (action === 'stop-return' || action === 'return-settings') {
      if (action === 'stop-return') command('stop')
      void chrome.runtime
        .sendMessage({ type: 'return-options', stopped: action === 'stop-return' })
        .catch(() => {})
      return { ok: true }
    }
    if (action === 'confirm-start' || action === 'remember-start') {
      if (!confirmation) return { ok: false }
      const previous = confirmation
      confirmation = undefined
      scan()
      if (
        !ready ||
        !serviceKnown ||
        settling ||
        paused ||
        original ||
        missingService ||
        localOnly ||
        state().busy ||
        ticket !== undefined ||
        requested(previous.action)?.stamp !== previous.stamp ||
        previous.provider !== provider
      ) {
        message = '页面已变化，请重新选择。'
        update()
        ui.show('error', false)
        return { ok: false }
      }
      if (previous.action !== 'one')
        return { ok: popup(previous.action, previous.stamp, action === 'remember-start').ok }
      if (action === 'remember-start') {
        grant = manualScope()
        void chrome.storage.local.set({ readerGuideConsent: grant })
      }
      return command('one', undefined, true)
    }
    if (action === 'popup-start' && (original || localOnly)) action = 'toggle'
    if (
      (original || localOnly) &&
      [
        'start',
        'remaining',
        'resume',
        'confirm-start',
        'remember-start',
        'force-start',
        'retry',
        'one',
        'force',
        'approve',
      ].includes(action)
    )
      return { ok: false }
    if (action === 'popup-start' && ticket !== undefined) {
      ui.show('limit')
      return { ok: true }
    }
    if (action === 'popup-start' && state().settled) action = 'toggle'
    // 只有用户刚刚定位并确认的同一段可以绕过缓存。宿主重绘后不按序号猜下一段。
    let reviewTarget: Entry | undefined
    if (action === 'review-one' || action === 'review-send') {
      if (original || localOnly || !reviewed || !state().canRetranslate) return { ok: false }
      scan()
      if (!reviewed || !state().canRetranslate || !reviewed.parts.some((p) => p.node.isConnected))
        return { ok: false }
      if (missingService) {
        ui.show('settings')
        return { ok: true }
      }
      if (!ready || !serviceKnown) {
        if (action === 'review-send') return { ok: false }
        waking = action
        if (!port) connect()
        return { ok: !!port }
      }
      if (action === 'review-one') {
        confirming = reviewed
        ui.show('review-confirm')
        return { ok: true }
      }
      if (confirming !== reviewed) return { ok: false }
      reviewTarget = reviewed
      action = 'force-start'
    }
    if (action === 'popup-start')
      action = paused ? 'resume' : setup ? 'settings-page' : state().failed ? 'retry' : 'start'
    if (action === 'retry' && !errors().length) return { ok: false }
    if (action === 'remaining' && !approved) action = 'start'
    if (action === 'resume') action = 'start'
    if (
      ['start', 'retry', 'one', 'added', 'force', 'kept', 'force-start', 'remaining'].includes(
        action,
      )
    ) {
      if (missingService) {
        ui.show('settings')
        return { ok: true }
      }
      // 休眠后等本篇的服务与页面同时就绪。握手失败和撤权均取消这次点击。
      if (!approved && !paused && action !== 'force-start' && (!ready || !serviceKnown)) {
        waking = action
        if (!port) connect()
        return { ok: !!port }
      }
      if (action === 'force-start' && !state().canRetranslate) return { ok: false }
    }
    if (
      !approved &&
      !paused &&
      !original &&
      !localOnly &&
      !missingService &&
      serviceKnown &&
      ['start', 'retry', 'one', 'added', 'force', 'kept'].includes(action)
    ) {
      if (!ready || settling || state().busy || ticket !== undefined) return { ok: false }
      scan()
      if (waitingForEstimate()) {
        waking = action
        return { ok: true }
      }
      const plan = requested(action)
      if (!plan) return { ok: false }
      if (action === 'force' || action === 'kept' || (!plan.approved && !approvedGuide())) {
        confirmation = plan
        update()
        ui.show('confirm')
        return { ok: true }
      }
      if (action !== 'one') return { ok: popup(action, plan.stamp).ok }
    }
    if (action === 'forget') {
      revoke()
      consent = false
      grant = undefined
      void chrome.storage.local.set({ readerConsent: false, readerGuideConsent: false })
    }
    const remainingOnly = action === 'remaining'
    if (remainingOnly) {
      if (paused || state().busy || !state().remaining) return { ok: false }
      action = 'start'
    }
    if (action === 'force-start') action = 'force'
    if (action === 'settings-page') action = 'settings'
    if (action.startsWith('mode-')) {
      void chrome.storage.local.set({ readerSelection: action.slice(5) })
      return { ok: true }
    }
    if (action === 'mode') {
      full = !full
      void chrome.storage.local.set({ readerFull: full })
      return { ok: true }
    }
    if (action.startsWith('hide-')) {
      if (action === 'hide-site')
        void chrome.storage.local.set({ readerHidden: [...new Set([...hiddenSites, site])] })
      if (action === 'hide-all') void chrome.storage.local.set({ readerHiddenAll: true })
      action = 'hide'
    }
    if (['show', 'locate', 'review-locate'].includes(action)) ui.host.hidden = false
    if (action === 'show') {
      void chrome.storage.local.set({
        readerHiddenAll: false,
        readerHidden: hiddenSites.filter((s) => s !== site),
      })
      ui.open(true)
      update()
      return { ok: true }
    }
    if (action === 'hide') {
      ui.open(false)
      ui.host.hidden = true
    } else if (action === 'settings') void chrome.runtime.sendMessage({ type: 'quick-settings' })
    else if (action === 'toggle') {
      reviewed = confirming = undefined
      autoPending = false
      original = !original
      if (original) {
        baseline ??= new Set(entries.keys())
        paused = (paused || active) && !state().settled
        active = false
        ticket = undefined
        message = ''
        post({ type: 'pause', ...(paused && { hold: true }) })
      }
      preserve(() => {
        for (const e of entries.values()) apply(e)
      })
      // 切换后宿主可能重建行内链接；合并到现有扫描，重新核对节点与文字。
      refresh()
    } else if (action === 'pause') {
      if (!active) return { ok: false }
      active = false
      paused = true
      ticket = undefined
      message = ''
      post({ type: 'pause', hold: true })
    } else if (action === 'stop') {
      baseline ??= new Set(entries.keys())
      const targets = targetIds()
      targetKeys = undefined
      forceOnReady = false
      autoPending = false
      active = paused = false
      ticket = undefined
      message = '已停止'
      if (!ending && ready && serviceKnown) {
        ending = true
        message = '正在收尾'
        post({ type: 'stop', settle: true })
      } else {
        const forced = ending
        ending = false
        post({ type: 'stop' })
        finishMissing(message, targets, forced)
        if ((forced || targets) && ready) scan({ reconnect: true })
      }
    } else if (action === 'approve') {
      if (!active || ticket === undefined || approvedTicket !== ticket || !ready)
        return { ok: false }
      // 确认前先同步切换章节或折叠后失效的段落。后台会核对同一批任务。
      scan()
      if (!active || approvedTicket !== ticket) return { ok: false }
      post({ type: 'approve', ticket })
      ticket = undefined
      message = ''
    } else if (action === 'locate' || action === 'review-locate') {
      let target: Entry | undefined
      if (action === 'review-locate') {
        if (original || localOnly) return { ok: false }
        const rows = [...entries.values()].filter(reviewReason)
        if (!rows.length) return { ok: false }
        const next = reviewed ? rows.indexOf(reviewed) + 1 : 0
        target = reviewed = rows[next % rows.length]
        confirming = highlight = undefined
      } else {
        const failed = errors()
        if (!failed.length) return { ok: false }
        focus = highlight ? (focus + 1) % failed.length : 0
        target = failed[focus]
        reviewed = confirming = undefined
      }
      const part = target?.parts[0]
      const node = part instanceof Paragraph ? part.host : part?.node.parentElement
      if (action === 'locate') highlight = node ?? undefined
      node?.animate?.([{ outline: '2px solid #ffd879' }, { outline: '2px solid transparent' }], {
        duration: 1800,
      })
      node?.scrollIntoView?.({
        block: 'center',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    } else if (['start', 'popup-start', 'retry', 'one', 'force'].includes(action)) {
      if (ticket !== undefined) {
        ui.show('limit')
        return { ok: true }
      }
      const failed = errors()
      if (action === 'retry' && !failed.length) return { ok: false }
      const selected = failed[focus % failed.length]
      if (action === 'one' && (!selected || state().busy || paused)) return { ok: false }
      highlight = undefined
      reviewed = confirming = undefined
      phase = 'queue'
      const resuming = paused && action !== 'retry' && action !== 'one'
      if (!resuming) automatic = false
      // 阅读计时会随暂停重启，首段延迟则从本轮第一批发出时计起。
      if ((!active && !resuming) || action === 'force') {
        first =
          timing.firstRequest =
          timing.firstDelta =
          timing.firstAccepted =
          timing.firstWrite =
            0
      }
      active = true
      paused = setup = original = false
      message = ''
      if (!resuming) {
        if (!selectedIds && action === 'start') baseline = undefined
        targetKeys =
          action === 'one' || action === 'retry' || reviewTarget || remainingOnly || selectedIds
            ? new Set()
            : undefined
        if (targetKeys) post({ type: 'pause' })
        for (const [key, e] of entries) {
          if (selectedIds) {
            if (selectedIds.has(e.id)) targetKeys?.add(key)
            continue
          }
          if (remainingOnly) {
            if (!e.value && !e.error && !e.skip && !e.local) targetKeys?.add(key)
            continue
          }
          if (reviewTarget) {
            if (e === reviewTarget) targetKeys?.add(key)
            continue
          }
          if (action === 'one' ? e !== selected : !e.error) continue
          targetKeys?.add(key)
          // 尚在查询本地缓存的段落继续使用原段号，避免重新排队和漏收查询结果。
          entries.delete(key)
        }
      }
      if (!ready) {
        if (!resuming) forceOnReady = action === 'force'
        if (forceOnReady) {
          for (const [key, e] of entries)
            if (
              (!targetKeys || targetKeys.has(key)) &&
              e.value &&
              (e.origin === 'cache' || e.origin === 'engine')
            )
              e.refresh = 'pending'
        } else scan()
        if (active && !port) connect()
      } else {
        scan({ force: action === 'force', starting: true })
        launch()
      }
    }
    update()
    return { ok: true }
  }
  void chrome.storage.local
    .get([
      'guideAuto',
      'guidePos',
      'guideDisabled',
      'readerFull',
      'readerHiddenAll',
      'readerHidden',
      'readerConsent',
      'readerGuideConsent',
    ])
    .then((v) => {
      if (!live()) return
      initialized = true
      if ((v.guideDisabled as string[] | undefined)?.includes(site)) {
        enabled = false
        ui.host.hidden = true
        return
      }
      if (waitingForPage) {
        if (document.readyState === 'complete') afterLoad()
        else window.addEventListener('load', afterLoad, { once: true })
        // 慢资源和持续变动都不能无限期阻止阅读。
        loadTimer = window.setTimeout(allowWrite, 5000)
      }
      consent = v.readerConsent === true
      grant = v.readerGuideConsent
      full = v.readerFull === true
      ui.full(full)
      hiddenSites = Array.isArray(v.readerHidden) ? v.readerHidden : []
      ui.host.hidden = v.readerHiddenAll === true || hiddenSites.includes(site)
      if (v.guidePos) ui.place(v.guidePos as Position)
      autoPending =
        allowAuto && !original && (v.guideAuto as string[] | undefined)?.includes(site) === true
      removeOriginal = originalSelection(
        known,
        (range) => {
          if (!original) return ''
          const text = range.toString().trim()
          for (const e of entries.values()) {
            if (
              e.value &&
              !e.error &&
              !e.inline &&
              e.text.trim() === text &&
              e.parts.some((p) => p.valid() && p.intersects(range))
            )
              return e.value
          }
          return ''
        },
        async () => {
          if (!live() || !enabled) return false
          if (!port) connect()
          return ready || (await connecting) === true
        },
      )
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: [
          'hidden',
          'open',
          'aria-hidden',
          'aria-modal',
          'aria-selected',
          'id',
          'role',
          'contenteditable',
          'data-ad',
          'data-ad-slot',
          'class',
          'style',
          'data-tippy-root',
          'data-popper-placement',
          'data-state',
        ],
      })
      for (const event of visibilityEvents) document.addEventListener(event, revealed, true)
      window.addEventListener('scroll', onscroll, true)
      document.addEventListener('visibilitychange', visibilityChanged)
      connect()
    })
  return {
    command,
    popup,
    showReturn: () => ui.show('return'),
    // 服务更换后只重连，不还原已写入的译文，也不沿用本篇的自动跟随。
    refreshService() {
      revoke()
      consent = false
      provider = ''
      serviceKnown = false
      active = paused = autoPending = forceOnReady = false
      ticket = targetKeys = confirming = undefined
      ui.open(false)
      message = ''
      const previous = port
      if (previous) disconnected(previous)
      previous?.disconnect()
      connect()
    },
    get original() {
      return original
    },
    preferences(changes: Record<string, { newValue?: unknown; oldValue?: unknown }>) {
      if (changes.guideAuto) {
        const sites = changes.guideAuto.newValue
        if (!Array.isArray(sites) || !sites.includes(site)) {
          if (
            Array.isArray(changes.guideAuto.oldValue) &&
            changes.guideAuto.oldValue.includes(site)
          )
            revoke()
          autoPending = false
          if (automatic) {
            automatic = active = paused = false
            ticket = undefined
            message = ''
            // 撤销的是后续自动发送。让在途批次照常交付，不销毁连接或清空已读内容。
            post({ type: 'pause' })
            ui.open(false)
            update()
          }
        }
      }
      if (changes.readerGuideConsent) {
        grant = changes.readerGuideConsent.newValue
        if (!grant) revoke()
        update()
      }
      if (changes.readerConsent) {
        consent = changes.readerConsent.newValue === true
        if (!consent) revoke()
        update()
      }
      if (changes.readerFull) {
        full = changes.readerFull.newValue === true
        ui.full(full)
      }
      if (changes.readerHidden || changes.readerHiddenAll) {
        void chrome.storage.local.get(['readerHidden', 'readerHiddenAll']).then((v) => {
          if (!live() || !enabled) return
          hiddenSites = Array.isArray(v.readerHidden) ? v.readerHidden : []
          ui.host.hidden = v.readerHiddenAll === true || hiddenSites.includes(site)
        })
      }
    },
    close() {
      closed = true
      cancelPageWait()
      finishConnection?.(false)
      removeOriginal()
      observer.disconnect()
      for (const event of visibilityEvents) document.removeEventListener(event, revealed, true)
      clearInterval(clock)
      clearTimeout(delay)
      clearTimeout(repairing)
      clearTimeout(rewardTimer)
      clearTimeout(paint)
      dirty.clear()
      clearTimeout(scroll)
      window.removeEventListener('scroll', onscroll, true)
      document.removeEventListener('visibilitychange', visibilityChanged)
      port?.disconnect()
      for (const p of known.values()) p.restore()
      ui.destroy()
    },
  }
}
