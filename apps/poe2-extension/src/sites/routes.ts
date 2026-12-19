export const panels = {
  general: '常规',
  service: '翻译服务',
  sites: '站点管理',
  data: '数据与隐私',
  about: '关于',
}
export type Panel = keyof typeof panels
export function routeOf(hash: string): Panel {
  switch (hash) {
    case '#guide':
    case '#service':
      return 'service'
    case '#coe':
    case '#native':
    case '#sites':
    case '#add':
      return 'sites'
    case '#data':
      return 'data'
    case '#about':
      return 'about'
    default:
      return 'general'
  }
}
export function originIntent({ dirty, returning }: { dirty: boolean; returning: boolean }) {
  return dirty || returning ? 'preserve' : 'replace'
}

// 只传临时标签号和已知分区，网页 URL、草稿、密钥不经过消息通道。
export async function openSettings(
  api: {
    runtime: { sendMessage(m: object): Promise<unknown> }
    tabs: { create(v: { url: string; openerTabId: number; windowId?: number }): Promise<unknown> }
  },
  openerTabId: number,
  hash: string,
  windowId?: number,
) {
  const reused = await api.runtime
    .sendMessage({ type: 'focus-options', openerTabId, hash })
    .catch(() => false)
  if (reused !== true)
    await api.tabs.create({
      url: 'sites.html' + hash,
      openerTabId,
      ...(windowId !== undefined && { windowId }),
    })
}
