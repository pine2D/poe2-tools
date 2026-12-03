import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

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

function ensureAddDrawer() {
  if (screen.queryByLabelText('选择 .build 文件') !== null) return
  fireEvent.click(screen.getByRole('button', { name: /追加 \/ 粘贴 \.build/ }))
}

function upload(name: string, text: string) {
  ensureAddDrawer()
  fireEvent.change(screen.getByLabelText('选择 .build 文件'), {
    target: { files: [new File([text], name, { type: 'application/json' })] },
  })
}

function pasteText(text: string) {
  ensureAddDrawer()
  fireEvent.change(screen.getByLabelText('粘贴 .build 内容'), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: '添加粘贴内容' }))
}

const inFileList = () => within(screen.getByRole('list', { name: '已导入文件' }))

function openExportOptions() {
  const btn = screen.getByRole('button', { name: '导出选项' })
  if (btn.getAttribute('aria-expanded') !== 'true') fireEvent.click(btn)
}

function openOutputPreview() {
  const btn = screen.getByRole('button', { name: '查看实际导出内容' })
  if (btn.getAttribute('aria-expanded') !== 'true') fireEvent.click(btn)
}

function selectScope(name: '当前构筑' | '当前文件' | '全部构筑') {
  const group = screen.getByRole('radiogroup', { name: '下载范围' })
  fireEvent.click(within(group).getByRole('radio', { name: new RegExp(`^${name}`) }))
}

function switchTab(name: '角色配装槽位盘' | '全阶段总览表' | '文件清单与逐项核对') {
  const group = screen.getByRole('radiogroup', { name: '构筑视图' })
  fireEvent.click(within(group).getByRole('radio', { name: new RegExp(`^${name}`) }))
}

function enterReview() {
  fireEvent.click(screen.getByRole('button', { name: /^逐项核对 / }))
}

const HERO = /^英文构筑，\s*中文读懂。$/

