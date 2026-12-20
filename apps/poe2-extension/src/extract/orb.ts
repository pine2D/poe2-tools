import { el } from '../guide/dom'
import { brandMark } from '../ui/brand'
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
  | 'hide'
  | 'error'
  | 'selection'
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
    brandMark(document, 34),
    face,
  )
  const bar = el(document, 'div', { id: 'bar', class: 'bar', hidden: true })
  const panel = el(document, 'div', { class: 'panel', hidden: true })
  const tool = button('toolbar', '展开翻译工具栏', 'more')
  tool.className = 'tool'
  const hint = el(document, 'div', { class: 'hints' })
  const wrap = el(document, 'div', { class: 'wrap' }, ball, tool, bar, hint, panel)
  shadow.append(el(document, 'style', {}, style), wrap)
  document.documentElement.append(host)
  let pos: Position = { right: true, y: 0.57 },
    menu: Menu | undefined,
    view: ReaderView | undefined
  let hover = 0,
    leave = 0,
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
    wrap.style.transform =
      'translateY(' + Math.min(0, innerHeight - 10 - top - wrap.offsetHeight) + 'px)'
  }
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          if (!drag) place(pos)
        })
  observer?.observe(wrap)
  const open = (show: boolean) => {
    cancel()
    wrap.classList.toggle('open', show)
    tool.hidden = show
    hint.hidden = show || !hint.childElementCount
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
    if (sym && text) b.append(text)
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
    const heading = (s: string) => panel.append(el(document, 'strong', {}, s))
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
        note(detail.textContent ?? view.status)
        if (view.ending) {
          if (view.original || view.done) row('toggle', view.original ? '显示中文' : '查看原文')
          row('stop', '强制停止')
          row('dismiss', '关闭')
          break
        }
        {
          if (view.original || view.done || view.busy || view.paused)
            row('toggle', view.original ? '显示中文' : '查看原文')
          if (!view.busy && !view.original && !view.paused && view.ticket === undefined) {
            if (view.failed) row('issues', '查看失败段落')
            if (view.remaining && !view.missingService)
              row('start', '翻译剩余 ' + (view.remaining + view.failed) + ' 段')
            if (view.kept) row('kept', '继续重译')
          }
        }
        if (!view.original && view.review) row('review-locate', `${view.review} 段待核对`)
        if (view.canRetranslate) row('force', '重新翻译')
        if (view.following && !view.busy) row('stop', '停止跟随')
        row('selection', '划词方式')
        if (view.consent) row('forget', '恢复每次询问')
        row('mode', wrap.classList.contains('full') ? '自动贴边' : '完整常驻')
        row('hide', '隐藏悬浮球')
        row('settings-page', '翻译设置')
        row('dismiss', '关闭')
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
        heading('已达翻译上限')
        note(view.status)
        row('stop', '停止')
        row('approve', '继续翻译 ' + view.offerCount + ' 段', true)
        break
      case 'issues':
        note(`${view.failed} 处未翻译`)
        if (view.failure) note(view.failure)
        if (view.remaining) row('start', '翻译剩余 ' + (view.remaining + view.failed) + ' 段')
        row('locate', view.located ? '下一处' : '逐段定位')
        if (view.located) row('one', '重试此处')
        row('retry', '重试 ' + view.failed + ' 段', true)
        row('dismiss', '关闭')
        break
      case 'review':
        note(view.reviewDetail)
        if (view.review > 1) row('review-locate', '下一处')
        if (view.canRetranslate) row('review-one', '重译此段', true)
        row('dismiss', '关闭')
        break
      case 'review-confirm':
        note(view.reviewCost ?? '')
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
        if (view.remaining && !view.original)
          row('start', '翻译剩余 ' + (view.remaining + view.failed) + ' 段')
        if (allowRetry && view.failed) row('retry', '重试', true)
        row('dismiss', '关闭')
        break
      case 'confirm': {
        const plan = view.request
        const rewrite = plan?.action === 'force' || plan?.action === 'kept'
        const retry = plan?.action === 'retry' || plan?.action === 'one'
        heading(
          plan?.action === 'force'
            ? '重新翻译正文？'
            : rewrite
              ? '继续重译剩余段落？'
              : retry
                ? '重试所选段落？'
                : plan?.action === 'added'
                  ? '翻译新增内容？'
                  : view.done
                    ? '翻译剩余内容？'
                    : '翻译这篇攻略？',
        )
        note(
          plan
            ? '将向 ' +
                plan.provider +
                ' 发送 ' +
                plan.count +
                ' 段正文和必要语境，约 ' +
                plan.chars.toLocaleString('en-US') +
                ' 字符，可能产生费用。'
            : '正在连接翻译服务，请稍后重试。',
        )
        if (plan && !rewrite)
          panel.append(
            el(
              document,
              'label',
              {},
              el(document, 'input', { type: 'checkbox' }),
              '以后手动翻译攻略时不再询问',
            ),
          )
        row('dismiss', '取消')
        if (plan)
          row(
            'confirm-start',
            rewrite ? '重新翻译' : retry ? '重试 ' + plan.count + ' 段' : '开始翻译',
            true,
          )
        break
      }
    }
    panel.querySelector('button')?.focus({ preventScroll: true })
  }
  function dispatch(k: string, ticket?: number) {
    if (k === 'toolbar') {
      open(true)
      bar.querySelector('button')?.focus({ preventScroll: true })
      return
    }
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
    if (k === 'dismiss') {
      ball.focus({ preventScroll: true })
      open(false)
      return
    }
    if (k === 'mode') wrap.classList.toggle('full')
    command(k, ticket)
    if (k === 'locate') {
      open(true)
      bar.querySelector<HTMLButtonElement>('[data-act="one"]')?.focus({ preventScroll: true })
    }
    if (k === 'review-locate' && view.reviewDetail) show('review')
  }
  const update = (v: ReaderView) => {
    const before = view
    view = v
    const running = v.busy || v.paused
    const limit = v.ticket !== undefined
    const action = v.ending ? 'more' : v.action
    const labels = {
      toggle: v.original ? '显示中文' : '查看原文',
      pause: '暂停翻译',
      resume: '继续翻译',
      settings: '设置翻译服务',
      issues: '查看失败段落',
      limit: '查看用量',
      more: '正在收尾',
      start: v.kept ? '继续重译' : v.done ? '翻译剩余 ' + v.remaining + ' 段' : '翻译当前攻略',
    }
    const progress =
      v.total && running && (v.done || v.paused)
        ? v.done + '/' + v.total
        : !v.original && v.failed
          ? '!'
          : ''
    ball.title = labels[action]
    ball.setAttribute('aria-label', ball.title + (progress ? ' ' + progress : ''))
    ball.dataset.primary =
      action === 'settings' && v.missingService
        ? 'settings-page'
        : action === 'start' && v.kept
          ? 'kept'
          : action
    face.textContent = progress
    wrap.classList.toggle('stay', !!(progress || running || limit || v.ending || v.added))
    const signature = [
      action,
      v.original,
      v.failed,
      v.added,
      v.located,
      v.remaining > 0,
      v.review,
      v.kept,
      v.done > 0,
      v.missingService,
    ].join('/')
    if (signature !== bar.dataset.signature) {
      const focus = bar.contains(shadow.activeElement)
        ? (shadow.activeElement as HTMLElement).dataset.act
        : undefined
      bar.dataset.signature = signature
      bar.replaceChildren()
      const add = (k: string, label: string, primary = false, sym?: IconName) => {
        const b = button(k, label, sym, label)
        if (primary) b.className = 'accent'
        bar.append(b)
      }
      if (v.ending) add('stop', '强制停止')
      else if (running) {
        if (v.original) add('toggle', '显示中文')
        else
          add(
            v.paused ? 'resume' : 'pause',
            v.paused ? '继续' : '暂停',
            false,
            v.paused ? 'resume' : 'pause',
          )
        add('stop', '停止')
      } else if (limit) add('limit', '查看用量')
      else if (v.original) add('toggle', '显示中文', true, 'eye')
      else if (v.located && v.failed) {
        add('one', '重试此处', true)
        if (v.failed > 1) add('locate', '下一处')
      } else if (v.added) add('added', '翻译新增 ' + v.added + ' 段', true, 'translate')
      else if (v.failed) add('issues', '查看失败段落')
      else if (v.review) add('review-locate', v.review + ' 段待核对')
      else if (v.kept) add('kept', '继续重译', true)
      else if (v.missingService && !v.settled)
        add('settings-page', '设置翻译服务', true, 'settings')
      else if (v.remaining)
        add('start', v.done ? '翻译剩余 ' + v.remaining + ' 段' : '翻译当前攻略', true, 'translate')
      else add('toggle', '查看原文', false, 'eye')
      add('more', '详情')
      const close = button('hide-once', '暂时隐藏浮球', 'close')
      close.className = 'close'
      bar.append(close)
      if (focus)
        (bar.querySelector<HTMLButtonElement>('[data-act="' + focus + '"]') ?? ball).focus({
          preventScroll: true,
        })
    }
    const signal = v.ending
      ? '正在收尾'
      : limit
        ? '已达翻译上限'
        : v.paused
          ? '已暂停'
          : v.busy
            ? v.stalled >= 15
              ? (v.wait || '已等待') + ' ' + v.stalled + ' 秒'
              : !v.done
                ? '正在翻译首段'
                : ''
            : v.original
              ? ''
              : v.added
                ? '翻译新增 ' + v.added + ' 段'
                : v.failed
                  ? v.failed + ' 段翻译失败'
                  : v.kept
                    ? '已保留原译文'
                    : ''
    const signalKey = limit
      ? 'limit'
      : running || v.ending
        ? 'more'
        : v.added
          ? 'added'
          : v.failed
            ? 'issues'
            : 'more'
    if (hint.dataset.signal !== signalKey + signal) {
      hint.dataset.signal = signalKey + signal
      hint.replaceChildren()
      if (signal) {
        const b = button(signalKey, signal)
        b.className = 'hint'
        if (!running && !v.ending) b.append(icon(document, 'next'))
        hint.append(b)
      }
    }
    hint.hidden = !signal || !bar.hidden
    detail.textContent = [
      v.status,
      v.remaining ? `剩余 ${v.remaining} 段` : '',
      v.elapsed ? `已用时 ${v.elapsed} 秒` : '',
      v.detail,
    ]
      .filter(Boolean)
      .join('\n')
    if (menu === 'more' && before?.ending !== v.ending) show('more')
    if ((menu === 'issues' && !v.failed) || (menu === 'limit' && action !== 'limit')) open(false)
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
      if ((!moved || !e.detail) && ball.dataset.primary) dispatch(ball.dataset.primary)
    } else if (b.dataset.act)
      dispatch(b.dataset.act, b.dataset.ticket ? Number(b.dataset.ticket) : undefined)
  }
  wrap.onpointermove = (e) => {
    if (drag || e.pointerType === 'touch' || !e.isTrusted) return
    cancel()
    if (!bar.hidden || menu) return
    wrap.classList.add('open')
    hover = window.setTimeout(() => open(true), 320)
  }
  wrap.onpointerleave = (e) => {
    if (e.pointerType === 'touch') return
    cancel()
    if (!drag && !menu && !shadow.activeElement?.matches(':focus-visible'))
      leave = window.setTimeout(() => open(false), 240)
  }
  wrap.addEventListener('focusin', (e) => {
    if (
      e.target !== tool &&
      (e.target as Element).matches(':focus-visible') &&
      !hint.contains(e.target as Node)
    )
      open(true)
  })
  wrap.addEventListener('focusout', (e) => {
    if (!wrap.contains(e.relatedTarget as Node | null) && !menu && !wrap.matches(':hover'))
      open(false)
  })
  wrap.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      open(false)
      ball.focus({ preventScroll: true })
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
      observer?.disconnect()
      window.removeEventListener('resize', resize)
      document.removeEventListener('pointerdown', dismiss, true)
      host.remove()
    },
  }
}
