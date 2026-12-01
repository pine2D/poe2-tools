import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { miniBundle } from '../../../../../packages/build-core/src/testing/miniDict'
import { fakeDictFetch } from '../../shared/testing/fakeDictFetch'
import { fsPathFromMetaUrl } from '../../shared/testing/fsPath'
import { App } from './App'
import { EXAMPLE_SERIES } from './example'
import { mockMatchMedia } from './testing/mockMatchMedia'

const fixtures = `${resolve(dirname(fsPathFromMetaUrl(import.meta.url)), '../../../../../data/fixtures/synthetic')}/`
const rich = readFileSync(`${fixtures}rich.build`, 'utf8')
const expected = readFileSync(`${fixtures}rich.expected.zh-CN.build`, 'utf8').trimEnd()

// Testing Library 不自动清理：不 cleanup 的话上一个用例的 DOM 会留到下一个用例
beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

// 拦截下载：收集 Blob，不真的点链接
function interceptDownloads(): Blob[] {
  const blobs: Blob[] = []
  Object.assign(URL, {
    createObjectURL: vi.fn((blob: Blob) => {
      blobs.push(blob)
      return 'blob:test'
    }),
    revokeObjectURL: vi.fn(),
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  return blobs
}

async function renderReady() {
  render(<App fetchImpl={fakeDictFetch(miniBundle)} />)
  await screen.findByText('词典就绪')
}

function upload(name: string, text: string) {
  fireEvent.change(screen.getByLabelText('选择 .build 文件'), {
    target: { files: [new File([text], name, { type: 'application/json' })] },
  })
}

// 概览卡的下载按钮与文件行的同名（都是「下载 rich.build」），只在侧栏列表里找。
// 不能用 within(getByRole('listitem'))：主区还有 .misslist / .supports / .passives 的 <li>。
const inFileList = () => within(screen.getByRole('list', { name: '已导入文件' }))

// 文件项选择按钮的可访问名称是“构筑名，文件名”（B4-05）；按文件名找时匹配整名或“，文件名”结尾
const pickName = (file: string) => (name: string) => name === file || name.endsWith(`，${file}`)

// 既有高级流程显式进入阶段比较；A 默认交付与就地核对另在 App.delivery.test.tsx 覆盖。
async function openComparison() {
  const buttons = await screen.findAllByRole('button', { name: /^阶段比较 / })
  const first = buttons[0]
  if (first === undefined) throw new Error('缺少阶段比较入口')
  fireEvent.click(first)
}

function openExportOptions() {
  const summary = screen.getByText('导出选项')
  if (!summary.closest('details')?.open) fireEvent.click(summary)
}

// 单文件预览（页签、待核对清单、N/F）由阶段比较进入逐项核对
function enterReview() {
  fireEvent.click(screen.getByRole('button', { name: /^逐项核对 / }))
}

// hero 标题在逗号后有 <br className="mobile-break" />，happy-dom 计算可访问名时会在断行处多一个空格
const HERO = /^英文构筑，\s*中文读懂。$/

describe('App', () => {
  it('导出栏预览随选项更新，与实际下载内容逐字一致', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    upload('rich.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('rich.build') })
    const panel = within(screen.getByRole('region', { name: '导出构筑' }))
    fireEvent.click(panel.getByText('查看实际导出内容'))
    expect(
      (panel.getByRole('textbox', { name: '下载文件内容' }) as HTMLTextAreaElement).readOnly,
    ).toBe(true)
    expect(
      (panel.getByRole('textbox', { name: '下载文件内容' }) as HTMLTextAreaElement).value,
    ).toBe(expected)
    openExportOptions()
    fireEvent.click(panel.getByLabelText('导出时保留英文原行'))
    fireEvent.click(panel.getByRole('button', { name: '下载中文文件' }))
    expect(
      (panel.getByRole('textbox', { name: '下载文件内容' }) as HTMLTextAreaElement).value,
    ).toBe(await blobs[0]?.text())
    expect(
      (panel.getByRole('textbox', { name: '下载文件内容' }) as HTMLTextAreaElement).value,
    ).toContain('149% increased Spell Damage')
  })

  it('下载失败后保留文件和选项，修复下载环境后可再次导出', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    upload('rich.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('rich.build') })
    const panel = within(screen.getByRole('region', { name: '导出构筑' }))
    openExportOptions()
    fireEvent.click(panel.getByLabelText('导出时保留英文原行'))
    vi.mocked(URL.createObjectURL).mockImplementationOnce(() => {
      throw new Error('浏览器拒绝创建下载')
    })
    fireEvent.click(panel.getByRole('button', { name: '下载中文文件' }))
    expect(panel.getByRole('alert').textContent).toContain('下载未能开始')
    expect((panel.getByLabelText('导出时保留英文原行') as HTMLInputElement).checked).toBe(true)
    expect(inFileList().getByRole('button', { name: pickName('rich.build') })).toBeDefined()
    fireEvent.click(panel.getByRole('button', { name: '下载中文文件' }))
    expect(panel.queryByRole('alert')).toBeNull()
    expect(await blobs[0]?.text()).toContain('149% increased Spell Damage')
  })

  it('上传文件 → 列表显示覆盖率 → 下载得到译文', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    // Toast 的常驻容器从一开始就在，下载前是空的（控制者追加 g）
    const toastLive = document.querySelector('.app__toast-live')
    expect(toastLive).not.toBeNull()
    expect(toastLive?.textContent).toBe('')
    upload('rich.build', rich)
    // 文件名在列表按钮与（Task 5 起）概览里都会出现：按角色找列表按钮
    await openComparison()
    await screen.findByRole('button', { name: pickName('rich.build') })
    const exportPanel = screen.getByRole('region', { name: '导出构筑' })
    const loadingLimit = within(exportPanel).getByText('尚未在游戏里实测加载。请保留原文件备份。')
    expect(loadingLimit.closest('details')).toBeNull()
    // 侧栏文件项：有待核对项时显示“待核对 n”，与信息行同一口径（spec §5.12，B1）
    expect(inFileList().getByText('待核对 1')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(blobs).toHaveLength(1)
    expect(await blobs[0]?.text()).toBe(expected)
    // 下载是任务流的最后一步，点完必须说清文件去哪儿（研究报告 G8 / P2-11）
    expect(await screen.findByText(/已开始下载 rich\.build/, { selector: 'p' })).toBeDefined()
    expect(screen.getByText('下载后怎么使用？')).toBeDefined()
    // 还是同一个容器节点在播报，不是重新挂载了一个（容器常在）
    expect(document.querySelector('.app__toast-live')).toBe(toastLive)
    expect(toastLive?.textContent).toContain('已开始下载 rich.build')
  })

  it('双语选项改变输出；全部下载在多文件时给 zip', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    upload('rich.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('rich.build') })
    openExportOptions()
    fireEvent.click(screen.getByLabelText('导出时保留英文原行'))
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(await blobs[0]?.text()).toContain('149% increased Spell Damage')
    upload('rich2.build', rich)
    await screen.findByRole('button', { name: pickName('rich2.build') })
    fireEvent.change(screen.getByLabelText('下载范围'), { target: { value: 'all' } })
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(blobs[1]?.type).toBe('application/zip')
  })

  it('粘贴内容成为 pasted-1.build；非 JSON 显示解析失败', async () => {
    await renderReady()
    fireEvent.change(screen.getByLabelText('粘贴 .build 内容'), {
      target: { value: '{"name":"x","inventory_slots":[]}' },
    })
    fireEvent.click(screen.getByText('添加粘贴内容'))
    await openComparison()
    await screen.findByRole('button', { name: pickName('pasted-1.build') })
    // 覆盖率破折号只看列表项（概览里无升华也显示破折号）
    expect(inFileList().getByText('词缀 0/0')).toBeDefined()
    fireEvent.change(screen.getByLabelText('粘贴 .build 内容'), { target: { value: 'not json' } })
    fireEvent.click(screen.getByText('添加粘贴内容'))
    await screen.findByRole('button', { name: pickName('pasted-2.build') })
    expect(screen.getByText('解析失败')).toBeDefined()
    fireEvent.click(screen.getByLabelText('移除 pasted-2.build'))
    await waitFor(() => expect(screen.queryByText('pasted-2.build')).toBeNull())
  })

  it('切换 locale 重新加载词典；词典加载失败时可以重试', async () => {
    const calls: string[] = []
    const inner = fakeDictFetch(miniBundle)
    render(
      <App
        fetchImpl={async (url) => {
          calls.push(url)
          return inner(url)
        }}
      />,
    )
    await screen.findByText('词典就绪')
    fireEvent.click(screen.getByLabelText('繁体中文（台服）'))
    await waitFor(() => expect(calls.some((u) => u.includes('/zh-TW/stats.json'))).toBe(true))
    await screen.findByText('词典就绪')
  })

  it('primary 表缺失 → 顶栏徽章报失败，主区给出原因与重试', async () => {
    let attempt = 0
    const good = fakeDictFetch(miniBundle)
    render(
      <App
        fetchImpl={async (url) => {
          attempt += 1
          // 首轮 7 张表并发请求（stats 是第 1 次）；stats 失败会让 loadDict 提前返回，
          // meta.json 根本不会取，所以第一轮总共只有 7 次调用，第 8 次起放行。
          if (attempt <= 7 && url.includes('/stats.json'))
            return { ok: false, status: 404, json: async () => null }
          return good(url)
        }}
      />,
    )
    await screen.findByText('词典加载失败')
    expect(screen.getByText('zh-CN/stats.json：HTTP 404')).toBeDefined()
    // 主区错误卡的按钮叫「重新加载词典」，徽章里的叫「重试加载词典」，两个名字不撞
    expect(screen.getByRole('button', { name: '重新加载词典' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: '重试加载词典' }))
    await screen.findByText('词典就绪')
  })

  it('词典加载期间保留文件行，显示待词典就绪且下载禁用', async () => {
    render(<App fetchImpl={() => new Promise(() => {})} />)
    upload('rich.build', rich)
    await screen.findByText('rich.build', { selector: '.delivery__filename' })
    expect(screen.getByText('待词典就绪')).toBeDefined()
    expect(
      (screen.getByRole('button', { name: '下载中文文件' }) as HTMLButtonElement).disabled,
    ).toBe(true)
  })

  it('顶栏字标是产品名，不再是内部包名', async () => {
    await renderReady()
    expect(screen.getByRole('heading', { level: 1, name: 'PoE2 构筑汉化' })).toBeDefined()
    expect(screen.queryByText('build-l10n')).toBeNull()
  })

  it('空态只有一块引导区：没有侧栏、没有两句互相矛盾的空文案', async () => {
    await renderReady()
    // level 2 把它与顶栏那个 <h1> 字标分开
    expect(screen.getByRole('heading', { level: 2, name: HERO })).toBeDefined()
    expect(screen.queryByText('还没有文件')).toBeNull()
    expect(screen.queryByText(/选择左侧文件/)).toBeNull()
    // 全站只有一个拖放区，所以「选择 .build 文件」不会一名两指
    expect(screen.getAllByLabelText('选择 .build 文件')).toHaveLength(1)
    upload('rich.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('rich.build') })
    // 有文件之后引导区让位给预览，侧栏出现
    expect(screen.queryByRole('heading', { level: 2, name: HERO })).toBeNull()
  })

  it('窄屏文件清单持续可用，切换文件不依赖隐藏抽屉', async () => {
    await renderReady()
    upload('a.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('a.build') })
    upload('b.build', JSON.stringify({ name: '另一个构筑' }))
    const pick = await screen.findByRole('button', { name: pickName('b.build') })
    pick.focus()
    fireEvent.click(pick)
    expect(screen.getByRole('heading', { name: '另一个构筑' })).toBeDefined()
    expect(document.activeElement).toBe(pick)
    expect(screen.getByRole('complementary', { name: '导入文件' }).contains(pick)).toBe(true)
  })

  it('词典状态是一条礼貌播报，读屏听得到三态切换（M-1）', async () => {
    await renderReady()
    // 页面上不止一个 role="status"（词典徽章、Toast 常驻容器），用文案定位徽章那一个
    const live = screen.getByText('词典就绪').closest('[role="status"]')
    expect(live).not.toBeNull()
    expect(live?.getAttribute('aria-live')).toBe('polite')
  })

  it('导入前隐藏批量操作，导入后紧邻处理结果', async () => {
    await renderReady()
    expect(screen.queryByRole('button', { name: '下载中文文件' })).toBeNull()
    upload('rich.build', rich)
    await screen.findByRole('heading', { name: '处理结果' })
    const panel = screen.getByRole('region', { name: '导出构筑' })
    expect(within(panel).getByRole('button', { name: '下载中文文件' })).toBeDefined()
    expect(panel.previousElementSibling?.querySelector('#delivery-title')).not.toBeNull()
  })

  it('移除当前文件选中相邻文件，最后一份移除回到导入页', async () => {
    await renderReady()
    upload('a.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('a.build') })
    upload('b.build', JSON.stringify({ name: 'Next Build' }))
    await screen.findByRole('button', { name: pickName('b.build') })
    fireEvent.click(screen.getByRole('button', { name: '移除 a.build' }))
    expect(screen.getByRole('heading', { name: 'Next Build' })).toBeDefined()
    expect(screen.getByRole('button', { name: '下载中文文件' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: '移除 b.build' }))
    expect(screen.getByRole('heading', { name: HERO })).toBeDefined()
  })

  it('切换预览不改变下载文件，切换文件复位阅读状态', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    upload('a.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('a.build') })
    enterReview()
    fireEvent.click(screen.getByRole('radio', { name: '译文' }))
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(await blobs[0]?.text()).toBe(expected)
    upload('b.build', rich)
    fireEvent.click(await screen.findByRole('button', { name: pickName('b.build') }))
    // 两份同 link，归为同一构筑的两个阶段；第二列是 b.build
    const reviews = screen.getAllByRole('button', { name: /^逐项核对 / })
    expect(reviews).toHaveLength(2)
    fireEvent.click(reviews[1] as HTMLElement)
    expect((screen.getByRole('radio', { name: '中英对照' }) as HTMLInputElement).checked).toBe(true)
    expect(document.querySelector('.stats__ok')?.textContent).toBe('词缀命中 7/8')
  })

  it('批量部分成功准确报告成功与失败份数', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    upload('good.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('good.build') })
    upload('bad.build', 'not json')
    await screen.findByRole('button', { name: pickName('bad.build') })
    fireEvent.change(screen.getByLabelText('下载范围'), { target: { value: 'all' } })
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(blobs).toHaveLength(1)
    expect(await blobs[0]?.text()).toBe(expected)
    expect(screen.getByText(/另有 1 份失败未导出/, { selector: 'p' })).toBeDefined()
  })
})

it('无文件时可加载自造示例、核对并下载，导航保持精简（不含已归档工坊入口）', async () => {
  await renderReady()
  expect(screen.queryByRole('link', { name: '装备工坊' })).toBeNull()
  expect(screen.getByRole('link', { name: 'PoE2 Tools 首页' }).getAttribute('href')).toBe('/')
  const blobs = interceptDownloads()
  fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
  await openComparison()
  await screen.findByRole('button', { name: pickName('example-1.build') })
  fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
  expect(blobs).toHaveLength(1)
  expect(blobs[0]?.type).toBe('application/zip')
})

it('一级标题属于主内容区域', async () => {
  await renderReady()
  expect(within(screen.getByRole('main')).getByRole('heading', { level: 1 }).textContent).toBe(
    'PoE2 构筑汉化',
  )
})

// —— M2：构筑页骨架与状态（spec §4.2 白名单、§6.4.1、§6.4.2、§6.7）——
const frames = () => document.querySelectorAll('.pt-frame')
const forges = () => document.querySelectorAll('.pt-forge-btn')
const failingDict = () => {
  const good = fakeDictFetch(miniBundle)
  return async (url: string) =>
    url.includes('/stats.json') ? { ok: false, status: 404, json: async () => null } : good(url)
}

describe('构筑页骨架（M2）', () => {
  it('宽屏：结果区提供下载、选项和添加文件，只有一个文件输入', async () => {
    mockMatchMedia(false)
    await renderReady()
    upload('rich.build', rich)
    await screen.findByRole('heading', { name: '处理结果' })
    expect(screen.getAllByLabelText('选择 .build 文件')).toHaveLength(1)
    expect(screen.getByText('添加文件')).toBeDefined()
    const exports = within(screen.getByRole('region', { name: '导出构筑' }))
    expect(exports.getByRole('button', { name: '下载中文文件' }).className).toContain(
      'pt-forge-btn',
    )
    expect(exports.getByText('导出选项').closest('details')?.open).toBe(false)
    expect(exports.getByText('下载后怎么使用？')).toBeDefined()
    expect(document.querySelectorAll('.pt-frame .pt-frame')).toHaveLength(0)
  })

  it('宽屏已导入：默认结果列表，唯一主下载操作', async () => {
    mockMatchMedia(false)
    await renderReady()
    upload('rich.build', rich)
    await screen.findByRole('heading', { name: '处理结果' })
    expect(frames()).toHaveLength(0)
    expect(document.querySelector('.delivery__groups')).not.toBeNull()
    expect(forges()).toHaveLength(1)
    expect(forges()[0]?.getAttribute('aria-label')).toBe('下载中文文件')
  })

  it('≤1099px 已导入：只剩主区一扇框（spec §4.2、§6.7）', async () => {
    mockMatchMedia(true)
    await renderReady()
    upload('rich.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('rich.build') })
    expect(frames()).toHaveLength(1)
    expect(forges()).toHaveLength(1)
  })

  it('窄屏：导入文件保留独立语义区域，不嵌套工作面板', async () => {
    mockMatchMedia(true)
    await renderReady()
    upload('rich.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('rich.build') })
    expect(document.querySelector('.pt-frame--side')).toBeNull()
    expect(document.querySelector('#app-side > .app__side-inner')).not.toBeNull()
    expect(screen.getByRole('complementary', { name: '导入文件' })).toBeDefined()
  })

  it('断点跨越时侧栏都是 L0 面板，文件列表保持', async () => {
    const media = mockMatchMedia(false)
    await renderReady()
    upload('rich.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('rich.build') })
    expect(document.querySelector('.pt-frame--side')).toBeNull()
    act(() => media.set(true))
    expect(document.querySelector('.pt-frame--side')).toBeNull()
    expect(document.querySelector('#app-side > .app__side-inner')).not.toBeNull()
    expect(inFileList().getByRole('button', { name: pickName('rich.build') })).toBeDefined()
  })

  it('侧栏不写词典版本与重复未命中说明（B14）', async () => {
    mockMatchMedia(false)
    await renderReady()
    upload('rich.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('rich.build') })
    const side = screen.getByRole('complementary', { name: '导入文件' })
    expect(side.querySelector('.app__side-note')).toBeNull()
    expect(within(side).queryByText(/^词典 /)).toBeNull()
  })

  it('词典状态条：pt-dictbar 常驻 role=status，就绪时圆点、“词典就绪”与版本号', async () => {
    await renderReady()
    const bar = screen.getByText('词典就绪').closest('[role="status"]') as HTMLElement
    expect(bar.className).toBe('pt-dictbar app__dictbar')
    expect(bar.querySelector('.pt-dictbar__dot')?.getAttribute('aria-hidden')).toBe('true')
    expect(bar.querySelector('b')?.textContent).toBe('zh-CN 0.0.0（测试联盟）')
  })

  it('空态：一扇 hero 框，标题栏“导入 .build”，唯一的 pt-forge-btn 是“选择 .build 文件”', async () => {
    await renderReady()
    expect(frames()).toHaveLength(1)
    const frame = frames()[0] as HTMLElement
    expect(frame.className).toBe('pt-frame pt-frame--hero app__empty')
    expect(frame.querySelector('.pt-titlebar__title')?.textContent).toBe('导入 .build')
    expect(forges()).toHaveLength(1)
    expect(forges()[0]?.tagName).toBe('LABEL')
    expect(forges()[0]?.getAttribute('for')).toBe('file-input')
    expect(screen.queryByText(/^词典 /)).toBeNull()
  })

  it('词典失败且没有文件：ErrorCard 在框外，下面一扇只有拖放区的“导入 .build”框，没有 pt-forge-btn', async () => {
    render(<App fetchImpl={failingDict()} />)
    await screen.findByText('词典加载失败')
    // ErrorCard 在框外，标题仍是 h2
    const card = screen
      .getByRole('heading', { level: 2, name: '词典没能加载' })
      .closest('.pt-panel') as HTMLElement
    expect(card.className).toBe('pt-panel pt-panel--card app__error')
    expect(card.closest('.pt-frame')).toBeNull()
    expect(within(card).getByRole('button', { name: '重新加载词典' }).className).toBe('pt-btn')
    // 390 宽不把句末“网络连接”拆开（spec §6.7 R15）；不写“重试一次通常就好”这类安慰句（ui-copy 4，B4-11）
    const hint = card.querySelector('.app__error-hint') as HTMLElement
    expect(hint.textContent).toBe('无法加载词典，请重试或检查网络连接。')
    expect([...hint.querySelectorAll('.nw')].map((node) => node.textContent)).toEqual(['网络连接'])
    expect(frames()).toHaveLength(1)
    const frame = frames()[0] as HTMLElement
    expect(frame.className).toBe('pt-frame pt-frame--hero app__import')
    expect(frame.querySelector('.pt-titlebar__title')?.textContent).toBe('导入 .build')
    expect(within(frame).getByText('选择 .build 文件').className).toBe('pt-btn')
    expect(frame.querySelector('.app__drop-trust')?.textContent).toBe(
      '文件只在你的浏览器里解析，不会上传到任何服务器',
    )
    expect(within(frame).queryByRole('button', { name: '试用示例构筑' })).toBeNull()
    expect(forges()).toHaveLength(0)
    expect(screen.getByRole('button', { name: '重试加载词典' }).className).toBe(
      'pt-btn pt-btn--quiet pt-btn--xs',
    )
  })

  it('词典失败且有文件：主区错误与输入文件同时保留', async () => {
    mockMatchMedia(false)
    render(<App fetchImpl={failingDict()} />)
    await screen.findByText('词典加载失败')
    upload('rich.build', rich)
    await screen.findByText('rich.build', { selector: '.delivery__filename' })
    expect(
      within(screen.getByRole('main')).getByRole('heading', { name: '词典没能加载' }),
    ).toBeDefined()
    expect(screen.getByRole('button', { name: '移除 rich.build' })).toBeDefined()
    expect(frames()).toHaveLength(0)
  })

  it('解析失败：结果行给出文件名与错误详情，保留移除动作', async () => {
    await renderReady()
    upload('bad.build', 'not json')
    await screen.findByText('bad.build', { selector: '.delivery__filename' })
    expect(screen.getByText('解析失败')).toBeDefined()
    const detail = screen.getByText('查看解析错误').closest('details')
    expect(detail?.textContent).toContain('JSON')
    expect(screen.getByRole('button', { name: '移除 bad.build' })).toBeDefined()
    expect(
      (screen.getByRole('button', { name: '下载中文文件' }) as HTMLButtonElement).disabled,
    ).toBe(true)
    expect(frames()).toHaveLength(0)
  })

  it('有文件在等词典：结果列表保留输入，暂不提供核对', async () => {
    render(<App fetchImpl={() => new Promise(() => {})} />)
    upload('rich.build', rich)
    await screen.findByText('rich.build', { selector: '.delivery__filename' })
    expect(screen.getByText('等待词典就绪…')).toBeDefined()
    expect(screen.queryByRole('button', { name: /^查看待核对 / })).toBeNull()
    expect(frames()).toHaveLength(0)
  })
})

// 契约 §2.4：M2 结束时构筑页组件不再使用改版前的类名（外观全部来自 ui-theme 与 app__* 页面类）
const OLD_CLASS =
  /^(card|tip|chip|seg|badge|preview|preview-toolbar|preview-controls|preview-columns|build-header|review-summary|section-nav|review-next|sec|errorcard|toast|toast-live|filelist|dropzone|paste|rail-h|batch-download|download-help|empty|example-action|options|export-settings|opt|cta|button|hint|muted)(__[\w-]+|--[\w-]+)?$/
function oldClasses(): string[] {
  const found = new Set<string>()
  for (const node of document.querySelectorAll('[class]')) {
    for (const name of node.classList) if (OLD_CLASS.test(name)) found.add(name)
  }
  return [...found]
}

it('构筑页各状态都不再使用改版前的类名', async () => {
  mockMatchMedia(false)
  await renderReady()
  expect(oldClasses()).toEqual([])
  upload('rich.build', rich)
  await openComparison()
  await screen.findByRole('button', { name: pickName('rich.build') })
  expect(oldClasses()).toEqual([])
  enterReview()
  expect(oldClasses()).toEqual([])
  fireEvent.click(screen.getByRole('radio', { name: '译文' }))
  expect(oldClasses()).toEqual([])
  for (const name of ['技能', '天赋']) {
    fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }))
    expect(oldClasses()).toEqual([])
  }
  upload('bad.build', 'not json')
  fireEvent.click(await screen.findByRole('button', { name: pickName('bad.build') }))
  expect(oldClasses()).toEqual([])
  cleanup()
  render(<App fetchImpl={failingDict()} />)
  await screen.findByText('词典加载失败')
  expect(oldClasses()).toEqual([])
})

describe('阶段看板（第一期）', () => {
  it('调整阶段顺序后，看板与逐项核对往返保留顺序，下载内容不变', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
    await openComparison()
    await screen.findByRole('button', { name: '逐项核对 终局' })
    const labels = () =>
      [...document.querySelectorAll('.stageboard__stage-name')].map((head) => head.textContent)
    expect(labels()).toEqual(['1–30 级', '31–60 级', '终局'])
    const orderNote = screen.getByText('阶段按天赋点数排列，可调整顺序。')
    expect(orderNote.closest('details')).toBeNull()
    fireEvent.click(screen.getByText('调整阶段顺序'))
    fireEvent.click(screen.getByRole('button', { name: '将终局上移' }))
    expect(labels()).toEqual(['1–30 级', '终局', '31–60 级'])
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '将终局上移' }))
    expect(screen.getByText('阶段按你调整的顺序排列。')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: '逐项核对 终局' }))
    fireEvent.click(screen.getByRole('button', { name: '返回阶段对照' }))
    expect(labels()).toEqual(['1–30 级', '终局', '31–60 级'])
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    const { unzipSync } = await import('fflate')
    const contents = unzipSync(new Uint8Array(await (blobs[0] as Blob).arrayBuffer()))
    expect(Object.keys(contents)).toEqual(['example-1.build', 'example-3.build', 'example-2.build'])
    fireEvent.click(screen.getByText('调整阶段顺序'))
    fireEvent.click(screen.getByRole('button', { name: '恢复建议顺序' }))
    expect(labels()).toEqual(['1–30 级', '31–60 级', '终局'])
    expect(document.activeElement).toBe(screen.getByText('调整阶段顺序'))
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    const restored = unzipSync(new Uint8Array(await (blobs[1] as Blob).arrayBuffer()))
    for (const [name, bytes] of Object.entries(contents)) expect(restored[name]).toEqual(bytes)
  })
  it('试用示例：三份文件归为一个构筑，进入比较后默认角色配装盘、切表显示三列看板，下载得到 zip', async () => {
    mockMatchMedia(false)
    await renderReady()
    const blobs = interceptDownloads()
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
    await openComparison()
    await screen.findByRole('heading', { name: '示例构筑（自造）' })
    expect(document.querySelector('.paperdoll')).not.toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    expect(screen.getAllByRole('columnheader')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(blobs[0]?.type).toBe('application/zip')
    expect(await screen.findByText(/共 3 个阶段/, { selector: 'p' })).toBeDefined()
  })

  it('逐项核对进入单阶段预览，返回阶段对照回到看板', async () => {
    await renderReady()
    upload('rich.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('rich.build') })
    expect(screen.queryByRole('tab', { name: /^装备/ })).toBeNull()
    enterReview()
    expect(screen.getByRole('tab', { name: /^装备/ })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: '返回阶段对照' }))
    expect(screen.getByRole('region', { name: '阶段时间轴' })).toBeDefined()
  })

  // 看板与逐项核对互换时整块卸载：不接住焦点就掉回 <body>，键盘与读屏用户在新主动线中途丢位置
  it('逐项核对与返回阶段对照都交接焦点：进入落在构筑标题，返回落回原来的逐项核对按钮', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
    await openComparison()
    await screen.findByRole('heading', { name: '示例构筑（自造）' })
    fireEvent.click(screen.getByRole('button', { name: '逐项核对 1–30 级' }))
    expect(document.activeElement).toBe(document.getElementById('build-title'))
    fireEvent.click(screen.getByRole('button', { name: '返回阶段对照' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '逐项核对 1–30 级' }))
  })

  it('两套攻略分成两个构筑，可切换', async () => {
    await renderReady()
    upload('a.build', JSON.stringify({ name: 'Act 1 - Alpha', link: 'https://example.invalid/a' }))
    await openComparison()
    await screen.findByRole('heading', { name: 'Act 1 - Alpha' })
    upload('b.build', JSON.stringify({ name: 'Act 1 - Beta', link: 'https://example.invalid/b' }))
    await screen.findByRole('button', { name: pickName('b.build') })
    const group = screen.getByRole('radiogroup', { name: '切换构筑' })
    fireEvent.click(within(group).getByLabelText('Act 1 - Beta'))
    expect(screen.getByRole('heading', { name: 'Act 1 - Beta' })).toBeDefined()
  })

  // 看板按构筑重挂，“切换构筑”单选组随之卸载：不接住焦点就掉回 <body>，方向键再按无效
  it('切换构筑后焦点落在新的选中项上', async () => {
    await renderReady()
    upload('a.build', JSON.stringify({ name: 'Act 1 - Alpha', link: 'https://example.invalid/a' }))
    await openComparison()
    await screen.findByRole('heading', { name: 'Act 1 - Alpha' })
    upload('b.build', JSON.stringify({ name: 'Act 1 - Beta', link: 'https://example.invalid/b' }))
    await screen.findByRole('button', { name: pickName('b.build') })
    const before = within(screen.getByRole('radiogroup', { name: '切换构筑' })).getByLabelText(
      'Act 1 - Alpha',
    )
    before.focus()
    // 键盘方向键在浏览器里等于选中下一项并触发 change
    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: '切换构筑' })).getByLabelText('Act 1 - Beta'),
    )
    expect(screen.getByRole('heading', { name: 'Act 1 - Beta' })).toBeDefined()
    const after = within(screen.getByRole('radiogroup', { name: '切换构筑' })).getByLabelText(
      'Act 1 - Beta',
    )
    expect(before.isConnected).toBe(false)
    expect(document.activeElement).toBe(after)
    expect((after as HTMLInputElement).checked).toBe(true)
  })

  it('解析失败的阶段不进看板，侧栏照常提示', async () => {
    await renderReady()
    upload('ok.build', JSON.stringify({ name: 'Act 1 - G', link: 'https://example.invalid/g' }))
    await openComparison()
    await screen.findByRole('heading', { name: 'Act 1 - G' })
    upload('bad.build', '{ not json')
    await screen.findByRole('button', { name: pickName('bad.build') })
    fireEvent.click(screen.getByRole('button', { name: pickName('ok.build') }))
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)
    expect(screen.getByText('1 份解析失败，不会导出')).toBeDefined()
  })

  it('已导入时全页只有一扇金属框（侧栏是 L0 面板）', async () => {
    mockMatchMedia(false)
    await renderReady()
    upload('rich.build', rich)
    await openComparison()
    await screen.findByRole('button', { name: pickName('rich.build') })
    expect(frames()).toHaveLength(1)
    expect(document.querySelector('.pt-frame--side')).toBeNull()
    expect(document.querySelector('#app-side .app__side-inner')).not.toBeNull()
  })

  // 修订 1（侧栏让位）：看板同时展示多个阶段，侧栏文件降为紧凑行，没有单选语义
  it('看板显示多个阶段时文件清单不误标单份选中，导出说明阶段范围', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
    await openComparison()
    await screen.findByRole('heading', { name: '示例构筑（自造）' })
    // B4-15 起左列按构筑分组：看板多阶段时只标当前构筑组，不标单份文件
    const list = screen.getByRole('list', { name: '已导入文件' })
    expect(list.className).toBe('app__groups')
    expect(list.querySelector('.app__group[data-current="true"]')).not.toBeNull()
    expect(list.querySelector('[aria-current]')).toBeNull()
    expect(screen.getByText('当前构筑 · 3 个阶段')).toBeDefined()
    // 逐项核对是单文件视图：恢复当前项标记
    fireEvent.click(screen.getByRole('button', { name: '逐项核对 1–30 级' }))
    expect(list.className).toBe('app__groups')
    expect(
      within(list)
        .getByRole('button', { name: pickName('example-1.build') })
        .getAttribute('aria-current'),
    ).toBe('true')
  })

  // 紧凑行不是死控件：点同一构筑的另一份进入它的逐项核对，焦点交给构筑标题
  it('看板多阶段时点侧栏紧凑行进入该阶段的逐项核对', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
    await openComparison()
    await screen.findByRole('heading', { name: '示例构筑（自造）' })
    const pick = inFileList().getByRole('button', { name: pickName('example-3.build') })
    expect(pick.getAttribute('title')).toMatch(/^逐项核对 /)
    fireEvent.click(pick)
    expect(screen.getByRole('button', { name: '返回阶段对照' })).toBeDefined()
    expect(document.activeElement).toBe(document.getElementById('build-title'))
    expect(
      inFileList()
        .getByRole('button', { name: pickName('example-3.build') })
        .getAttribute('aria-current'),
    ).toBe('true')
    // 返回看板落回终局一列的“逐项核对”
    fireEvent.click(screen.getByRole('button', { name: '返回阶段对照' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '逐项核对 终局' }))
  })

  it('在逐项核对时移除全部文件，再次导入回到处理结果', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
    await openComparison()
    await screen.findByRole('heading', { name: '示例构筑（自造）' })
    fireEvent.click(screen.getByRole('button', { name: '逐项核对 1–30 级' }))
    expect(screen.queryByRole('region', { name: '阶段对照表' })).toBeNull()
    for (const n of [1, 2, 3]) {
      fireEvent.click(inFileList().getByRole('button', { name: `移除 example-${n}.build` }))
    }
    fireEvent.click(await screen.findByRole('button', { name: '试用示例构筑' }))
    await screen.findByRole('heading', { name: '处理结果' })
    expect(screen.queryByRole('region', { name: '阶段对照表' })).toBeNull()
    expect(document.querySelector('.delivery__groups')).not.toBeNull()
  })
})