describe('App', () => {
  it('导出栏预览随选项更新，与实际下载内容逐字一致', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    upload('rich.build', rich)
    await screen.findByRole('region', { name: '导出构筑' })
    const panel = within(screen.getByRole('region', { name: '导出构筑' }))
    openOutputPreview()
    expect(
      (panel.getByRole('textbox', { name: '下载文件内容' }) as HTMLTextAreaElement).readOnly,
    ).toBe(true)
    expect(
      (panel.getByRole('textbox', { name: '下载文件内容' }) as HTMLTextAreaElement).value,
    ).toBe(expected)
    openExportOptions()
    fireEvent.click(panel.getByLabelText('导出时保留英文原行'))
    openOutputPreview()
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
    await screen.findByRole('region', { name: '导出构筑' })
    const panel = within(screen.getByRole('region', { name: '导出构筑' }))
    openExportOptions()
    fireEvent.click(panel.getByLabelText('导出时保留英文原行'))
    vi.mocked(URL.createObjectURL).mockImplementationOnce(() => {
      throw new Error('浏览器拒绝创建下载')
    })
    fireEvent.click(panel.getByRole('button', { name: '下载中文文件' }))
    expect(panel.getByRole('alert').textContent).toContain('下载未能开始')
    expect((panel.getByLabelText('导出时保留英文原行') as HTMLInputElement).checked).toBe(true)
    fireEvent.click(panel.getByRole('button', { name: '下载中文文件' }))
    expect(panel.queryByRole('alert')).toBeNull()
    expect(await blobs[0]?.text()).toContain('149% increased Spell Damage')
  })

  it('上传文件 → 默认直出配装盘并报待核对 → 下载得到译文与 Toast 播报', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    const toastLive = document.querySelector('.app__toast-live')
    expect(toastLive).not.toBeNull()
    expect(toastLive?.textContent).toBe('')
    upload('rich.build', rich)
    await screen.findByRole('region', { name: '导出构筑' })
    const exportPanel = screen.getByRole('region', { name: '导出构筑' })
    const loadingLimit = within(exportPanel).getByText('尚未在游戏里实测加载。请保留原文件备份。')
    expect(loadingLimit.closest('details')).toBeNull()
    expect(within(exportPanel).getByRole('button', { name: /待核对 1 处/ })).toBeDefined()
    // 校验标题层级 h1 → h2 → h3 → h4 零跳级
    const levels = [...document.querySelectorAll('h1, h2, h3, h4')].map((el) =>
      Number(el.tagName[1]),
    )
    for (let i = 1; i < levels.length; i += 1) {
      expect((levels[i] ?? 0) - (levels[i - 1] ?? 0)).toBeLessThanOrEqual(1)
    }
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(blobs).toHaveLength(1)
    expect(await blobs[0]?.text()).toBe(expected)
    expect(await screen.findByText(/已开始下载 rich\.build/, { selector: 'p' })).toBeDefined()
    expect(screen.getByRole('button', { name: '下载后怎么使用？' })).toBeDefined()
    expect(document.querySelector('.app__toast-live')).toBe(toastLive)
    expect(toastLive?.textContent).toContain('已开始下载 rich.build')
  })

  it('双语选项改变输出；全部下载在多文件时给 zip', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    upload('rich.build', rich)
    await screen.findByRole('region', { name: '导出构筑' })
    openExportOptions()
    fireEvent.click(screen.getByLabelText('导出时保留英文原行'))
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(await blobs[0]?.text()).toContain('149% increased Spell Damage')
    upload('rich2.build', rich)
    await screen.findByText('2 份可下载')
    selectScope('全部构筑')
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(blobs[1]?.type).toBe('application/zip')
  })

  it('粘贴内容成为 pasted-1.build；非 JSON 显示解析失败且可移除', async () => {
    await renderReady()
    pasteText('{"name":"x","inventory_slots":[]}')
    await screen.findByRole('region', { name: '导出构筑' })
    pasteText('not json')
    expect(screen.getByText('1 份解析失败，不会导出')).toBeDefined()
    switchTab('文件清单与逐项核对')
    expect(inFileList().getByText('pasted-1.build')).toBeDefined()
    expect(inFileList().getByText('pasted-2.build')).toBeDefined()
    expect(inFileList().getByText('解析失败')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: '移除 pasted-2.build' }))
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
          if (attempt <= 7 && url.includes('/stats.json'))
            return { ok: false, status: 404, json: async () => null }
          return good(url)
        }}
      />,
    )
    await screen.findByText('词典加载失败')
    expect(screen.getByText('zh-CN/stats.json：HTTP 404')).toBeDefined()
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

  it('空态只有一块引导区；导入后直出配装盘，无侧栏挤压', async () => {
    await renderReady()
    expect(screen.getByRole('heading', { level: 2, name: HERO })).toBeDefined()
    expect(screen.queryByText('还没有文件')).toBeNull()
    expect(screen.getAllByLabelText('选择 .build 文件')).toHaveLength(1)
    upload('rich.build', rich)
    await screen.findByRole('region', { name: '导出构筑' })
    expect(screen.queryByRole('heading', { level: 2, name: HERO })).toBeNull()
    expect(document.querySelector('.paperdoll')).not.toBeNull()
    expect(document.getElementById('app-side')).toBeNull()
  })

  it('词典状态是一条礼貌播报，读屏听得到三态切换（M-1）', async () => {
    await renderReady()
    const live = screen.getByText('词典就绪').closest('[role="status"]')
    expect(live).not.toBeNull()
    expect(live?.getAttribute('aria-live')).toBe('polite')
  })

  it('导入前隐藏导出栏，导入后渲染紧凑锻铁交付条且含主下载按钮', async () => {
    await renderReady()
    expect(screen.queryByRole('button', { name: '下载中文文件' })).toBeNull()
    upload('rich.build', rich)
    const panel = await screen.findByRole('region', { name: '导出构筑' })
    expect(within(panel).getByRole('button', { name: '下载中文文件' })).toBeDefined()
    expect(panel.querySelector('#delivery-title')).not.toBeNull()
  })

  it('文件清单移除当前文件选中相邻文件，最后一份移除回到导入页', async () => {
    await renderReady()
    upload('a.build', rich)
    await screen.findByRole('region', { name: '导出构筑' })
    upload('b.build', JSON.stringify({ name: 'Next Build' }))
    await screen.findByText('2 份可下载')
    switchTab('文件清单与逐项核对')
    fireEvent.click(screen.getByRole('button', { name: '移除 a.build' }))
    expect(screen.getByRole('heading', { level: 2, name: /Next Build/ })).toBeDefined()
    expect(screen.getByRole('button', { name: '下载中文文件' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: '移除 b.build' }))
    expect(screen.getByRole('heading', { name: HERO })).toBeDefined()
  })

  it('切换预览不改变下载文件，切换文件复位阅读状态', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    upload('a.build', rich)
    await screen.findByRole('region', { name: '导出构筑' })
    enterReview()
    fireEvent.click(screen.getByRole('radio', { name: '译文' }))
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(await blobs[0]?.text()).toBe(expected)
    upload('b.build', rich)
    await screen.findByText('2 份可下载')
    fireEvent.click(screen.getByRole('button', { name: '返回角色配装盘' }))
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
    await screen.findByRole('region', { name: '导出构筑' })
    upload('bad.build', 'not json')
    expect(await screen.findByText('1 份解析失败，不会导出')).toBeDefined()
    selectScope('全部构筑')
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(blobs).toHaveLength(1)
    expect(await blobs[0]?.text()).toBe(expected)
    expect(screen.getByText(/另有 1 份失败未导出/, { selector: 'p' })).toBeDefined()
  })
})

