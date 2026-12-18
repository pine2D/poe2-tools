import { el } from '../guide/dom'
import { guideSite, localeOf, sites } from '../guide/sites'
export interface GuideButtonApi {
  activeTab(): Promise<{ id: number } | null>
  activeUrl(): Promise<string | undefined>
  command(
    id: number,
    path: string,
    action: string,
  ): Promise<{
    ok: boolean
    active?: boolean
    failed?: number
    original?: boolean
    localOnly?: boolean
    paused?: boolean
    complete?: boolean
    settled?: boolean
    ask?: boolean
    setup?: boolean
  }>
  read(key: string): Promise<unknown>
  write(key: string, value: unknown): Promise<void>
}
export async function setupGuideButton(doc: Document, api: GuideButtonApi, close: () => void) {
  const button = doc.querySelector<HTMLButtonElement>('#translate')
  const failure = doc.querySelector<HTMLElement>('#translate-error')
  const tab = await api.activeTab()
  const url = await api.activeUrl()
  const site = guideSite(url ?? '')
  if (!button || !site || !url || !tab) return
  const path = new URL(url).pathname
  const send = (action: string) =>
    api.command(tab.id, path, action).catch(() => ({
      ok: false,
      active: false,
      failed: 0,
      original: false,
      localOnly: false,
      paused: false,
      complete: false,
      settled: false,
      ask: false,
      setup: false,
    }))
  const state = await send('status')
  const run = async (action: string) => {
    const r = await send(action)
    if (r?.ok) close()
    else if (failure) {
      failure.hidden = false
      failure.textContent = '请检查站点设置并刷新攻略页。'
    }
  }
  const settled = state?.localOnly || (state?.settled ?? state?.complete)
  button.hidden = false
  button.textContent = state?.original
    ? '显示中文'
    : state?.ask
      ? '确认追加用量'
      : settled
        ? '恢复英文'
        : state?.setup
          ? '配置翻译服务'
          : state?.active
            ? '暂停翻译'
            : state?.paused
              ? '继续翻译'
              : state?.failed
                ? '重试未翻译内容'
                : '翻译此页'
  button.onclick = () =>
    void run(state?.original ? 'toggle' : state?.active ? 'pause' : 'popup-start')
  const toggle = el(
    doc,
    'button',
    { type: 'button', class: 'pt-btn translate' },
    state?.original ? '显示中文' : '恢复英文',
  )
  toggle.hidden = !!settled || !!state?.original
  toggle.onclick = () => void run('toggle')
  const show = el(doc, 'button', { type: 'button', class: 'pt-btn translate' }, '显示悬浮球')
  show.onclick = () => void run('show')
  const lang = el(
    doc,
    'select',
    { 'aria-label': '翻译语言' },
    el(doc, 'option', { value: 'zh-CN' }, '国服简体'),
    el(doc, 'option', { value: 'zh-TW' }, '台服繁体'),
  )
  lang.value = localeOf(await api.read('guideLocale'))
  lang.onchange = () => void api.write('guideLocale', lang.value).then(close)
  const box = el(doc, 'input', { type: 'checkbox' })
  const auto = ((await api.read('guideAuto')) ?? []) as string[]
  box.checked = auto.includes(site)
  box.onchange = () => {
    if (
      box.checked &&
      !doc.defaultView?.confirm(
        `自动将 ${sites[site][0]} 攻略正文发送到所选翻译服务，可能产生费用。开启自动翻译？`,
      )
    ) {
      box.checked = false
      return
    }
    void api
      .write(
        'guideAuto',
        box.checked ? [...new Set([...auto, site])] : auto.filter((s) => s !== site),
      )
      .then(close)
  }
  button.after(
    el(doc, 'div', { class: 'native-options' }, lang, el(doc, 'label', {}, box, '本站自动翻译')),
    toggle,
    show,
  )
  if (
    !settled &&
    !state?.original &&
    !state?.ask &&
    !state?.active &&
    !state?.paused &&
    !box.checked
  )
    button.after(el(doc, 'p', { class: 'guide-notice' }, '发送攻略正文至所选服务，可能产生费用。'))
}