// 第四批复盘修复：看板右栏的“查看实际导出内容”与 ZIP 一一对应，“下载全部”按阶段顺序，重试后焦点有落点
describe('导出栏反映全部导出（B4-02、B4-03、B4-06、B4-14）', () => {
  // 乱序导入：终局、1–30 级、31–60 级；看板按天赋点数排回 1–30、31–60、终局
  function uploadExampleShuffled() {
    const [a, b, c] = EXAMPLE_SERIES as [
      { name: string; text: string },
      { name: string; text: string },
      { name: string; text: string },
    ]
    fireEvent.change(screen.getByLabelText('选择 .build 文件'), {
      target: {
        files: [c, a, b].map(
          (item) => new File([item.text], item.name, { type: 'application/json' }),
        ),
      },
    })
  }
  const exportPanel = () => within(screen.getByRole('region', { name: '导出构筑' }))
  const outputText = () =>
    (exportPanel().getByRole('textbox', { name: '下载文件内容' }) as HTMLTextAreaElement).value

  it('看板多阶段：写明共几份、当前第几份，默认第一阶段，可切换，内容与 ZIP 同名条目逐字节一致', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    uploadExampleShuffled()
    await openComparison()
    await screen.findByRole('button', { name: '逐项核对 终局' })
    const panel = exportPanel()
    fireEvent.click(panel.getByText('查看实际导出内容'))
    expect(panel.getByText('共 3 份，当前显示第 1 份')).toBeDefined()
    const picker = panel.getByRole('combobox', {
      name: '选择要查看的导出文件',
    }) as HTMLSelectElement
    expect([...picker.options].map((option) => option.textContent)).toEqual([
      '1–30 级 · example-1.build',
      '31–60 级 · example-2.build',
      '终局 · example-3.build',
    ])
    fireEvent.click(panel.getByRole('button', { name: '下载中文文件' }))
    const { unzipSync, strFromU8 } = await import('fflate')
    const zip = unzipSync(new Uint8Array(await (blobs[0] as Blob).arrayBuffer()))
    expect(Object.keys(zip)).toEqual(['example-1.build', 'example-2.build', 'example-3.build'])
    for (const [index, name] of Object.keys(zip).entries()) {
      fireEvent.change(picker, { target: { value: picker.options[index]?.value } })
      expect(panel.getByText(`共 3 份，当前显示第 ${index + 1} 份`)).toBeDefined()
      expect(panel.getByText(name, { selector: '.app__output-name' })).toBeDefined()
      expect(outputText()).toBe(strFromU8(zip[name] as Uint8Array))
    }
  })

  it('从逐项核对返回看板后，右栏仍显示第一阶段，不跟着刚核对的那份变', async () => {
    await renderReady()
    uploadExampleShuffled()
    await openComparison()
    await screen.findByRole('button', { name: '逐项核对 终局' })
    fireEvent.click(screen.getByRole('button', { name: '逐项核对 终局' }))
    fireEvent.click(screen.getByRole('button', { name: '返回阶段对照' }))
    const panel = exportPanel()
    fireEvent.click(panel.getByText('查看实际导出内容'))
    expect(panel.getByText('共 3 份，当前显示第 1 份')).toBeDefined()
    expect(panel.getByText('example-1.build', { selector: '.app__output-name' })).toBeDefined()
  })

  it('“下载全部”ZIP 按阶段顺序排列，与“下载当前构筑”一致', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    uploadExampleShuffled()
    await openComparison()
    await screen.findByRole('button', { name: '逐项核对 终局' })
    fireEvent.change(screen.getByLabelText('下载范围'), { target: { value: 'all' } })
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    const { unzipSync } = await import('fflate')
    const zip = unzipSync(new Uint8Array(await (blobs[0] as Blob).arrayBuffer()))
    expect(Object.keys(zip)).toEqual(['example-1.build', 'example-2.build', 'example-3.build'])
  })

  it('词典失败时已有文件：导出栏说明词典未就绪；重试成功后焦点交给主区标题', async () => {
    let attempt = 0
    const good = fakeDictFetch(miniBundle)
    render(
      <App
        fetchImpl={async (url) => {
          attempt += 1
          if (attempt <= 7 && url.includes('/stats.json'))
            return { ok: false, status: 404, json: async () => null }
          return good(url)
        }}
      />,
    )
    await screen.findByText('词典加载失败')
    upload('rich.build', rich)
    await screen.findByText('rich.build', { selector: '.delivery__filename' })
    expect(exportPanel().queryByText('请先选择可翻译的文件')).toBeNull()
    expect(exportPanel().getByText('词典未加载，暂时不能导出。文件已保留。')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: '重新加载词典' }))
    await screen.findByText('词典就绪')
    await waitFor(() => expect(document.activeElement?.id).toBe('delivery-title'))
  })

  it('词典失败且没有文件：重试成功后焦点交给空态标题', async () => {
    let attempt = 0
    const good = fakeDictFetch(miniBundle)
    render(
      <App
        fetchImpl={async (url) => {
          attempt += 1
          if (attempt <= 7 && url.includes('/stats.json'))
            return { ok: false, status: 404, json: async () => null }
          return good(url)
        }}
      />,
    )
    await screen.findByText('词典加载失败')
    fireEvent.click(screen.getByRole('button', { name: '重试加载词典' }))
    await screen.findByText('词典就绪')
    await waitFor(() => expect(document.activeElement?.id).toBe('empty-hero'))
  })
})

