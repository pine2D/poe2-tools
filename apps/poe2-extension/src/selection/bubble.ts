import type { GuideBlock } from '@poe2-tools/guide-core'
import { el } from '../guide/dom'
import { TERM_STYLE, translatedText } from '../guide/translated-text'
import { brandMark } from '../ui/brand'
import { disclosure, icon, labelIcon } from '../ui/icons'
import { captureSelection } from './capture'
import { bubbleWidth, entryPosition } from './entry-position'
import { MAX_SELECTION_CHARS, type SelectionAction, type SelectionResult } from './protocol'

export type SelectionTranslator = (
  block: GuideBlock,
  signal: AbortSignal,
  action: SelectionAction,
  target?: string,
  remember?: boolean,
) => Promise<SelectionResult>
declare const chrome: {
  storage: {
    local: { get(k: string[]): Promise<Record<string, unknown>> }
    onChanged: { addListener(f: () => void): void; removeListener(f: () => void): void }
  }
  runtime: { sendMessage(v: object): Promise<unknown> }
}
// 第五版划词卡由扩展自有 Shadow DOM 绘制。宿主页的容器宽度与字体不参与布局。
const STYLE = `
:host {all:initial; position:fixed!important; display:block!important; width:max-content!important;max-width:calc(100vw - 24px); color-scheme:dark; --ink:#f3eadc;--gold:#ebc785;--dim:#c6baa8}
*{box-sizing:border-box}
[hidden]{display:none!important}
.panel{width:368px;max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);overflow:auto;overflow-anchor:none;scrollbar-width:thin;scrollbar-color:#92754a transparent;overscroll-behavior:contain;background:linear-gradient(113deg,#27221b,#161412);border:1px solid #796445;border-radius:8px;box-shadow:0 4px 9px #08070652,0 12px 32px #05040487,inset 0 1px #f5ce8b12;color:var(--ink);padding:8px 12px 10px;font:15px/1.6 system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
:host([data-pinned]) .panel{border-color:#d1a864}
.panel.short:not(:has(details[open])){width:258px}
.panel.entry{padding:0;overflow:visible;box-shadow:none;background:none;border:0;width:max-content}
.entry .bubble-head,.entry .result,.entry .selected{display:none}
.entry .actions{margin:0}
.entry .meta:not([hidden]){padding:5px 8px;background:#201d19;border:1px solid #806640;border-radius:5px}
.bubble-head,.actions,.result,button,summary,label{display:flex;align-items:center;gap:4px}
.bubble-head {position:sticky;top:-8px;background:linear-gradient(113deg,#27221b,#1b1815);margin:-5px -5px 2px;padding:4px 0;z-index:1}
.bubble-head span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
button,summary{appearance:none;border:1px solid transparent;background:none;color:var(--gold);justify-content:center;padding:3px 5px;min-height:30px;border-radius:5px;font:500 14px/1.45 system-ui,sans-serif;cursor:pointer;transition:background-color .12s,border-color .12s}
button:disabled{cursor:default;color:var(--dim)}
button:not(:disabled):hover,summary:hover{background:#ffffff0f;color:#fff2d9}
button:focus-visible,summary:focus-visible,.output:focus-visible,input:focus-visible{outline:2px solid #ffda92;outline-offset:0}
button[data-action=move]{flex:1;min-width:0;justify-content:flex-start;color:var(--dim);font-size:13px;touch-action:none;user-select:none;cursor:grab}
button[data-action=move]:active{cursor:grabbing}
.ui-icon,.brand-mark,svg{display:block;flex:none}
button[aria-pressed=true]{border-color:#ae8b51;background:#594325;color:#ffe499}
.entry button[data-action=translate]{padding:2px;border-radius:50%;width:32px;height:32px;background:#171512;box-shadow:0 4px 15px #07070bbc}
.result{justify-content:space-between;align-items:start}
p,.source,.output{margin:3px 0;white-space:pre-wrap;user-select:text;min-width:0}
.result:has(.output[hidden]),.actions:not(:has(button:not([hidden]))){display:none}
.short .output{color:#ffe8b9;font:700 19px/1.45 ui-serif,"Songti SC",serif;cursor:pointer}
.meta{color:#e8ce9e;font-size:14px}
.meta[data-tone=error]{color:#ffb39e}
.meta[data-tone=ok]{color:#c4dfac}
.selected:not([hidden])+.result{margin-top:5px}
.actions{justify-content:flex-end;flex-wrap:wrap;margin-top:6px;gap:8px}
details{color:var(--ink);font-size:14px;min-width:0}
summary{list-style:none;flex-direction:row-reverse;width:fit-content;margin-left:auto;padding-right:0}
summary::-webkit-details-marker{display:none}
details[open] summary svg{transform:rotate(180deg)}
.consent{display:flex;gap:6px;align-items:center;font-size:14px;margin:5px 0}
input{accent-color:#c69954;width:16px;height:16px}
.panel.confirm{border-color:#ac8650}
.confirm .actions button{border:1px solid #8d704a;min-width:68px;background:linear-gradient(#383127,#25211d)}
.confirm .actions [data-action=translate]{background:linear-gradient(#ac3422,#671c12);border-color:#d8af71;color:#fff3dd}
@media(pointer:coarse){button,summary,.entry button[data-action=translate],.consent{min-height:44px;min-width:44px}.bubble-head{gap:0}}
@media(prefers-reduced-motion:reduce){button,summary{transition:none}}
@media(forced-colors:active){.panel,button{border:1px solid CanvasText}button[aria-pressed=true]{outline:2px solid Highlight}}
`

