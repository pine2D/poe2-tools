import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PageProbe } from '../src/popup/page-query'
import type { PageStateReply } from '../src/protocol'

const storage = vi.hoisted(() => ({
  read: vi.fn(),
  write: vi.fn(),
  subscribe: vi.fn(),
  version: vi.fn(),
  activeTab: vi.fn(),
  ask: vi.fn(),
  reload: vi.fn(),
  answer: vi.fn(),
}))
// 当前页查询整体换成替身：协议、超时与重试由 Task 1 的 page-query 测试负责，这里只测弹窗的接线与呈现
const query = vi.hoisted(() => ({
  watchPage: vi.fn(),
  refresh: vi.fn(),
  reload: vi.fn(),
  dispose: vi.fn(),
}))
vi.mock('../src/platform', () => ({ platform: storage }))
// 攻略翻译入口（0.5.0）整体换成空实现：入口行为由 guide-button 测试负责，旧用例只测 CoE 状态与设置
vi.mock('../src/popup/guide-button', () => ({ setupGuideButton: async () => {} }))
vi.mock('../src/popup/page-query', () => ({ watchPage: query.watchPage, ASK_TIMEOUT_MS: 2000 }))
beforeEach(() => {
  // 每个用例分配独立的替身实例，避免前序用例遗留的真实 300ms 补查定时器跨用例串扰后续断言
  const refresh = vi.fn()
  const reload = vi.fn().mockResolvedValue(undefined)
  const dispose = vi.fn()
  query.refresh = refresh
  query.reload = reload
  query.dispose = dispose
  query.watchPage.mockImplementation(() => ({
    refresh,
    reload,
    dispose,
  }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.resetModules()
  vi.resetAllMocks()
  document.body.innerHTML = ''
  document.body.removeAttribute('tabindex')
})

// 真实弹窗：标题栏到页脚整段，不含模块脚本
const POPUP =
  readFileSync('apps/poe2-extension/popup.html', 'utf8').match(/<header[\s\S]*<\/main>/)?.[0] ?? ''
it('设置页保留更新入口和完整声明，弹窗打开设置不离开原站', () => {
  document.body.innerHTML = POPUP
  expect(document.querySelector('#options')?.getAttribute('href')).toBe('sites.html')
  document.body.innerHTML =
    readFileSync('apps/poe2-extension/sites.html', 'utf8').match(/<footer[\s\S]*<\/footer>/)?.[0] ??
    ''
  const link = document.querySelector<HTMLAnchorElement>('#check-update')
  expect(link?.getAttribute('href')).toBe('https://poe2-tools.pine2d.com/extension/')
  expect(link?.getAttribute('target')).toBe('_blank')
  expect(link?.getAttribute('rel')).toBe('noopener noreferrer')
  expect(link?.textContent).toBe('检查更新')
  expect(document.querySelector('footer')?.textContent).toContain(
    '非官方工具，与 Grinding Gear Games、腾讯及 Craft of Exile 无关联，也未获其认可。游戏文本版权归各权利方所有。',
  )
})

// 直接装载实际弹窗中的 CoE 面板，不再维护第二份控件和标签。
const fixture = POPUP.match(/<section id="coe"[\s\S]*?<\/section>/)?.[0] ?? ''
const btn = (s: string) => document.querySelector<HTMLButtonElement>(s)!
const modes = () => document.querySelector<HTMLElement>('#displays')!
const chosen = () =>
  modes().querySelector<HTMLButtonElement>('[aria-pressed=true]')?.dataset.display
const message = () => document.querySelector('#status')?.textContent
const selected = (name: string) => btn('[data-display=' + name + ']')
function answered(over: Partial<PageStateReply> = {}): PageProbe {
  return {
    status: 'reply',
    tabId: 7,
    settled: true,
    reply: {
      v: 1,
      phase: 'ready',
      error: null,
      enabled: true,
      display: 'chinese',
      page: 'supported',
      translated: 128,
      search: 'ok',
      searchMissing: [],
      ...over,
    },
  }
}
const emit = (probe: PageProbe) => query.watchPage.mock.calls[0]?.[0](probe)
const update = (enabled: boolean) =>
  storage.subscribe.mock.calls[0]?.[0]({ enabled, bilingual: false })
async function load() {
  document.body.innerHTML = fixture
  btn('#coe').hidden = false
  await import('../src/popup/index')
}
async function setup(enabled = true) {
  storage.read.mockResolvedValue({ enabled, bilingual: false })
  await load()
  emit(answered({ enabled }))
}
it.each(['chinese', 'english', 'bilingual'] as const)(
  '显示本页实际选择 %s，正常时没有常驻说明或状态框',
  async (display) => {
    await setup()
    emit(answered({ display }))
    expect(chosen()).toBe(display)
    expect(modes().hidden).toBe(false)
    expect(btn('#page').hidden).toBe(true)
    expect(btn('#enabled').hidden).toBe(true)
    expect(message()).toBe('')
  },
)
it('单击当前选择无操作，选择另一项只发到本页，成功后恢复键盘焦点并重读', async () => {
  await setup()
  const current = selected('chinese'),
    target = selected('english')
  current.click()
  expect(storage.ask).not.toHaveBeenCalled()
  storage.ask.mockResolvedValueOnce(true)
  target.focus()
  target.click()
  expect(target.disabled).toBe(true)
  expect(current.disabled).toBe(true)
  current.click()
  await vi.waitFor(() => expect(target.disabled).toBe(false))
  expect(storage.ask).toHaveBeenCalledExactlyOnceWith(
    7,
    { type: 'poe2-l10n/display', v: 1, display: 'english' },
    expect.any(Number),
  )
  expect(storage.write).not.toHaveBeenCalled()
  expect(query.refresh).toHaveBeenCalledOnce()
  expect(document.activeElement).toBe(target)
  expect(chosen()).toBe('english')
})
it.each([false, null])(
  '无法更改显示时保持旧值，失败反馈与重试，保存中转移焦点不抢回 %s',
  async (result) => {
    await setup()
    storage.ask.mockResolvedValueOnce(result).mockResolvedValueOnce(true)
    const target = selected('bilingual')
    target.focus()
    target.click()
    const other = document.createElement('button')
    document.body.append(other)
    other.focus()
    await vi.waitFor(() => expect(message()).toContain('重试'))
    expect(chosen()).toBe('chinese')
    expect(document.activeElement).toBe(other)
    target.click()
    await vi.waitFor(() => expect(chosen()).toBe('bilingual'))
    expect(message()).toBe('')
  },
)
it.each(['off', 'blocked', 'late'])('不能再切换显示时清除旧的保存失败提示 %s', async (reason) => {
  await setup()
  storage.ask.mockResolvedValueOnce(false)
  selected('english').click()
  if (reason !== 'late') await vi.waitFor(() => expect(message()).toContain('重试'))
  if (reason === 'blocked') emit(answered({ page: 'unsupported' }))
  else update(false)
  await vi.waitFor(() => expect(btn('#enabled').disabled).toBe(false))
  expect(modes().hidden).toBe(true)
  expect(message()).toBe('')
})
it('全局关闭后从弹窗重开，保留旧显示偏好，保存失败仍可重试', async () => {
  await setup()
  emit(answered({ display: 'english' }))
  update(false)
  const action = btn('#enabled')
  expect(action.hidden).toBe(false)
  expect(modes().hidden).toBe(true)
  storage.write.mockRejectedValueOnce(Error()).mockResolvedValueOnce(undefined)
  action.click()
  await vi.waitFor(() => expect(message()).toContain('重试'))
  expect(action.disabled).toBe(false)
  expect(action.hidden).toBe(false)
  action.click()
  await vi.waitFor(() => expect(action.hidden).toBe(true))
  expect(storage.write).toHaveBeenLastCalledWith({ enabled: true, bilingual: false })
  expect(chosen()).toBe('english')
})
it('其他窗口关闭助手或切换标签页时，较晚返回的显示选择失效', async () => {
  await setup()
  let done!: (v: boolean) => void
  storage.ask.mockReturnValueOnce(
    new Promise((r) => {
      done = r
    }),
  )
  selected('english').click()
  update(false)
  done(true)
  await vi.waitFor(() => expect(btn('#enabled').disabled).toBe(false))
  expect(modes().hidden).toBe(true)
  expect(btn('#enabled').hidden).toBe(false)
  update(true)
  expect(chosen()).toBe('chinese')
})
it('保存启用期间，其他窗口的设置比迟到的回执优先，只重查一次', async () => {
  await setup(false)
  let done!: () => void
  storage.write.mockReturnValueOnce(
    new Promise<void>((r) => {
      done = r
    }),
  )
  btn('#enabled').click()
  update(false)
  done()
  await vi.waitFor(() => expect(btn('#enabled').disabled).toBe(false))
  expect(btn('#enabled').hidden).toBe(false)
  expect(query.refresh).toHaveBeenCalledOnce()
})
it('晚返回的初始设置不能覆盖订阅事件，读取中不允许误操作', async () => {
  let done!: (v: object) => void
  storage.read.mockReturnValueOnce(
    new Promise((r) => {
      done = r
    }),
  )
  await load()
  emit(answered())
  expect(modes().hidden).toBe(true)
  update(false)
  done({ enabled: true, bilingual: true })
  await Promise.resolve()
  expect(btn('#enabled').hidden).toBe(false)
  expect(modes().hidden).toBe(true)
})
it('连续读取失败仍可重试，读取成功恢复焦点且没有延迟残留错误', async () => {
  storage.read
    .mockRejectedValueOnce(Error())
    .mockRejectedValueOnce(Error())
    .mockResolvedValue({ enabled: true, bilingual: false })
  await load()
  emit(answered())
  const retry = btn('#retry')
  await vi.waitFor(() => expect(retry.hidden).toBe(false))
  retry.focus()
  retry.click()
  await vi.waitFor(() => expect(retry.hidden).toBe(false))
  expect(document.activeElement).toBe(retry)
  retry.click()
  await vi.waitFor(() => expect(modes().hidden).toBe(false))
  expect(retry.hidden).toBe(true)
  expect(document.activeElement).toBe(selected('chinese'))
  expect(message()).toBe('')
  expect(storage.write).not.toHaveBeenCalled()
})
it.each<[Partial<PageStateReply>, string, boolean]>([
  [{ page: 'english-required' }, 'English', false],
  [{ page: 'unsupported' }, 'PoE2', false],
  [{ page: 'unknown' }, '未识别', false],
  [{ search: 'missing', searchMissing: ['stat'], display: 'english' }, '词缀搜索框', true],
  [{ phase: 'failed', error: 'dictionary' }, '词典', false],
  [{ phase: 'failed', error: 'other' }, '未能启动', false],
])('异常只提示当前障碍 %s', async (over, text, available) => {
  await setup()
  emit(answered(over))
  const page = btn('#page')
  expect(page.hidden).toBe(false)
  expect(page.querySelector('.page__hint')?.textContent).toContain(text)
  expect(modes().hidden).toBe(!available)
  expect(page.querySelectorAll('.page__icon')).toHaveLength(1)
  const first = page.firstElementChild
  emit(answered(over))
  expect(page.firstElementChild).toBe(first)
})
it('断连先重问，不静默刷新；仍失败后才允许手动刷新，刷新时禁止连击', async () => {
  await setup()
  const lost: PageProbe = { status: 'none', scope: 'coe' }
  emit(lost)
  const retry = btn('#reload')
  expect(document.querySelector('.page__hint')?.textContent).toBe('未连接到当前页面。')
  expect(retry.textContent).toContain('重新连接')
  retry.click()
  expect(query.refresh).toHaveBeenCalledOnce()
  expect(query.reload).not.toHaveBeenCalled()
  emit(lost)
  expect(document.querySelector('.page__hint')?.textContent).toContain('刷新前')
  expect(retry.textContent).toBe('刷新页面')
  retry.click()
  retry.click()
  expect(query.reload).toHaveBeenCalledOnce()
  emit(answered())
  expect(retry.hidden).toBe(true)
})
it('应答未跟上开关时只在 300ms 后补查一次，一致时取消补查，关闭弹窗清理', async () => {
  await setup()
  vi.useFakeTimers()
  emit(answered({ enabled: false }))
  vi.advanceTimersByTime(299)
  expect(query.refresh).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(query.refresh).toHaveBeenCalledOnce()
  emit(answered({ enabled: false }))
  vi.advanceTimersByTime(500)
  expect(query.refresh).toHaveBeenCalledOnce()
  update(true)
  emit(answered())
  vi.advanceTimersByTime(400)
  expect(query.refresh).toHaveBeenCalledTimes(2)
  window.dispatchEvent(new Event('pagehide'))
  expect(query.dispose).toHaveBeenCalledOnce()
})