// B4-15：左列“构筑 → 阶段”分组，组序与组内顺序与看板一致；移除后焦点按显示顺序交给相邻文件
describe('左列按构筑分组（B4-15）', () => {
  const picksIn = (list: HTMLElement) =>
    within(list)
      .getAllByRole('button')
      .filter((button) => button.className === 'pt-file__pick')
      .map((button) => button.getAttribute('aria-label'))

  async function importMixed() {
    const [a, b, c] = EXAMPLE_SERIES as [
      { name: string; text: string },
      { name: string; text: string },
      { name: string; text: string },
    ]
    fireEvent.change(screen.getByLabelText('选择 .build 文件'), {
      target: {
        files: [
          new File([c.text], c.name),
          new File(['{ not json'], 'bad.build'),
          new File([rich], 'rich.build'),
          new File([a.text], a.name),
          new File([b.text], b.name),
        ],
      },
    })
    await openComparison()
    await screen.findByRole('button', { name: '逐项核对 终局' })
  }

  it('多阶段构筑组内按阶段顺序，单文件构筑自成一组，解析失败的文件排在最后', async () => {
    await renderReady()
    await importMixed()
    const all = screen.getByRole('list', { name: '已导入文件' })
    expect(all.className).toBe('app__groups')
    const groups = [...all.querySelectorAll(':scope > .app__group')]
    expect(groups.map((group) => group.querySelector('.app__group-title')?.textContent)).toEqual([
      '示例构筑（自造）',
      'Synthetic Rich - 0.5.5',
      '无法解析',
    ])
    expect(picksIn(screen.getByRole('list', { name: '示例构筑（自造） 3 个阶段' }))).toEqual([
      '1–30 级 - 示例构筑（自造），example-1.build',
      '31–60 级 - 示例构筑（自造），example-2.build',
      '终局 - 示例构筑（自造），example-3.build',
    ])
    expect(picksIn(screen.getByRole('list', { name: 'Synthetic Rich - 0.5.5 1 个文件' }))).toEqual([
      'Synthetic Rich - 0.5.5，rich.build',
    ])
    expect(picksIn(screen.getByRole('list', { name: '无法解析 1 个文件 · 不导出' }))).toEqual([
      'bad.build',
    ])
    // 看板展示示例构筑：组被标为当前，文件不标单份选中
    expect(all.querySelector('[aria-current]')).toBeNull()
    expect(
      all.querySelector('.app__group[data-current="true"] .app__group-title')?.textContent,
    ).toBe('示例构筑（自造）')
    // 手动调序后左列跟着看板改顺序，焦点留在调序按钮
    fireEvent.click(screen.getByText('调整阶段顺序'))
    fireEvent.click(screen.getByRole('button', { name: '将终局上移' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '将终局上移' }))
    expect(picksIn(screen.getByRole('list', { name: '示例构筑（自造） 3 个阶段' }))).toEqual([
      '1–30 级 - 示例构筑（自造），example-1.build',
      '终局 - 示例构筑（自造），example-3.build',
      '31–60 级 - 示例构筑（自造），example-2.build',
    ])
  })

  it('移除文件后焦点按左列显示顺序交给相邻文件', async () => {
    await renderReady()
    await importMixed()
    // 导入顺序是 终局、bad、rich、1–30、31–60；左列顺序是 1–30、31–60、终局、rich、bad
    fireEvent.click(inFileList().getByRole('button', { name: '移除 example-2.build' }))
    await waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe(
        '终局 - 示例构筑（自造），example-3.build',
      ),
    )
  })

  it('B8 切服、逐项核对返回保留阶段/槽位/视图；同名文件返回聚焦原按钮', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
    await openComparison()
    await screen.findByRole('button', { name: '逐项核对 1–30 级' })

    // 1. 配装盘选中第一阶段 + 腰带 → 切台服繁体后仍停在第一阶段 + 腰带
    const timeline = screen.getByRole('region', { name: '阶段时间轴' })
    fireEvent.click(within(timeline).getByRole('button', { name: /^1–30 级/ }))
    fireEvent.click(document.querySelector('[data-slot-id="Belt1#0"]') as HTMLButtonElement)
    fireEvent.click(screen.getByRole('radio', { name: '繁体中文（台服）' }))
    await screen.findByText(/zh-TW/)
    expect(
      within(screen.getByRole('region', { name: '阶段时间轴' }))
        .getByRole('button', { name: /^1–30 级/ })
        .getAttribute('aria-pressed'),
    ).toBe('true')
    expect(document.querySelector('[data-slot-id="Belt1#0"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    )

    // 2. 切到全局阶段表并展开格子详情 → 切回简体中文，仍留在全局阶段表且原展开格保持展开；进入逐项核对返回，也保留展开格（R2-#8）
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    fireEvent.click(screen.getByRole('button', { name: /^1–30 级 · 主手/ }))
    expect(document.getElementById('stage-detail')).not.toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: '简体中文（国服）' }))
    await screen.findByText(/zh-CN/)
    expect((screen.getByRole('radio', { name: '全局阶段表' }) as HTMLInputElement).checked).toBe(
      true,
    )
    expect(document.getElementById('stage-detail')).not.toBeNull()
    expect(
      screen.getByRole('button', { name: /^1–30 级 · 主手/ }).getAttribute('aria-expanded'),
    ).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: '逐项核对 1–30 级' }))
    fireEvent.click(screen.getByRole('button', { name: '返回阶段对照' }))
    expect((screen.getByRole('radio', { name: '全局阶段表' }) as HTMLInputElement).checked).toBe(
      true,
    )
    expect(document.getElementById('stage-detail')).not.toBeNull()
    expect(
      screen.getByRole('button', { name: /^1–30 级 · 主手/ }).getAttribute('aria-expanded'),
    ).toBe('true')
    // R3-#5：恢复详情后按「收起详情」，焦点回到触发格按钮而非掉回 BODY
    const reopenCell = screen.getByRole('button', { name: /^1–30 级 · 主手/ })
    fireEvent.click(screen.getByRole('button', { name: '收起详情' }))
    expect(document.activeElement).toBe(reopenCell)

    // R3-#1：单文件区间表展开 A 的头盔，再追加同构筑 B 文件后，原格仍映射到 A 且「在配装盘查看」落回 A（绝不跳去 B）
    cleanup()
    await renderReady()
    const fileA = JSON.stringify({
      name: 'A - Audit',
      author: 'Synthetic',
      passives: ['strength16'],
      inventory_slots: [
        { inventory_id: 'Helm1', slot_x: 0, level_interval: [1, 20], additional_text: 'Ruby Ring' },
        {
          inventory_id: 'Boots1',
          slot_x: 0,
          level_interval: [21, 100],
          additional_text: 'Ruby Ring',
        },
      ],
    })
    const fileB = JSON.stringify({
      name: 'B - Audit',
      author: 'Synthetic',
      passives: ['strength16', 'strength16'],
      inventory_slots: [{ inventory_id: 'Weapon1', slot_x: 0, additional_text: 'Pyrophyte Staff' }],
    })
    fireEvent.change(screen.getByLabelText('选择 .build 文件'), {
      target: { files: [new File([fileA], 'a.build')] },
    })
    await openComparison()
    fireEvent.click(screen.getByRole('radio', { name: '全局阶段表' }))
    fireEvent.click(screen.getByRole('button', { name: /^1–20 级 · 头盔/ }))
    expect(document.getElementById('stage-detail')).not.toBeNull()
    // 追加同构筑文件 B
    fireEvent.change(screen.getByLabelText('选择 .build 文件'), {
      target: { files: [new File([fileB], 'b.build')] },
    })
    await screen.findByRole('button', { name: '逐项核对 B' })
    expect(document.querySelectorAll('button.stageboard__cell[aria-expanded="true"]')).toHaveLength(
      1,
    )
    fireEvent.click(screen.getByRole('button', { name: '在配装盘查看' }))
    expect(
      within(screen.getByRole('region', { name: '阶段时间轴' }))
        .getByRole('button', { name: /^A/ })
        .getAttribute('aria-pressed'),
    ).toBe('true')
    expect(document.querySelector('[data-slot-id="Helm1#0"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    )

    // 3. 同名阶段文件：从第二个「逐项核对 Same」返回时，焦点必须精准回到第二个按钮
    cleanup()
    await renderReady()
    const dupA = JSON.stringify({
      name: 'Same - Audit',
      link: 'https://example.invalid/same',
      passives: ['strength16'],
    })
    const dupB = JSON.stringify({
      name: 'Same - Audit',
      link: 'https://example.invalid/same',
      passives: ['strength16', 'strength16'],
    })
    fireEvent.change(screen.getByLabelText('选择 .build 文件'), {
      target: { files: [new File([dupA], 'same-1.build'), new File([dupB], 'same-2.build')] },
    })
    await openComparison()
    const reviewBtns = await screen.findAllByRole('button', { name: '逐项核对 Same' })
    expect(reviewBtns).toHaveLength(2)
    const secondFileId = (reviewBtns[1] as HTMLButtonElement).dataset.reviewFileId
    expect(secondFileId).toBeDefined()
    fireEvent.click(reviewBtns[1] as HTMLButtonElement)
    fireEvent.click(screen.getByRole('button', { name: '返回阶段对照' }))
    await waitFor(() => {
      expect((document.activeElement as HTMLElement | null)?.dataset.reviewFileId).toBe(
        secondFileId,
      )
    })
  })
})