export const MAX_BUBBLES = 6
interface Bubble {
  host: HTMLElement
  panel: HTMLElement
  range?: Range
  temporary?: boolean
  refresh?(): void
  readonly persistent: boolean
  busy: boolean
  pinned: boolean
  entry: boolean
  position(): void
  close(): void
  notify(message: string, tone?: 'ok' | 'error'): void
  clearNotice(): void
  cleanup(): void
}

export function installSelection(
  doc: Document,
  win: Window,
  translate: SelectionTranslator,
  options: {
    paragraph?: (range: Range) => string
    hover?: (element: Element) => Range | undefined
    translated?: (range: Range) => string
    gameName?: (range: Range) => boolean
    guide?: boolean
    preferences?: boolean
  } = {},
) {
  let mode = 'flag',
    alt = false,
    consent = false,
    paused = false
  const preferences =
    (options.guide || options.preferences) && typeof chrome !== 'undefined' && chrome.storage?.local
  const refresh = (changes?: Record<string, unknown>, area?: string) => {
    if (
      changes &&
      (area !== 'local' ||
        !(
          'readerSelection' in changes ||
          'readerAlt' in changes ||
          'readerServiceRevision' in changes ||
          'guideLocale' in changes ||
          'readerConsent' in changes ||
          'readerSelectionConsent' in changes
        ))
    )
      return
    if (preferences)
      void preferences
        .get(['readerSelection', 'readerConsent', 'readerSelectionConsent', 'readerAlt'])
        .then((v) => {
          alt = v.readerAlt === true
          mode = String(v.readerSelection ?? 'flag')
          consent = (v.readerSelectionConsent ?? v.readerConsent) === true
          if (
            changes &&
            ('readerServiceRevision' in changes ||
              'guideLocale' in changes ||
              'readerSelectionConsent' in changes)
          )
            for (const c of [...cards]) c.refresh?.()
        })
  }
  if (preferences) {
    refresh()
    chrome.storage.onChanged.addListener(refresh)
  }
  const page = globalThis as { __poe2Selection?: unknown; __readerPause?: (value: boolean) => void }
  if (options.guide)
    page.__readerPause = (value) => {
      paused = value
      if (value) dismiss()
    }

  const cards = new Set<Bubble>()
  let active: Bubble | undefined
  const raise = (card: Bubble) => {
    cards.delete(card)
    cards.add(card)
    active = card
    // 新入口必须能点击；展开为结果后仍遵循用户的置顶顺序。
    const rank = (item: Bubble) => (item.entry ? 2 : Number(item.pinned))
    const ordered = [...cards].sort((a, b) => rank(a) - rank(b))
    ordered.forEach((c, i) => {
      c.host.style.zIndex = String(2147483647 - MAX_BUBBLES + i)
    })
  }
  const dismiss = () => {
    for (const c of [...cards]) c.close()
  }
  const transient = () => {
    for (const c of [...cards]) if (!c.persistent) c.close()
  }
  const button = (text: string, action: string, fn: () => void) => {
    const b = el(doc, 'button', { type: 'button', 'data-action': action }, text)
    b.addEventListener('pointerdown', (e) => e.preventDefault())
    b.addEventListener('click', (e) => {
      if (e.isTrusted) fn()
    })
    return b
  }
  const shell = (range?: Range): Bubble => {
    const restoreFocus = doc.activeElement instanceof HTMLElement ? doc.activeElement : null
    const host = el(doc, 'div', { 'data-poe2-guide-owned': '', 'data-poe2-selection': '' })
    const anchor = range?.commonAncestorContainer
    const ancestor = anchor?.nodeType === 1 ? (anchor as Element) : anchor?.parentElement
    let dark = win.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
    for (let p: Element | null = ancestor ?? doc.body; p; p = p.parentElement) {
      const rgb = win
        .getComputedStyle(p)
        .backgroundColor.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/)
      if (rgb && (rgb[4] === undefined || Number(rgb[4]) > 0.8)) {
        dark = Number(rgb[1]) * 0.2126 + Number(rgb[2]) * 0.7152 + Number(rgb[3]) * 0.0722 < 125
        break
      }
    }
    if (dark) host.setAttribute('data-dark', '')
    const shadow = host.attachShadow({ mode: 'open' })
    const panel = el(doc, 'section', { class: 'panel', 'aria-label': '选中文字翻译' })
    const notice = el(doc, 'p', { class: 'meta', role: 'status', hidden: true })
    shadow.append(el(doc, 'style', {}, STYLE + TERM_STYLE), panel)
    doc.documentElement.append(host)
    const rect = range?.getBoundingClientRect()
    let moved = false
    let positioned = false
    let expanded = false
    let validityTimer: ReturnType<typeof setInterval> | undefined
    const card: Bubble = {
      host,
      panel,
      ...(range ? { range } : {}),
      get persistent() {
        return moved || this.pinned || this.busy
      },
      busy: false,
      pinned: false,
      entry: false,
      cleanup() {},
      notify(message, tone) {
        if (tone) notice.dataset.tone = tone
        else delete notice.dataset.tone
        notice.textContent = message
        notice.hidden = false
        card.position()
      },
      clearNotice() {
        delete notice.dataset.tone
        notice.textContent = ''
        notice.hidden = true
      },
      position() {
        const width = Math.min(win.innerWidth, doc.documentElement.clientWidth || win.innerWidth)
        host.style.maxWidth = `${bubbleWidth(width)}px`
        panel.style.maxWidth = `${bubbleWidth(width)}px`
        const anchor = range?.getBoundingClientRect()
        const size = host.getBoundingClientRect()
        const below = (rect?.bottom ?? 12) + 8
        const wasExpanded = expanded
        expanded = panel.classList.contains('expanded')
        let x = positioned
          ? parseFloat(host.style.left)
          : (rect?.left ?? win.innerWidth - size.width - 20)
        let y = positioned
          ? parseFloat(host.style.top)
          : below + size.height > win.innerHeight
            ? (rect?.top ?? below) - size.height - 8
            : below
        // 首次展开为译文留足空间；之后原文/详情只在面板内生长，标题位置保持。
        if (expanded && !wasExpanded && !moved) y = Math.min(y, win.innerHeight - 300)
        y = Math.max(12, Math.min(y, win.innerHeight - (expanded ? 180 : 72)))
        if (card.entry && !moved) {
          const point = entryPosition(
            { x, y },
            size,
            { width, height: win.innerHeight },
            [...cards]
              .filter((other) => other !== card)
              .map((other) => other.host.getBoundingClientRect()),
          )
          x = point.x
          y = point.y
        }
        // 折行或缩放会移动选区，重新测量后优先放在下方，其次上方。
        let available = win.innerHeight - y - 12
        if (anchor && expanded && !moved) {
          const down = win.innerHeight - anchor.bottom - 20
          const up = anchor.top - 20
          if (down >= Math.min(300, Math.max(180, size.height)) || down >= up) {
            y = Math.max(12, Math.min(anchor.bottom + 8, win.innerHeight - 132))
            available = win.innerHeight - y - 12
          } else {
            available = Math.min(win.innerHeight - 24, Math.max(120, up))
            y = Math.max(
              12,
              Math.min(anchor.top - 8, win.innerHeight - 12) -
                Math.min(available, panel.scrollHeight + 2),
            )
          }
        }
        if (expanded && !moved && cards.size > 1) {
          const blocked = [...cards]
            .filter((other) => other !== card && other.pinned)
            .map((other) => other.host.getBoundingClientRect())
          if (blocked.length) {
            const point = entryPosition({ x, y }, size, { width, height: win.innerHeight }, blocked)
            x = point.x
            y = point.y
            available = win.innerHeight - y - 12
          }
        }
        host.style.left = `${Math.max(12, Math.min(x, width - size.width - 12))}px`
        host.style.top = `${y}px`
        panel.style.maxHeight = `${Math.max(60, available)}px`
        positioned = true
      },
      close() {
        if (!cards.delete(card)) return
        clearInterval(validityTimer)
        card.cleanup()
        if (doc.activeElement === host && restoreFocus?.isConnected)
          restoreFocus.focus({ preventScroll: true })
        host.remove()
        if (active === card) active = [...cards].at(-1)
      },
    }
    if (range) {
      const quote = range.toString(),
        href = win.location.href
      validityTimer = setInterval(() => {
        if (
          !range.startContainer.isConnected ||
          !range.endContainer.isConnected ||
          range.toString() !== quote ||
          win.location.href !== href
        )
          card.close()
      }, 400)
    }
    const move = (x: number, y: number) => {
      moved = true
      card.temporary = false
      host.style.left = `${x}px`
      host.style.top = `${y}px`
      card.position()
    }
    if (range) {
      const handle = el(
        doc,
        'button',
        {
          type: 'button',
          'data-action': 'move',
          title: '拖动或按方向键移动',
          'aria-label': '移动译文，使用拖动或方向键',
        },
        icon(doc, 'move'),
        el(doc, 'span', { class: 'caption' }, '选中文本'),
      )
      let drag: { id: number; x: number; y: number; left: number; top: number } | undefined
      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return
        e.preventDefault()
        handle.focus({ preventScroll: true })
        drag = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          left: parseFloat(host.style.left),
          top: parseFloat(host.style.top),
        }
        handle.setPointerCapture?.(e.pointerId)
      })
      handle.addEventListener('pointermove', (e) => {
        if (drag?.id === e.pointerId)
          move(drag.left + e.clientX - drag.x, drag.top + e.clientY - drag.y)
      })
      handle.addEventListener('pointerup', (e) => {
        if (drag?.id === e.pointerId) {
          drag = undefined
          handle.releasePointerCapture?.(e.pointerId)
        }
      })
      handle.addEventListener('lostpointercapture', () => {
        drag = undefined
      })
      handle.addEventListener('keydown', (e) => {
        const direction: Record<string, [number, number]> = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        }
        const d = direction[e.key]
        if (!d) return
        e.preventDefault()
        e.stopPropagation()
        const step = e.shiftKey ? 32 : 12
        move(parseFloat(host.style.left) + d[0] * step, parseFloat(host.style.top) + d[1] * step)
      })
      const pin = button('置顶', 'pin', () => {
        card.pinned = !card.pinned
        card.temporary = false
        pin.setAttribute('aria-pressed', String(card.pinned))
        labelIcon(pin, card.pinned ? 'unpin' : 'pin', card.pinned ? '取消置顶' : '置顶译文')
        host.toggleAttribute('data-pinned', card.pinned)
        raise(card)
      })
      labelIcon(pin, 'pin', '置顶译文')
      pin.setAttribute('aria-pressed', 'false')
      pin.title = '固定在当前网页内的其他译文气泡上方'
      const close = button('关闭', 'close', card.close)
      labelIcon(close, 'close', '关闭译文')
      panel.append(el(doc, 'div', { class: 'bubble-head' }, handle, pin, close))
    }
    panel.append(notice)
    cards.add(card)
    raise(card)
    host.addEventListener('pointerdown', () => raise(card), true)
    host.addEventListener('focusin', () => raise(card))
    return card
  }

  const show = (range: Range, block: GuideBlock) => {
    const english = (globalThis as { __guideEnglish?: (r: Range) => string }).__guideEnglish?.(
      range,
    )
    const existing = english || options.translated?.(range)
    const quote = range.toString(),
      href = win.location.href
    const card = shell(range)
    card.entry = true
    card.panel.classList.add('entry')
    raise(card)
    const { host, panel, position } = card
    let abort: AbortController | null = null
    let copySeq = 0
    const valid = () =>
      range.startContainer.isConnected &&
      range.endContainer.isConnected &&
      range.toString() === quote &&
      win.location.href === href
    const live = () => cards.has(card)
    card.cleanup = () => {
      copySeq++
      win.clearTimeout(delay)
      abort?.abort()
    }
    const status = el(doc, 'p', { class: 'meta', role: 'status', hidden: true })
    const output = el(doc, 'p', { class: 'output', hidden: true })
    const source = el(
      doc,
      'details',
      { hidden: true },
      disclosure(doc, '原文段落'),
      el(doc, 'p', { class: 'source' }, block.text),
    )
    const issues = el(doc, 'p', { class: 'meta', hidden: true })
    let explain = false
    const copyText = () => {
      const seq = ++copySeq
      const text = output.textContent ?? ''
      const what = english || explain ? '英文' : '译文'
      labelIcon(copy, 'copy', `复制${what}`)
      card.clearNotice()
      void Promise.resolve()
        .then(() => win.navigator.clipboard.writeText(text))
        .then(
          () => {
            if (live() && seq === copySeq && !copy.hidden) {
              labelIcon(copy, 'check', `已复制${what}`)
              card.notify(`已复制${what}。`, 'ok')
            }
          },
          () => {
            if (live() && seq === copySeq && !copy.hidden) {
              labelIcon(copy, 'copy', `复制${what}`)
              card.notify(`复制失败，请选中${what}手动复制。`, 'error')
            }
          },
        )
    }
    const copy = button('复制译文', 'copy', copyText)
    labelIcon(copy, 'copy', '复制译文')
    copy.hidden = true

    const cancel = button('取消', 'cancel', () => {
      if (!abort) {
        prompt(false)
        status.hidden = true
        start.textContent = explain ? 'AI 解释' : '翻译选文'
        position()
        return
      }
      abort.abort()
      win.clearTimeout(delay)
      abort = null
      card.busy = false
      start.disabled = false
      start.textContent = explain ? '重试解释' : '重试翻译'
      cancel.hidden = true
      status.hidden = true
      panel.style.visibility = ''
      if (doc.activeElement === host) start.focus({ preventScroll: true })
      position()
      if (refreshPending) card.refresh?.()
    })
    cancel.hidden = true
    const remember = el(doc, 'input', { type: 'checkbox' })
    const consentRow = el(
      doc,
      'label',
      { class: 'consent', hidden: true },
      remember,
      '以后手动划词时不再询问',
    )
    let delay = 0,
      setup = false,
      receiver = '',
      target: string | undefined,
      refreshPending = false,
      offered = false
    const caption = panel.querySelector<HTMLElement>('.caption')!
    const selected = el(doc, 'p', { class: 'selected', hidden: true }, block.text)
    function prompt(on: boolean) {
      consentRow.hidden = !on
      panel.classList.toggle('confirm', on)
      cancel.hidden = !on
      if (on) {
        status.textContent =
          '向 ' +
          receiver +
          ' 发送所选' +
          (explain ? '名称' : '文字') +
          '，共 ' +
          block.text.length +
          ' 字符，可能产生费用。'
        status.hidden = false
        start.textContent = explain ? '确认解释' : '确认翻译'
      } else remember.checked = false
    }
    const display = (text: string, short: boolean, original: string) => {
      panel.classList.add('expanded')
      output.hidden = copy.hidden = false
      caption.textContent = short ? block.text : english ? '原文段落' : '选中文本'
      selected.hidden = short || !!english
      if (short) compact(text)
      if (original && original !== text && original.trim() !== block.text.trim() && short) {
        source.querySelector('.source')!.textContent = original
        source.hidden = false
      }
      start.hidden = true
      labelIcon(copy, 'copy', english ? '复制英文' : '复制译文')
      position()
    }
    // 只查询已打开的待处理卡，不触发翻译或解释。
    card.refresh = () => {
      if (!live()) return
      refreshPending = !!abort
      if (!offered || abort) return
      target = undefined
      setup = offered = false
      prompt(false)
      run(true)
    }
    const run = (auto = false) => {
      if (!valid()) {
        card.close()
        return
      }
      const current = captureSelection(doc, win.location, range)
      if (!current || JSON.stringify(current) !== JSON.stringify(block)) {
        card.close()
        return
      }
      if (setup) {
        void chrome.runtime
          .sendMessage({ type: 'quick-settings' })
          .then((response) => {
            if (!(response as { ok?: boolean } | undefined)?.ok) throw Error()
          })
          .catch(() => card.notify('无法打开设置，请从扩展图标重试。', 'error'))
        return
      }
      const initial = card.entry
      card.entry = false
      panel.classList.remove('entry')
      panel.classList.add('expanded')
      card.clearNotice()
      raise(card)
      if (existing) {
        output.textContent = existing
        const paragraph = options.paragraph?.(range) ?? ''
        display(
          existing,
          !!english && !/[.!?]$/.test(existing.trim()) && existing.length <= 72,
          paragraph,
        )
        return
      }
      if (offered && preferences && !consent && consentRow.hidden) {
        prompt(true)
        position()
        return
      }
      const localOnly = auto || (!!preferences && !offered)
      const rememberChoice = !localOnly && !consentRow.hidden && remember.checked
      prompt(false)
      const action = localOnly ? 'lookup' : explain ? 'explain' : 'translate'
      const request = new AbortController()
      abort = request
      card.busy = true
      copySeq++
      start.removeAttribute('aria-label')
      start.removeAttribute('title')
      start.hidden = false
      start.disabled = true
      start.textContent = localOnly ? '查询中…' : explain ? '解释中…' : '翻译中…'
      status.hidden = issues.hidden = true
      selected.hidden = explain
      if (localOnly && initial) panel.style.visibility = 'hidden'
      delay = win.setTimeout(() => {
        if (!live() || abort !== request) return
        panel.style.visibility = ''
        cancel.hidden = false
        position()
      }, 300)
      if (options.gameName?.(range)) current.entities = [[0, current.text.length]]
      let proceed = false
      void (
        target && !localOnly
          ? translate(current, request.signal, action, target, rememberChoice)
          : translate(current, request.signal, action)
      )
        .then((result) => {
          if (!live() || request.signal.aborted) return
          if (!valid()) {
            card.close()
            return
          }
          if ((result.ok && result.explainable) || (!result.ok && result.needsAction)) {
            receiver = result.receiver || '当前服务'
            target = result.target
            setup = !!result.setup
            offered = true
            if (result.ok) explain = !!result.explainable
            caption.textContent = explain ? '词典未收录' : '选中文本'
            selected.hidden = explain
            output.hidden = copy.hidden = !explain
            if (explain) {
              output.textContent = block.text.trim()
              labelIcon(copy, 'copy', '复制英文')
            }
            start.textContent = setup ? '设置翻译服务' : explain ? 'AI 解释' : '翻译选文'
            // 从浮标或快捷键主动翻译句子。纯本地模式、未收录专名和配置返回都等下一次点击。
            if (!localOnly && !result.ok) {
              if (!setup) prompt(true)
              else {
                status.textContent = result.message
                status.hidden = false
              }
            } else if (!auto && !setup && !explain && localOnly) {
              if (consent) proceed = true
              else prompt(true)
            }
            return
          }
          if (!result.ok) {
            status.hidden = false
            status.textContent = result.message
            start.textContent = explain ? '重试解释' : '重试翻译'
            return
          }
          offered = false
          if (result.origin === 'explanation') {
            status.textContent = result.text
            status.hidden = false
            start.hidden = true
            return
          }
          output.replaceChildren(translatedText(doc, result.text, result.terms))
          const container =
            range.startContainer.nodeType === 1
              ? (range.startContainer as Element)
              : range.startContainer.parentElement
          const paragraph = container?.closest('p,li,blockquote')?.textContent?.trim() ?? ''
          display(
            result.text,
            result.origin === 'dictionary' && result.text.length <= 72 && block.text.length <= 72,
            options.paragraph?.(range) || paragraph || block.text,
          )
          status.textContent = result.message ?? ''
          status.hidden = !result.message
          issues.textContent = result.issues.length
            ? '有 ' + result.issues.length + ' 处待核对。'
            : ''
          issues.hidden = !result.issues.length
        })
        .catch(() => {
          if (!live() || request.signal.aborted) return
          status.hidden = false
          status.textContent = explain ? '解释中断。' : '翻译中断。'
          start.textContent = explain ? '重试解释' : '重试翻译'
        })
        .finally(() => {
          if (!live() || abort !== request) return
          win.clearTimeout(delay)
          panel.style.visibility = ''
          abort = null
          card.busy = false
          start.disabled = false
          if (doc.activeElement === host && host.shadowRoot?.activeElement === cancel)
            (start.hidden ? copy : start).focus({ preventScroll: true })
          if (consentRow.hidden) cancel.hidden = true
          position()
          if (refreshPending) card.refresh?.()
          else if (proceed) run()
        })
    }
    const start = button('', 'translate', () => run())
    const compact = (value: string) => {
      if (value.length > 36 || value.includes('\n') || /[。！？.!?]$/.test(value.trim())) return
      panel.classList.add('short')
      output.tabIndex = 0
      output.setAttribute('role', 'button')
      output.title = '点击复制'
      output.onclick = (e) => {
        if (e.isTrusted) copyText()
      }
      output.onkeydown = (e) => {
        if (e.isTrusted && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          copyText()
        }
      }
    }
    start.setAttribute('aria-label', '翻译选中文字')
    start.title = english ? '查看英文原文' : '翻译选中文字'
    start.setAttribute('aria-label', start.title)
    start.append(brandMark(doc, 26))
    source.ontoggle = () => {
      if (live()) position()
    }
    panel.append(
      selected,
      el(doc, 'div', { class: 'result' }, output, copy),
      source,
      status,
      issues,
      consentRow,
      el(doc, 'div', { class: 'actions' }, cancel, start),
    )
    position()
    return { card, run }
  }
  const sameRange = (range: Range) =>
    [...cards].find(
      (c) =>
        c.range?.startContainer === range.startContainer &&
        c.range.startOffset === range.startOffset &&
        c.range.endContainer === range.endContainer &&
        c.range.endOffset === range.endOffset,
    )
  const select = (event: Event) => {
    if (event instanceof KeyboardEvent && event.key === 'Alt') releaseAlt()
    if (options.guide && (page.__poe2Selection || paused)) return
    const hot = event instanceof KeyboardEvent && event.altKey && event.code === 'KeyT'
    if (mode === 'key' && !hot) return
    if (!event.isTrusted || [...cards].some((c) => event.composedPath().includes(c.host))) return
    if (event instanceof KeyboardEvent && !hot && !(event.shiftKey || event.key === 'Shift')) return
    const selection = win.getSelection()
    if (!selection?.rangeCount || selection.isCollapsed) {
      transient()
      return
    }
    const range = selection.getRangeAt(0).cloneRange()
    const same = sameRange(range)
    if (same) {
      raise(same)
      return
    }
    transient()
    if (cards.size >= MAX_BUBBLES) {
      active?.notify(`已打开 ${MAX_BUBBLES} 个气泡，请先关闭一个再翻译新选区。`)
      return
    }
    if (range.toString().length > MAX_SELECTION_CHARS) {
      const card = shell(range)
      card.notify(`选区超过 ${MAX_SELECTION_CHARS} 字符，请缩小后再试。`)
      return
    }
    const block = captureSelection(doc, win.location, range)
    if (block) {
      const { card, run } = show(range, block)
      if (hot || mode === 'auto') run(!hot)
      if (event instanceof KeyboardEvent && event.key === 'Shift')
        card.host.shadowRoot
          ?.querySelector<HTMLButtonElement>('[data-action=translate]')
          ?.focus({ preventScroll: true })
    }
  }
  const releaseAlt = () => {
    for (const card of cards) if (card.temporary && !card.pinned) card.close()
  }
  const pointer = (e: PointerEvent) => {
    if (
      !alt ||
      !e.isTrusted ||
      !e.altKey ||
      !options.hover ||
      paused ||
      page.__poe2Selection ||
      !(e.target instanceof Element) ||
      e.target.closest('[data-poe2-guide-owned],input,textarea,[contenteditable]')
    )
      return
    const range = options.hover(e.target)
    if (
      !range ||
      (globalThis as { __guideEnglish?: (r: Range) => string }).__guideEnglish?.(range) === ''
    )
      return
    const block = captureSelection(doc, win.location, range)
    if (!block || sameRange(range)) return
    releaseAlt()
    if (cards.size >= MAX_BUBBLES) return
    const { card, run } = show(range, block)
    card.temporary = true
    run(true)
  }
  const key = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && active) {
      event.preventDefault()
      active.close()
    }
  }
  const resize = () => {
    for (const c of cards) c.position()
  }
  if (options.hover) {
    doc.addEventListener('pointerover', pointer)
    win.addEventListener('blur', releaseAlt)
  }
  doc.addEventListener('pointerup', select)
  doc.addEventListener('keyup', select)
  doc.addEventListener('keydown', key, true)
  const onPageHide = () => destroy()
  win.addEventListener('pagehide', onPageHide)
  win.addEventListener('popstate', dismiss)
  win.addEventListener('hashchange', dismiss)
  win.addEventListener('resize', resize)
  function destroy() {
    if (preferences) chrome.storage.onChanged.removeListener(refresh)
    if (options.guide) delete page.__readerPause
    dismiss()
    doc.removeEventListener('pointerover', pointer)
    win.removeEventListener('blur', releaseAlt)
    doc.removeEventListener('pointerup', select)
    doc.removeEventListener('keyup', select)
    doc.removeEventListener('keydown', key, true)
    win.removeEventListener('pagehide', onPageHide)
    win.removeEventListener('popstate', dismiss)
    win.removeEventListener('hashchange', dismiss)
    win.removeEventListener('resize', resize)
  }
  return { destroy }
}