it('无文件时可加载自造示例、直出配装盘并下载 zip，导航保持精简（不含已归档工坊入口）', async () => {
  await renderReady()
  expect(screen.queryByRole('link', { name: '装备工坊' })).toBeNull()
  expect(screen.getByRole('link', { name: 'PoE2 Tools 首页' }).getAttribute('href')).toBe('/')
  const blobs = interceptDownloads()
  fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
  await screen.findByRole('region', { name: '导出构筑' })
  expect(document.querySelector('.paperdoll')).not.toBeNull()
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

const frames = () => document.querySelectorAll('.pt-frame')
const forges = () => document.querySelectorAll('.pt-forge-btn')
const failingDict = () => {
  const good = fakeDictFetch(miniBundle)
  return async (url: string) =>
    url.includes('/stats.json') ? { ok: false, status: 404, json: async () => null } : good(url)
}

describe('构筑页骨架（锻铁展台 v4.5）', () => {
  it('宽屏导入后：唯一绯红主按钮、全宽追加粘贴抽屉、零裸 select', async () => {
    mockMatchMedia(false)
    await renderReady()
    upload('rich.build', rich)
    const exports = within(await screen.findByRole('region', { name: '导出构筑' }))
    expect(forges()).toHaveLength(1)
    expect(exports.getByRole('button', { name: '下载中文文件' }).className).toContain(
      'pt-forge-btn',
    )
    expect(exports.getByRole('button', { name: '导出选项' }).getAttribute('aria-expanded')).toBe(
      'false',
    )
    expect(exports.getByRole('button', { name: '下载后怎么使用？' })).toBeDefined()
    expect(document.querySelectorAll('select')).toHaveLength(0)
    // 展开追加/粘贴抽屉：立即可见编辑粘贴 textarea 与文件选择入口
    fireEvent.click(screen.getByRole('button', { name: '追加 / 粘贴 .build' }))
    expect(document.getElementById('build-add-drawer')).not.toBeNull()
    expect(screen.getByLabelText('粘贴 .build 内容')).toBeDefined()
    expect(screen.getAllByLabelText('选择 .build 文件')).toHaveLength(1)
    expect(document.querySelectorAll('.pt-frame .pt-frame')).toHaveLength(0)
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
    const card = screen
      .getByRole('heading', { level: 2, name: '词典没能加载' })
      .closest('.pt-panel') as HTMLElement
    expect(card.className).toBe('pt-panel pt-panel--card app__error')
    expect(card.closest('.pt-frame')).toBeNull()
    expect(within(card).getByRole('button', { name: '重新加载词典' }).className).toBe('pt-btn')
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

  it('解析失败：自动落在文件清单给出错误详情，保留移除动作并禁用下载', async () => {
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

  it('有文件在等词典：文件清单保留输入，暂不提供核对', async () => {
    render(<App fetchImpl={() => new Promise(() => {})} />)
    upload('rich.build', rich)
    await screen.findByText('rich.build', { selector: '.delivery__filename' })
    expect(screen.getByText('等待词典就绪…')).toBeDefined()
    expect(screen.queryByRole('button', { name: /^查看待核对 / })).toBeNull()
    expect(frames()).toHaveLength(0)
  })
})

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
  await screen.findByRole('region', { name: '导出构筑' })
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
  switchTab('文件清单与逐项核对')
  expect(oldClasses()).toEqual([])
  cleanup()
  render(<App fetchImpl={failingDict()} />)
  await screen.findByText('词典加载失败')
  expect(oldClasses()).toEqual([])
})

describe('阶段看板与角色配装盘', () => {
  it('调整阶段顺序后，配装盘与逐项核对往返保留顺序，下载内容不变', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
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
    fireEvent.click(screen.getByRole('button', { name: '返回角色配装盘' }))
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

  it('试用示例：三份文件归为一个构筑，默认角色配装盘、切总览表显示三列看板，下载得到 zip', async () => {
    mockMatchMedia(false)
    await renderReady()
    const blobs = interceptDownloads()
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
    await screen.findByRole('heading', { level: 2, name: /示例构筑（自造）/ })
    expect(document.querySelector('.paperdoll')).not.toBeNull()
    switchTab('全阶段总览表')
    expect(screen.getAllByRole('columnheader')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(blobs[0]?.type).toBe('application/zip')
    expect(await screen.findByText(/共 3 个阶段/, { selector: 'p' })).toBeDefined()
  })

  it('逐项核对进入单阶段预览，返回角色配装盘回到时间轴与配装盘', async () => {
    await renderReady()
    upload('rich.build', rich)
    await screen.findByRole('region', { name: '导出构筑' })
    expect(screen.queryByRole('tab', { name: /^装备/ })).toBeNull()
    enterReview()
    expect(screen.getByRole('tab', { name: /^装备/ })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: '返回角色配装盘' }))
    expect(screen.getByRole('region', { name: '阶段时间轴' })).toBeDefined()
  })

  it('逐项核对与返回都交接焦点：进入落在构筑标题，返回落回原来的逐项核对按钮', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
    await screen.findByRole('button', { name: '逐项核对 1–30 级' })
    fireEvent.click(screen.getByRole('button', { name: '逐项核对 1–30 级' }))
    expect(document.activeElement).toBe(document.getElementById('build-title'))
    fireEvent.click(screen.getByRole('button', { name: '返回角色配装盘' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '逐项核对 1–30 级' }))
  })

  it('两套攻略分成两个构筑，可切换且焦点留在新的选中项上', async () => {
    await renderReady()
    upload('a.build', JSON.stringify({ name: 'Act 1 - Alpha', link: 'https://example.invalid/a' }))
    await screen.findByRole('heading', { level: 2, name: /Act 1 - Alpha/ })
    upload('b.build', JSON.stringify({ name: 'Act 1 - Beta', link: 'https://example.invalid/b' }))
    const group = await screen.findByRole('radiogroup', { name: '切换构筑' })
    const beta = within(group).getByLabelText('Act 1 - Beta')
    fireEvent.click(beta)
    expect(screen.getByRole('heading', { level: 2, name: /Act 1 - Beta/ })).toBeDefined()
    expect((beta as HTMLInputElement).checked).toBe(true)
    expect(document.activeElement).toBe(beta)
  })

  it('解析失败的阶段不进看板，交付条与文件清单照常提示', async () => {
    await renderReady()
    upload('ok.build', JSON.stringify({ name: 'Act 1 - G', link: 'https://example.invalid/g' }))
    await screen.findByRole('heading', { level: 2, name: /Act 1 - G/ })
    upload('bad.build', '{ not json')
    expect(await screen.findByText('1 份解析失败，不会导出')).toBeDefined()
    switchTab('全阶段总览表')
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)
  })

  it('移除全部文件后回到空态，再次导入默认直出角色配装盘', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
    await screen.findByRole('region', { name: '导出构筑' })
    switchTab('文件清单与逐项核对')
    for (const n of [1, 2, 3]) {
      fireEvent.click(inFileList().getByRole('button', { name: `移除 example-${n}.build` }))
    }
    fireEvent.click(await screen.findByRole('button', { name: '试用示例构筑' }))
    await screen.findByRole('region', { name: '导出构筑' })
    expect(document.querySelector('.paperdoll')).not.toBeNull()
  })
})

describe('导出栏反映全部导出（B4-02、B4-03、B4-06、B4-14）', () => {
  function uploadExampleShuffled() {
    const [a, b, c] = EXAMPLE_SERIES as [
      { name: string; text: string },
      { name: string; text: string },
      { name: string; text: string },
    ]
    ensureAddDrawer()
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

  it('多阶段预览：写明共几份、当前第几份，采用锻铁分段切文件且内容与 ZIP 逐字节一致', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    uploadExampleShuffled()
    await screen.findByRole('button', { name: '逐项核对 终局' })
    const panel = exportPanel()
    openOutputPreview()
    expect(panel.getByText('共 3 份，当前显示第 1 份')).toBeDefined()
    const picker = panel.getByRole('radiogroup', { name: '选择要查看的导出文件' })
    const radios = within(picker).getAllByRole('radio')
    expect(radios.map((r) => r.closest('label')?.textContent)).toEqual([
      '1–30 级 · example-1.build',
      '31–60 级 · example-2.build',
      '终局 · example-3.build',
    ])
    fireEvent.click(panel.getByRole('button', { name: '下载中文文件' }))
    const { unzipSync, strFromU8 } = await import('fflate')
    const zip = unzipSync(new Uint8Array(await (blobs[0] as Blob).arrayBuffer()))
    expect(Object.keys(zip)).toEqual(['example-1.build', 'example-2.build', 'example-3.build'])
    for (const [index, name] of Object.keys(zip).entries()) {
      fireEvent.click(radios[index] as HTMLElement)
      expect(panel.getByText(`共 3 份，当前显示第 ${index + 1} 份`)).toBeDefined()
      expect(panel.getByText(name, { selector: '.app__output-name' })).toBeDefined()
      expect(outputText()).toBe(strFromU8(zip[name] as Uint8Array))
    }
  })

  it('从逐项核对返回后，导出预览仍显示第一阶段，不跟着刚核对的那份变', async () => {
    await renderReady()
    uploadExampleShuffled()
    await screen.findByRole('button', { name: '逐项核对 终局' })
    fireEvent.click(screen.getByRole('button', { name: '逐项核对 终局' }))
    fireEvent.click(screen.getByRole('button', { name: '返回角色配装盘' }))
    const panel = exportPanel()
    openOutputPreview()
    expect(panel.getByText('共 3 份，当前显示第 1 份')).toBeDefined()
    expect(panel.getByText('example-1.build', { selector: '.app__output-name' })).toBeDefined()
  })

  it('“下载全部”ZIP 按阶段顺序排列，与“下载当前构筑”一致', async () => {
    await renderReady()
    const blobs = interceptDownloads()
    uploadExampleShuffled()
    await screen.findByRole('button', { name: '逐项核对 终局' })
    selectScope('全部构筑')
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

describe('文件分组与 B8 状态保真（B4-15 / B8）', () => {
  async function importMixed() {
    const [a, b, c] = EXAMPLE_SERIES as [
      { name: string; text: string },
      { name: string; text: string },
      { name: string; text: string },
    ]
    ensureAddDrawer()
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
    await screen.findByRole('button', { name: '逐项核对 终局' })
  }

  it('多阶段构筑组内按阶段顺序，单文件构筑自成一组，解析失败的文件排在最后，手动调序同步文件清单', async () => {
    await renderReady()
    await importMixed()
    switchTab('文件清单与逐项核对')
    const all = screen.getByRole('list', { name: '已导入文件' })
    const groupTitles = [...all.querySelectorAll('.delivery__group-title')].map(
      (node) => node.textContent,
    )
    expect(groupTitles).toEqual(['示例构筑（自造）', 'Synthetic Rich - 0.5.5', '无法解析'])
    const filenames = [...all.querySelectorAll('.delivery__filename')].map(
      (node) => node.textContent,
    )
    expect(filenames).toEqual([
      'example-1.build',
      'example-2.build',
      'example-3.build',
      'rich.build',
      'bad.build',
    ])
    // 手动调序后文件清单顺序同步变化
    switchTab('角色配装槽位盘')
    fireEvent.click(screen.getByText('调整阶段顺序'))
    fireEvent.click(screen.getByRole('button', { name: '将终局上移' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '将终局上移' }))
    switchTab('文件清单与逐项核对')
    const reordered = [...document.querySelectorAll('.delivery__filename')].map(
      (node) => node.textContent,
    )
    expect(reordered).toEqual([
      'example-1.build',
      'example-3.build',
      'example-2.build',
      'rich.build',
      'bad.build',
    ])
  })

  it('移除文件后焦点按分组显示顺序交给相邻文件', async () => {
    await renderReady()
    await importMixed()
    switchTab('文件清单与逐项核对')
    fireEvent.click(inFileList().getByRole('button', { name: '移除 example-2.build' }))
    await waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe('查看待核对 example-3.build'),
    )
  })

  it('B8 切服、逐项核对返回保留阶段/槽位/视图；同名文件返回聚焦原按钮', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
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

    // 2. 切到全阶段总览表并展开格子详情 → 切回简体中文与逐项核对返回后均保留展开格
    switchTab('全阶段总览表')
    fireEvent.click(screen.getByRole('button', { name: /^1–30 级 · 主手/ }))
    expect(document.getElementById('stage-detail')).not.toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: '简体中文（国服）' }))
    await screen.findByText(/zh-CN/)
    expect(document.querySelector('.stageboard__table')).not.toBeNull()
    expect(document.getElementById('stage-detail')).not.toBeNull()
    expect(
      screen.getByRole('button', { name: /^1–30 级 · 主手/ }).getAttribute('aria-expanded'),
    ).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: '逐项核对 1–30 级' }))
    fireEvent.click(screen.getByRole('button', { name: '返回全阶段总览表' }))
    expect(document.querySelector('.stageboard__table')).not.toBeNull()
    expect(document.getElementById('stage-detail')).not.toBeNull()
    const reopenCell = screen.getByRole('button', { name: /^1–30 级 · 主手/ })
    fireEvent.click(screen.getByRole('button', { name: '收起详情' }))
    expect(document.activeElement).toBe(reopenCell)

    // R3-#1：单文件区间表展开 A 的头盔，再追加同构筑 B 文件后，原格仍映射到 A 且「在配装盘查看」落回 A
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
    upload('a.build', fileA)
    await screen.findByRole('region', { name: '导出构筑' })
    switchTab('全阶段总览表')
    fireEvent.click(screen.getByRole('button', { name: /^1–20 级 · 头盔/ }))
    expect(document.getElementById('stage-detail')).not.toBeNull()
    upload('b.build', fileB)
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

    // 3. 同名阶段文件：从第二个「逐项核对 Same」返回时，焦点精准回到第二个按钮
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
    const reviewBtns = await screen.findAllByRole('button', { name: '逐项核对 Same' })
    expect(reviewBtns).toHaveLength(2)
    const secondFileId = (reviewBtns[1] as HTMLButtonElement).dataset.reviewFileId
    expect(secondFileId).toBeDefined()
    fireEvent.click(reviewBtns[1] as HTMLElement)
    fireEvent.click(screen.getByRole('button', { name: '返回角色配装盘' }))
    await waitFor(() => {
      expect((document.activeElement as HTMLElement | null)?.dataset.reviewFileId).toBe(
        secondFileId,
      )
    })
  })
})
