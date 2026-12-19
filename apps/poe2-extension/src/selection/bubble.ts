import type { GuideBlock } from '@poe2-tools/guide-core'
import { ORB_1A_FACETS, SYMBOLS } from '@poe2-tools/ui-theme/motif'
import { el } from '../guide/dom'
import { TERM_STYLE, translatedText } from '../guide/translated-text'
import { disclosure, icon, labelIcon } from '../ui/icons'
import { captureSelection } from './capture'
import { bubbleWidth, entryPosition } from './entry-position'
import { MAX_SELECTION_CHARS, type SelectionAction, type SelectionResult } from './protocol'

const SVG_NS = 'http://www.w3.org/2000/svg'

/** 1A · 悬星白金芯迷你矢量徽标（纯内联 SVG，零位图，装饰不读屏） */
function brandMark(doc: Document, size: number): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', SYMBOLS.gem.viewBox)
  svg.setAttribute('width', String(size))
  svg.setAttribute('height', String(size))
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  svg.setAttribute('class', 'brand-mark')
  for (const [fill, d] of ORB_1A_FACETS) {
    const path = doc.createElementNS(SVG_NS, 'path')
    path.setAttribute('fill', fill)
    path.setAttribute('d', d)
    svg.append(path)
  }
  return svg
}

export type SelectionTranslator = (
  block: GuideBlock,
  signal: AbortSignal,
  action: SelectionAction,
) => Promise<SelectionResult>
declare const chrome: {
  storage: {
    local: { get(k: string[]): Promise<Record<string, unknown>>; set(v: object): Promise<void> }
    onChanged: { addListener(f: () => void): void; removeListener(f: () => void): void }
  }
  runtime: { sendMessage(v: object): Promise<unknown> }
}
// 划词气泡浮于第三方网页之上：采用轻盈现代浮窗与 32px 迷你触发浮标，自然融入浅/深宿主页，仅保留克制的 1A 星标点缀；零位图、零外链，触屏自动放宽至 44px。
const STYLE = `
:host { all: initial; position: fixed; z-index: 2147483647; display: block; max-width: calc(100vw - 24px); color-scheme: light; --surface: #ffffff; --surface-bot: #faf8f3; --border: rgba(74, 58, 34, 0.22); --border-strong: #8a6a34; --divider: rgba(74, 58, 34, 0.12); --ink: #1b1917; --muted: #655f56; --accent: #8a6424; --accent-ink: #ffffff; --accent-btn-top: #9a2b22; --accent-btn-bot: #761c16; --accent-btn-edge: #6f1a14; --hover: rgba(74, 58, 34, 0.08); --pressed-ink: #7d1c16; --pressed-bg: rgba(138, 100, 36, 0.14); --pressed-border: #8a6424; --focus: #8a6424; --shadow: 0 8px 28px rgba(15, 12, 8, 0.16), 0 2px 6px rgba(15, 12, 8, 0.08); --trigger-bg: linear-gradient(180deg, #ffffff 0%, #f4efe3 100%); --trigger-shadow: 0 3px 12px rgba(15, 12, 8, 0.18), 0 1px 2px rgba(15, 12, 8, 0.1); --ok-ink: #14532d; --ok-bg: #e6f5ec; --err-ink: #991b1b; --err-bg: #fef2f2; }
:host([data-dark]) { color-scheme: dark; --surface: #1d1c1b; --surface-bot: #171615; --border: rgba(218, 198, 162, 0.2); --border-strong: #9e7738; --divider: rgba(218, 198, 162, 0.12); --ink: #ebe5d8; --muted: #a59e92; --accent: #efd085; --accent-ink: #141210; --accent-btn-top: #9e2d24; --accent-btn-bot: #6d1812; --accent-btn-edge: #c99d4e; --hover: rgba(255, 248, 232, 0.09); --pressed-ink: #efd085; --pressed-bg: rgba(204, 158, 79, 0.16); --pressed-border: #cc9e4f; --focus: #efd085; --shadow: 0 12px 34px rgba(0, 0, 0, 0.56), 0 2px 8px rgba(0, 0, 0, 0.32); --trigger-bg: linear-gradient(180deg, #2a2825 0%, #1b1a18 100%); --trigger-shadow: 0 4px 14px rgba(0, 0, 0, 0.54), inset 0 1px 0 rgba(251, 227, 162, 0.14); --ok-ink: #7cd48e; --ok-bg: rgba(124, 212, 142, 0.13); --err-ink: #f47e6e; --err-bg: rgba(244, 126, 110, 0.14); }
* { box-sizing: border-box; }
.panel { width: max-content; max-width: min(380px, calc(100vw - 24px)); max-height: calc(100vh - 24px); overflow: auto; overflow-anchor: none; background-color: var(--surface); background-image: linear-gradient(180deg, var(--surface), var(--surface-bot)); color: var(--ink); border: 1px solid var(--border); border-radius: 8px; box-shadow: var(--shadow); padding: 8px 12px; font: 14px/1.6 system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; overflow-wrap: anywhere; scrollbar-color: var(--muted) transparent; scrollbar-width: thin; }
.panel.expanded { min-width: min(160px, 100%); max-width: min(380px, calc(100vw - 24px)); padding: 8px 14px 10px; }
.panel.entry { padding: 0; border: 0; border-radius: 8px; background: transparent; box-shadow: none; overflow: visible; }
.panel.entry .bubble-head { display: none; }
.panel.entry .actions { margin: 0; }
.panel.entry .meta:not([hidden]) { margin-top: 6px; padding: 6px 10px; border-radius: 6px; background: var(--surface); border: 1px solid var(--border); box-shadow: var(--shadow); }
.bubble-head { display: flex; gap: 2px; align-items: center; position: sticky; top: -8px; margin: 0 -6px 6px; padding: 2px 0 6px; background: var(--surface); border-bottom: 1px solid var(--divider); z-index: 1; }
button[data-action=move] { flex: 1; display: flex; align-items: center; justify-content: flex-start; gap: 6px; min-width: 0; height: 28px; min-height: 28px; padding: 0 6px; color: var(--muted); font-size: 12px; font-weight: 500; cursor: grab; touch-action: none; border-radius: 6px; }
button[data-action=move]:active { cursor: grabbing; }
.brand-mark { display: block; flex-shrink: 0; }
button { appearance: none; display: inline-flex; align-items: center; justify-content: center; border: 1px solid transparent; border-radius: 6px; color: var(--ink); background: transparent; padding: 5px 10px; font: 500 13px/1.35 system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; cursor: pointer; min-height: 30px; transition: background-color 120ms ease, border-color 120ms ease, transform 120ms ease; }
button.icon-button { width: 28px; height: 28px; min-height: 28px; flex: 0 0 28px; padding: 0; color: var(--muted); border-radius: 6px; }
.ui-icon { flex-shrink: 0; }
button:hover { background: var(--hover); color: var(--ink); }
button[aria-pressed=true] { color: var(--pressed-ink); background: var(--pressed-bg); border-color: var(--pressed-border); }
.panel.entry button[data-action=translate] { width: 32px; height: 32px; min-height: 32px; padding: 0; border-radius: 8px; background-image: var(--trigger-bg); border: 1px solid var(--border-strong); box-shadow: var(--trigger-shadow); }
.panel.entry button[data-action=translate]:hover { border-color: var(--accent); transform: translateY(-1px); }
.panel.expanded button[data-action=translate] { background-image: linear-gradient(180deg, var(--accent-btn-top), var(--accent-btn-bot)); border-color: var(--accent-btn-edge); color: #fff6e0; font-weight: 600; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22); }
.panel.expanded button[data-action=translate]:hover { filter: brightness(1.08); }
button:disabled { opacity: .6; cursor: default; transform: none; }
button:focus-visible, summary:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.actions { display: flex; gap: 8px; align-items: center; }
.actions:has(button:not([hidden])) { margin-block: 6px; }
p { margin: 0; white-space: pre-wrap; }
.output { margin: 4px 0 8px; font-size: 15px; line-height: 1.72; color: var(--ink); user-select: text; }
.source, .meta { color: var(--muted); font-size: 12px; line-height: 1.6; }
.source { padding: 4px 0 8px; }
.meta { margin-block: 4px; }
.meta[data-tone=ok] { color: var(--ok-ink); background: var(--ok-bg); border-radius: 4px; padding: 4px 8px; font-weight: 500; }
.meta[data-tone=error] { color: var(--err-ink); background: var(--err-bg); border-radius: 4px; padding: 4px 8px; }
.panel.expanded.short { min-width:0;padding:4px 6px;display:flex;align-items:center;gap:2px;flex-wrap:wrap }
.short .bubble-head {order:2;position:static;margin:0;padding:0;border:none;background:transparent}
.short .output{margin:0;padding:3px 6px;cursor:pointer;font-size:15px;line-height:1.4}
.short .meta{order:3}
.short button[data-action=move],.short details{display:none}
@media(hover:hover){.short:not(:hover,:focus-within) button:is([data-action=pin],[data-action=close]){display:none}}
.short .output:focus-visible{outline:2px solid var(--focus)}
.panel.expanded details { border-top: 1px solid var(--divider); }
summary { min-height: 28px; padding: 4px 2px; display: flex; justify-content: space-between; align-items: center; gap: 8px; cursor: pointer; list-style: none; color: var(--muted); font-size: 12px; border-radius: 4px; }
summary:hover { color: var(--ink); }
summary::-webkit-details-marker { display: none; }
details[open] > summary .ui-icon { transform: rotate(180deg); }
::selection { background: rgba(204, 158, 79, 0.34); }
[hidden] { display: none !important; }
@media (pointer: coarse) {
  .panel.entry button[data-action=translate] { width: 44px; height: 44px; min-height: 44px; }
  button, button.icon-button, button[data-action=move], summary { min-height: 44px; }
  button.icon-button { width: 44px; height: 44px; flex: 0 0 44px; }
}
@media (prefers-reduced-motion: reduce) { button, details[open] > summary .ui-icon { transition: none; transform: none; } }
@media (forced-colors: active) { .panel, .panel.entry button[data-action=translate] { border: 1px solid CanvasText; background-image: none; box-shadow: none; } .panel.expanded button[data-action=translate] { border-color: ButtonText; background-image: none; } button[aria-pressed=true] { outline: 2px solid Highlight; } }
`

