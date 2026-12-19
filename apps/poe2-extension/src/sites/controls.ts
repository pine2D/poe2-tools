import { type Child, el } from '../guide/dom'
import { type IconName, icon } from '../ui/icons'

export const make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | undefined> = {},
  ...children: Child[]
) => el(document, tag, attrs, ...children)
export const sym = (name: IconName) => icon(document, name)
export const row = (label: Child, right: Child, hint?: string) =>
  make('div', { class: 'row' }, make('div', {}, label, hint && make('small', {}, hint)), right)
export const group = (title: string, ...body: Child[]) =>
  make('section', { class: 'group' }, make('h2', {}, title), ...body)
export const feedback = make('div', { role: 'status', class: 'feedback' })
export function note(text: string, error = false) {
  feedback.textContent = text
  feedback.classList.toggle('err', error)
  if (text) feedback.scrollIntoView?.({ block: 'nearest' })
}
export const fail = (e: unknown) =>
  note(
    e instanceof Error && /[\u3400-\u9fff]/.test(e.message) ? e.message : '无法保存设置，请重试。',
    true,
  )
type Action = () => void | Promise<void>
export function button(label: string, action: Action, cls = '') {
  const b = make('button', { type: 'button', class: cls }, label)
  b.onclick = async () => {
    if (b.ariaBusy === 'true') return
    b.ariaBusy = 'true'
    try {
      await action()
    } catch (e) {
      fail(e)
    } finally {
      b.removeAttribute('aria-busy')
    }
  }
  return b
}
export function toggle(label: string, on: boolean, action: Action, locked = false) {
  const b = button('', action, 'switch')
  b.setAttribute('role', 'switch')
  b.setAttribute('aria-checked', String(on))
  b.setAttribute('aria-label', label)
  b.append(make('span', { class: 'track' }, sym('check')))
  b.disabled = locked
  return b
}
export function choices(
  label: string,
  items: Record<string, string>,
  value: string,
  choose: (v: string) => void | Promise<void>,
  cls = 'segments',
) {
  const root = make('div', { class: cls, role: 'group', 'aria-label': label })
  for (const [v, text] of Object.entries(items)) {
    const b = button(text, () => {
      if (b.getAttribute('aria-pressed') !== 'true') return choose(v)
    })
    b.dataset.value = v
    b.setAttribute('aria-pressed', String(value === v))
    root.append(b)
  }
  return root
}
export function fold(title: string, ...body: Child[]) {
  return make('details', { class: 'fold' }, make('summary', {}, title, sym('chevronDown')), ...body)
}
export function field(title: string, value: number, unit: string) {
  const input = make('input', {
    type: 'number',
    'aria-label': title,
    value: String(value),
    step: '1',
  })
  const error = make('p', {
    id: 'error-' + (unit === 'MB' ? 'cache' : 'limit'),
    role: 'alert',
    class: 'err',
  })
  input.setAttribute('aria-describedby', error.id)
  input.oninput = () => {
    error.textContent = ''
    input.removeAttribute('aria-invalid')
  }
  return {
    input,
    root: make('div', {}, row(title, make('div', { class: 'number' }, input, unit)), error),
    invalid(text: string) {
      error.textContent = text
      input.setAttribute('aria-invalid', 'true')
      input.focus()
    },
  }
}
let pending: (() => void) | undefined
export function cancelAsk() {
  pending?.()
}
export function ask(
  anchor: HTMLElement,
  title: string,
  detail: string,
  accept: string,
  action: (restore: boolean) => Promise<void> | void,
  options: { risk?: boolean; choice?: string } = {},
) {
  cancelAsk()
  const previous = document.activeElement as HTMLElement | null
  const restore = make('input', { type: 'checkbox' })
  const box = make(
    'section',
    { class: 'confirm', role: 'group', 'aria-label': title },
    make('strong', {}, title),
    make('p', {}, detail),
    options.choice && make('label', { class: 'remember' }, restore, options.choice),
  )
  const close = () => {
    document.removeEventListener('keydown', onEscape)
    box.remove()
    pending = undefined
    previous?.focus({ preventScroll: true })
  }
  const onEscape = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  }
  const yes = button(
    accept,
    async () => {
      close()
      await action(restore.checked)
    },
    options.risk ? 'risk' : 'primary',
  )
  const no = button('取消', close)
  box.append(make('div', { class: 'actions' }, yes, no))
  anchor.after(box)
  pending = close
  document.addEventListener('keydown', onEscape)
  no.focus({ preventScroll: true })
  box.scrollIntoView?.({ block: 'nearest' })
}
