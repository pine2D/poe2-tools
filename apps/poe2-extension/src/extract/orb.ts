import { el } from '../guide/dom'
import { type IconName, icon } from '../ui/icons'
import { style } from './orb-style'
import type { ReaderView } from './reader-state'
export interface Position {
  right: boolean
  y: number
}
type Menu =
  | 'return'
  | 'more'
  | 'details'
  | 'issues'
  | 'review'
  | 'review-confirm'
  | 'limit'
  | 'settings'
  | 'confirm'
  | 'force'
  | 'hide'
  | 'error'
  | 'selection'
function star() {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', '21')
  svg.setAttribute('height', '21')
  const center = document.createElementNS(ns, 'path')
  center.setAttribute('fill', 'currentColor')
  center.setAttribute('d', 'M12 0 14.4 9.6 24 12 14.4 14.4 12 24 9.6 14.4 0 12 9.6 9.6Z')
  const rays = document.createElementNS(ns, 'path')
  rays.setAttribute('stroke', 'currentColor')
  rays.setAttribute('stroke-width', '1.25')
  rays.setAttribute('d', 'm5 5 2 2m10 10 2 2M5 19l2-2M17 7l2-2')
  svg.append(center, rays)
  return svg
}
export function orb(
  command: (name: string, ticket?: number) => void,
  save: (pos: Position) => void,
) {
  const host = el(document, 'div', { 'data-poe2-guide-owned': 'controls' })
  const shadow = host.attachShadow({ mode: 'closed' })
  const face = el(document, 'span', { class: 'face', 'aria-hidden': 'true' })
  const ball = el(
    document,
    'button',
    {
      type: 'button',
      class: 'ball',
      'aria-expanded': 'false',
      'aria-controls': 'bar',
      'aria-label': '翻译当前攻略',
    },
    el(document, 'span', { class: 'star', 'aria-hidden': 'true' }, star()),
    face,
  )
  const bar = el(document, 'div', { id: 'bar', class: 'bar', hidden: true })
  const panel = el(document, 'div', { class: 'panel', hidden: true })
  const wrap = el(document, 'div', { class: 'wrap' }, ball, bar, panel)
  shadow.append(el(document, 'style', {}, style), wrap)
  document.documentElement.append(host)
  let pos: Position = { right: true, y: 0.57 },
    menu: Menu | undefined,
    view: ReaderView | undefined
  let hover = 0,
    leave = 0,
    finish = 0,
    completed = false,
    moved = false
  let drag: PointerEvent | undefined
  const cancel = () => {
    clearTimeout(hover)
    clearTimeout(leave)
  }
  const place = (p: Position) => {
    pos = p
    wrap.classList.toggle('left', !p.right)
    const top = Math.max(
      46,
      Math.min(innerHeight - 88, Math.round(Math.max(0, innerHeight - 50) * p.y)),
    )
    host.style.cssText = `top:${top}px;${p.right ? 'right' : 'left'}:0`
    panel.classList.toggle('up', top > innerHeight / 2 - 20)
  }
  const open = (show: boolean) => {
    cancel()
    wrap.classList.toggle('open', show)
    bar.hidden = !show
    ball.setAttribute('aria-expanded', String(show))
    if (!show) {
      menu = undefined
      panel.hidden = true
    }
  }
  function button(k: string, label: string, sym?: IconName, text?: string) {
    const b = el(
      document,
      'button',
      { type: 'button', title: label, 'aria-label': label, 'data-act': k },
      sym ? icon(document, sym) : (text ?? label),
    )
    return b
  }
  const detail = el(document, 'p', {})
  function show(key: Menu, allowRetry = true) {
    if (!view) return
    host.hidden = false
    open(true)
    menu = key
    panel.hidden = false
    panel.replaceChildren()
    const row = (k: string, label: string, accent = false) => {
      const b = button(k, label)
      if (k === 'approve') b.dataset.ticket = String(view?.ticket)
      b.classList.toggle('accent', accent)
      panel.append(b)
    }
    const note = (s: string) => panel.append(el(document, 'p', { role: 'status' }, s))
    switch (key) {
      case 'return':
        note(view.status || '当前攻略')
        if (view.busy || view.paused || view.ticket !== undefined)
          row('stop-return', '停止并返回设置', true)
        row('return-settings', '返回设置')
        row('dismiss', '留在攻略')
        break
      case 'more':
        if (!view.original && view.review) row('review-locate', `${view.review} 段待核对`)
        if (view.canRetranslate) row('force', '重新翻译')
        if (view.following && !view.busy) row('stop', '停止跟随')
        row('details', '翻译详情')
        row('selection', '划词方式')
        if (view.consent) row('forget', '恢复每次询问')
        row('mode', wrap.classList.contains('full') ? '自动贴边' : '完整常驻')
        row('hide', '隐藏悬浮球')
        row('settings-page', '翻译设置')
        break
      case 'selection':
        row('mode-flag', '点击浮标')
        row('mode-auto', '选中即查本地')
        row('mode-key', '快捷键 Alt + T')
        break
      case 'details':
        panel.append(detail)
        row('dismiss', '关闭')
        break
      case 'hide':
        row('hide-once', '暂时隐藏')
        row('hide-site', '本站隐藏')
        row('hide-all', '全局隐藏')
        break
      case 'limit':
        note(view.status)
        row('approve', '仅发送这批', true)
        row('stop', '停止')
        break
      case 'issues':
        note(`${view.failed} 处未翻译`)
        if (view.remaining) row('remaining', '翻译剩余段落')
        row('locate', view.located ? '下一处' : '逐段定位')
        if (view.located) row('one', '重试此处')
        row('retry', '全部重试', true)
        break
      case 'review':
        note(view.reviewDetail)
        if (view.review > 1) row('review-locate', '下一处')
        if (view.canRetranslate) row('review-one', '重译此段', true)
        row('dismiss', '关闭')
        break
      case 'review-confirm':
        note('将此段重新发送至所选服务，可能产生费用。')
        row('review-send', '确认重译', true)
        row('dismiss', '取消')
        break
      case 'settings':
        if (view.status) note(view.status)
        row('settings-page', '配置翻译服务', true)
        if (allowRetry && !view.missingService && view.failed) row('retry', '重试未翻译内容')
        row('dismiss', '稍后')
        break
      case 'error':
        note(view.status)
        if (view.remaining && !view.original) row('remaining', '翻译剩余段落')
        if (allowRetry && view.failed) row('retry', '重试', true)
        row('dismiss', '关闭')
        break
      case 'confirm':
        note('将本篇已展开的攻略正文发送至所选服务，可能产生费用。')
        panel.append(
          el(document, 'label', {}, el(document, 'input', { type: 'checkbox' }), '以后不再询问'),
        )
        row('confirm-start', '开始翻译', true)
        row('dismiss', '取消')
        break
      case 'force':
        note('重新发送本篇正文会产生新的 API 费用。')
        row('force-start', '重新翻译', true)
        row('dismiss', '取消')
    }
  }
  function dispatch(k: string, ticket?: number) {
    if (!view) return
    if (
      k === 'more' ||
      k === 'limit' ||
      k === 'issues' ||
      k === 'settings' ||
      k === 'hide' ||
      k === 'details' ||
      k === 'selection'
    ) {
      show(k)
      return
    }
    if (k === 'confirm-start' && panel.querySelector('input')?.checked) k = 'remember-start'
    open(false)
    if (k === 'dismiss') return
    if (k === 'mode') wrap.classList.toggle('full')
    command(k, ticket)
    if (k === 'locate') show('issues')
    if (k === 'review-locate' && view.reviewDetail) show('review')
  }
  const update = (v: ReaderView) => {
    const before = view
    view = v
    const toggle = v.original ? '恢复中文' : '查看原文'
    const act = v.action
    const labels = {
      toggle,
      start: v.cached ? '补译新增内容' : '翻译当前攻略',
      resume: '继续翻译',
      pause: '暂停翻译',
      settings: '配置翻译服务',
      issues: '查看未翻译内容',
      limit: '确认追加用量',
    }
    ball.title = labels[act]
    ball.setAttribute('aria-label', ball.title)
    const completedNow = v.complete && before?.busy
    if (completedNow) {
      completed = true
      clearTimeout(finish)
      finish = window.setTimeout(() => {
        completed = false
        if (view) update(view)
      }, 1450)
    }
    if (!v.complete || v.original) completed = false
    wrap.classList.toggle(
      'stay',
      !!(completed || v.busy || v.paused || v.failed || act === 'limit'),
    )
    const mark = v.slow
      ? '…'
      : v.wait ||
          v.failed ||
          v.unrecognized ||
          v.review ||
          act === 'limit' ||
          (v.cached && v.remaining)
        ? 'dot'
        : ''
    if (mark) ball.dataset.mark = mark === 'dot' ? '' : mark
    else delete ball.dataset.mark
    const progress = act !== 'toggle' && (v.busy || v.paused || act === 'limit')
    ball.classList.toggle('progress', progress)
    ball.style.setProperty('--percent', `${(100 * v.done) / Math.max(1, v.total)}%`)
    const display = completed ? 'check' : act === 'toggle' ? (v.original ? '中' : 'EN') : act
    if (face.dataset.display !== display) {
      face.dataset.display = display
      if (display === 'start') face.replaceChildren(star())
      else if (display === '中' || display === 'EN') face.textContent = display
      else
        face.replaceChildren(
          icon(
            document,
            display === 'settings'
              ? 'key'
              : display === 'issues' || display === 'limit'
                ? 'warn'
                : display,
          ),
        )
    }
    const signature = [act, v.original, v.wait, v.failed, v.review, progress].join('/')
    if (signature !== bar.dataset.signature) {
      const focus = bar.contains(shadow.activeElement)
        ? (shadow.activeElement as HTMLElement).dataset.act
        : undefined
      bar.dataset.signature = signature
      bar.replaceChildren()
      if (progress) bar.append(button('details', '翻译详情'))
      if (act === 'issues')
        bar.append(button('locate', `${v.failed} 处未翻译`), button('retry', '全部重试', 'reload'))
      else if (act === 'toggle' && v.review && !v.original)
        bar.append(button('review-locate', `${v.review} 段待核对`))
      else if (act === 'toggle') bar.append(button('details', '翻译详情', 'info'))
      else bar.append(button('toggle', toggle, 'toggle'))
      if (progress) bar.append(button('stop', '停止', 'stop'))
      bar.append(button('more', '更多', 'more'))
      if (focus)
        (bar.querySelector<HTMLButtonElement>(`[data-act="${focus}"]`) ?? ball).focus({
          preventScroll: true,
        })
    }
    if (progress && bar.firstElementChild) {
      bar.firstElementChild.classList.add('accent')
      bar.firstElementChild.textContent = `${v.done} / ${v.total}${v.wait ? ` · ${v.wait}` : ''}`
    }
    detail.textContent = [
      v.status,
      v.remaining ? `剩余 ${v.remaining} 段` : '',
      v.elapsed ? `已用时 ${v.elapsed} 秒` : '',
      v.detail,
    ]
      .filter(Boolean)
      .join('\n')
    if ((menu === 'issues' && !v.failed) || (menu === 'limit' && act !== 'limit')) open(false)
    if ((menu === 'review' || menu === 'review-confirm') && (!v.reviewDetail || v.original))
      open(false)
    else if (
      menu === 'review' &&
      (before?.canRetranslate !== v.canRetranslate || before?.review !== v.review)
    )
      show('review')
  }
  wrap.onclick = (e) => {
    if (!e.isTrusted) return
    const b = (e.target as Element).closest('button')
    if (!b) return
    if (b === ball) {
      if (!moved || !e.detail) dispatch(view?.action ?? 'start')
    } else if (b.dataset.act)
      dispatch(b.dataset.act, b.dataset.ticket ? Number(b.dataset.ticket) : undefined)
  }
  wrap.onpointerenter = (e) => {
    if (drag || e.pointerType === 'touch') return
    cancel()
    wrap.classList.add('open')
    hover = window.setTimeout(() => open(true), 320)
  }
  wrap.onpointerleave = () => {
    cancel()
    if (!drag && !menu && !shadow.activeElement?.matches(':focus-visible'))
      leave = window.setTimeout(() => open(false), 240)
  }
  wrap.addEventListener('focusin', (e) => {
    if ((e.target as Element).matches(':focus-visible')) open(true)
  })
  wrap.addEventListener('focusout', (e) => {
    if (!wrap.contains(e.relatedTarget as Node | null) && !menu && !wrap.matches(':hover'))
      open(false)
  })
  wrap.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      ball.focus()
      open(false)
    }
  }
  ball.onpointerdown = (e) => {
    if (!e.button) {
      moved = false
      drag = e
      ball.setPointerCapture(e.pointerId)
    }
  }
  ball.onpointermove = (e) => {
    if (
      !drag ||
      e.pointerId !== drag.pointerId ||
      (!moved && Math.hypot(e.clientX - drag.clientX, e.clientY - drag.clientY) < 6)
    )
      return
    moved = true
    open(false)
    wrap.classList.add('drag')
    host.style.cssText =
      'top:' +
      Math.max(0, Math.min(innerHeight - 44, e.clientY - 19)) +
      'px;left:' +
      Math.max(0, Math.min(innerWidth - 44, e.clientX - (pos.right ? 10 : 28))) +
      'px'
  }
  ball.onpointerup = ball.onpointercancel = (e) => {
    if (!drag) return
    drag = undefined
    wrap.classList.remove('drag')
    if (moved && e.type === 'pointerup') {
      pos = {
        right: e.clientX > innerWidth / 2,
        y: Math.max(0, Math.min(1, (e.clientY - 19) / Math.max(1, innerHeight - 50))),
      }
      save(pos)
    }
    place(pos)
  }
  const resize = () => place(pos)
  const dismiss = (e: Event) => {
    if (e.target !== host) open(false)
  }
  window.addEventListener('resize', resize)
  document.addEventListener('pointerdown', dismiss, true)
  resize()
  return {
    host,
    open,
    show,
    place,
    update,
    full: (on: boolean) => wrap.classList.toggle('full', on),
    destroy() {
      cancel()
      clearTimeout(finish)
      window.removeEventListener('resize', resize)
      document.removeEventListener('pointerdown', dismiss, true)
      host.remove()
    },
  }
}
