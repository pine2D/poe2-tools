import { icon } from '../ui/icons'

interface SelectionButtonApi {
  activeTab(): Promise<{ id: number } | null>
  selection(
    tabId: number,
    action: 'status' | 'enable' | 'disable',
  ): Promise<{ ok: boolean; enabled?: boolean; message?: string }>
}
export async function setupSelectionButton(
  doc: Document,
  api: SelectionButtonApi,
  close: () => void,
): Promise<void> {
  const button = doc.querySelector<HTMLButtonElement>('#selection')
  const notice = doc.querySelector<HTMLElement>('#selection-notice')
  if (!button || !notice) return
  const flag = doc.querySelector<HTMLElement>('#selection-state')
  const unavailable = () => {
    if (flag) flag.textContent = '此页无法启用划词'
    const always = doc.querySelector<HTMLElement>('#always')
    if (always) always.hidden = true
  }
  try {
    const tab = await api.activeTab()
    if (!tab) return unavailable()
    const status = await api.selection(tab.id, 'status')
    if (!status.ok) return unavailable()
    let enabled = status.enabled === true
    // 按钮文字随状态变化，所以不再写 aria-pressed，避免读成“关闭本页划词，已按下”
    const render = () => {
      button.replaceChildren(icon(doc, 'selection'), enabled ? '关闭本页划词' : '启用本页划词')
      button.classList.toggle('primary', !enabled)
      if (flag) {
        flag.textContent = enabled ? '划词已启用' : '划词未启用'
        flag.classList.toggle('ok', enabled)
      }
    }
    button.hidden = false
    render()
    let busy = false
    button.addEventListener('click', () => {
      // 请求期间用 aria-disabled 而非 disabled，焦点留在按钮上；重复点击忽略
      if (busy) return
      busy = true
      button.setAttribute('aria-disabled', 'true')
      void api
        .selection(tab.id, enabled ? 'disable' : 'enable')
        .then(
          (result) => {
            if (result.ok) {
              enabled = result.enabled === true
              render()
              if (enabled) close()
              else {
                notice.hidden = true
              }
            } else {
              notice.hidden = false
              notice.textContent = result.message ?? '划词未启用，请刷新页面后重试。'
            }
          },
          () => {
            notice.hidden = false
            notice.textContent = '无法连接扩展后台，请重新打开扩展弹窗。'
          },
        )
        .finally(() => {
          busy = false
          button.removeAttribute('aria-disabled')
        })
    })
  } catch {
    button.hidden = true
    unavailable()
  }
}