export const MAX_BUBBLES = 6
interface Bubble {
  host: HTMLElement
  panel: HTMLElement
  range?: Range
  persistent: boolean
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
    translated?: (range: Range) => string
    gameName?: (range: Range) => boolean
    guide?: boolean
    preferences?: boolean
  } = {},
) {
  let mode = 'flag',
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
          'readerConsent' in changes ||
          'readerSelectionConsent' in changes
        ))
    )
      return
    if (preferences)
      void preferences
        .get(['readerSelection', 'readerConsent', 'readerSelectionConsent'])
        .then((v) => {
          mode = String(v.readerSelection ?? 'flag')
          consent = (v.readerSelectionConsent ?? v.readerConsent) === true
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
      persistent: false,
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
      card.persistent = true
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
          title: '拖动译文；聚焦后也可按方向键移动',
          'aria-label': '移动译文，使用拖动或方向键',
        },
        brandMark(doc, 14),
        icon(doc, 'move'),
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
        card.persistent = true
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
      disclosure(doc, `原文 · ${block.text.length} 字符`),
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
    panel.querySelector('[data-action=pin]')?.before(copy)
    const usage = el(doc, 'p', { class: 'meta' })
    const usageDetails = el(doc, 'details', { hidden: true }, disclosure(doc, '翻译详情'), usage)
    const cancel = button('取消', 'cancel', () => {
      abort?.abort()
      abort = null
      status.hidden = false
      status.textContent = explain ? '已取消解释。' : '已取消翻译。'
      start.disabled = false
      start.textContent = explain ? 'AI 解释' : '重新翻译'
      if (doc.activeElement === host) start.focus({ preventScroll: true })
      cancel.hidden = true
    })
    cancel.hidden = true
    const remember = el(doc, 'input', { type: 'checkbox' })
    const consentRow = el(doc, 'label', { class: 'meta', hidden: true }, remember, '以后不再询问')
    let setup = false,
      delay = 0
    const run = (auto = false) => {
      if (setup) {
        void chrome.runtime.sendMessage({ type: 'quick-settings' })
        return
      }
      const localOnly = auto || (!explain && !!preferences && !consent && !!consentRow.hidden)
      if (!localOnly && !consentRow.hidden && remember.checked && preferences) {
        consent = true
        void preferences.set({ readerSelectionConsent: true })
      }
      consentRow.hidden = true
      if (!valid()) {
        card.close()
        return
      }
      const current = captureSelection(doc, win.location, range)
      if (!current || JSON.stringify(current) !== JSON.stringify(block)) {
        card.close()
        return
      }
      if (existing) {
        card.persistent = true
        card.entry = false
        panel.classList.replace('entry', 'expanded')
        output.textContent = existing
        output.hidden = copy.hidden = false
        compact(existing)
        status.hidden = true
        if (
          english &&
          !panel.classList.contains('short') &&
          range.toString().trim() !== range.commonAncestorContainer.textContent?.trim()
        ) {
          status.textContent = '原文段落'
          status.hidden = false
        }
        start.hidden = true
        labelIcon(copy, 'copy', english ? '复制英文' : '复制译文')
        position()
        return
      }
      card.persistent = true
      card.entry = false
      card.clearNotice()
      copySeq++
      labelIcon(copy, 'copy', explain ? '复制英文' : '复制译文')
      raise(card)
      abort?.abort()
      const request = new AbortController()
      abort = request
      panel.classList.remove('entry')
      panel.classList.add('expanded')
      start.removeAttribute('aria-label')
      start.removeAttribute('title')
      source.hidden = true
      status.hidden = true
      output.hidden = !explain
      issues.hidden = true
      copy.hidden = !explain
      start.disabled = true
      start.textContent = explain ? '解释中…' : '翻译中…'
      panel.style.visibility = 'hidden'
      delay = win.setTimeout(() => {
        if (!live() || abort !== request) return
        panel.style.visibility = ''
        cancel.hidden = false
        position()
      }, 300)
      // 只传选区内的名称范围，不把用于辨认名称的邻文带入划词请求。
      if (options.gameName?.(range)) current.entities = [[0, current.text.length]]
      void translate(
        current,
        request.signal,
        localOnly ? 'lookup' : explain ? 'explain' : 'translate',
      )
        .then(
          (result) => {
            if (!live() || request.signal.aborted) return
            if (!valid()) {
              card.close()
              return
            }
            if (result.ok) {
              if (result.explainable || result.origin === 'explanation') {
                // 英文始终可复制，模型说明只放在当前气泡内。
                explain = true
                output.textContent = block.text.trim()
                output.hidden = copy.hidden = false
                labelIcon(copy, 'copy', '复制英文')
                start.hidden = result.origin === 'explanation'
                start.textContent = 'AI 解释'
                consentRow.hidden = start.hidden || consent || !preferences
                status.textContent = start.hidden
                  ? `AI 解释 · ${result.text}`
                  : consent
                    ? ''
                    : '发送选中名称可能产生费用。'
                status.hidden = !status.textContent
                return
              }
              output.replaceChildren(translatedText(doc, result.text, result.terms))
              output.hidden = false
              copy.hidden = false
              usage.textContent = result.usage
              usageDetails.hidden = true
              status.textContent = result.message ?? ''
              status.hidden = !result.message
              compact(result.text)
              issues.textContent = result.issues.length
                ? `有 ${result.issues.length} 条待核对提示，请结合原文确认专名和含义。`
                : ''
              issues.hidden = !result.issues.length
              start.hidden = true
            } else if (result.needsAction) {
              setup = !!result.setup
              start.textContent = setup ? '配置翻译服务' : auto ? '翻译' : '确认翻译'
              if (!auto && !setup) {
                consentRow.hidden = false
                status.hidden = false
                status.textContent = '发送选中文字可能产生费用。'
              }
            } else {
              status.hidden = false
              status.textContent = result.message
              start.textContent = explain ? '重试解释' : '重试翻译'
            }
          },
          () => {
            if (live() && !request.signal.aborted) {
              status.hidden = false
              status.textContent = explain ? '解释中断。' : '翻译中断，请手动重试。'
              start.textContent = explain ? '重试解释' : '重试翻译'
            }
          },
        )
        .finally(() => {
          if (!live() || abort !== request) return
          win.clearTimeout(delay)
          panel.style.visibility = ''
          abort = null
          start.disabled = false
          if (doc.activeElement === host && host.shadowRoot?.activeElement === cancel)
            (start.hidden ? copy : start).focus({ preventScroll: true })
          cancel.hidden = true
          position()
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
      panel.onpointerenter = panel.onpointerleave = () => position()
    }
    start.setAttribute('aria-label', '翻译选中文字')
    start.title = english ? '查看英文原文' : '翻译选中文字'
    start.setAttribute('aria-label', start.title)
    start.append(brandMark(doc, 18))
    panel.append(
      el(doc, 'div', { class: 'actions' }, start, cancel),
      output,
      status,
      issues,
      consentRow,
      source,
      usageDetails,
    )
    position()
    return { card, run }
  }
  const select = (event: Event) => {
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
    const same = [...cards].find(
      (c) =>
        c.range?.startContainer === range.startContainer &&
        c.range.startOffset === range.startOffset &&
        c.range.endContainer === range.endContainer &&
        c.range.endOffset === range.endOffset,
    )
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
  const key = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && active) {
      event.preventDefault()
      active.close()
    }
  }
  const resize = () => {
    for (const c of cards) c.position()
  }
  doc.addEventListener('pointerup', select)
  doc.addEventListener('keyup', select)
  doc.addEventListener('keydown', key, true)
  const onPageHide = () => destroy()
  win.addEventListener('pagehide', onPageHide)
  win.addEventListener('popstate', dismiss)
  win.addEventListener('hashchange', dismiss)
  win.addEventListener('resize', resize)
  if (!options.guide) {
    const toast = shell()
    toast.notify('本页划词已启用，选中文字即可翻译。')
    const toastTimer = setTimeout(toast.close, 4500)
    toast.cleanup = () => clearTimeout(toastTimer)
  }
  function destroy() {
    if (preferences) chrome.storage.onChanged.removeListener(refresh)
    if (options.guide) delete page.__readerPause
    dismiss()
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
