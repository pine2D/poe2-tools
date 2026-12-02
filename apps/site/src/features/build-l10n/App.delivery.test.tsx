import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { miniBundle } from '../../../../../packages/build-core/src/testing/miniDict'
import { fakeDictFetch } from '../../shared/testing/fakeDictFetch'
import { fsPathFromMetaUrl } from '../../shared/testing/fsPath'
import { App } from './App'
import { EXAMPLE_SERIES } from './example'

const rich = readFileSync(
  resolve(
    dirname(fsPathFromMetaUrl(import.meta.url)),
    '../../../../../data/fixtures/synthetic/rich.build',
  ),
  'utf8',
)
beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

async function ready(files = [new File([rich], 'rich.build')]) {
  render(<App fetchImpl={fakeDictFetch(miniBundle)} />)
  await screen.findByText('词典就绪')
  fireEvent.change(screen.getByLabelText('选择 .build 文件'), { target: { files } })
  await screen.findByRole('region', { name: '导出构筑' })
}

function selectScope(name: '当前构筑' | '当前文件' | '全部构筑') {
  const group = screen.getByRole('radiogroup', { name: '下载范围' })
  fireEvent.click(within(group).getByRole('radio', { name: new RegExp(`^${name}`) }))
}

function scopeChecked(name: '当前构筑' | '当前文件' | '全部构筑'): boolean {
  const group = screen.getByRole('radiogroup', { name: '下载范围' })
  return (within(group).getByRole('radio', { name: new RegExp(`^${name}`) }) as HTMLInputElement)
    .checked
}

function switchTab(name: '角色配装槽位盘' | '全阶段总览表' | '文件清单与逐项核对') {
  const group = screen.getByRole('radiogroup', { name: '构筑视图' })
  fireEvent.click(within(group).getByRole('radio', { name: new RegExp(`^${name}`) }))
}

describe('构筑页一体化交付与三切签工作区（DESIGN §6.2）', () => {
  it('默认直出角色配装槽位盘，无裸 select 与侧栏，导出选项默认折叠', async () => {
    await ready()
    expect(screen.getByText('1 份可下载')).toBeTruthy()
    expect(screen.getByRole('button', { name: '下载中文文件' }).hasAttribute('disabled')).toBe(
      false,
    )
    expect(document.querySelector('.paperdoll')).not.toBeNull()
    expect(document.querySelector('.stageboard__table')).toBeNull()
    expect(document.getElementById('build-title')).toBeNull()
    expect(document.getElementById('app-side')).toBeNull()
    expect(document.querySelectorAll('select')).toHaveLength(0)
    expect(screen.getByRole('button', { name: '导出选项' }).getAttribute('aria-expanded')).toBe(
      'false',
    )
  })

  it('文件清单页签内展开待核对，收起后焦点返回原入口', async () => {
    await ready()
    switchTab('文件清单与逐项核对')
    const name = '查看待核对 rich.build'
    fireEvent.click(screen.getByRole('button', { name }))
    expect(document.querySelector('.delivery__review #build-title')).toBeTruthy()
    expect(document.getElementById('review-list')?.hidden).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '收起核对' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name })))
    expect(document.getElementById('build-title')).toBeNull()
  })

  it('导出范围独立于三切签与逐项核对，切回保留选项', async () => {
    await ready(EXAMPLE_SERIES.map((item) => new File([item.text], item.name)))
    selectScope('全部构筑')
    fireEvent.click(screen.getByRole('button', { name: '导出选项' }))
    fireEvent.click(screen.getByLabelText('导出时保留英文原行'))
    expect(document.querySelector('.paperdoll')).toBeTruthy()
    switchTab('全阶段总览表')
    expect(document.querySelector('.stageboard__table')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '逐项核对 1–30 级' }))
    expect(scopeChecked('全部构筑')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '返回全阶段总览表' }))
    expect(document.querySelector('.stageboard__table')).toBeTruthy()
    expect((screen.getByLabelText('导出时保留英文原行') as HTMLInputElement).checked).toBe(true)
    expect(scopeChecked('全部构筑')).toBe(true)
  })

  it('当前文件导出不因切回角色配装盘而改成首阶段', async () => {
    await ready(EXAMPLE_SERIES.map((item) => new File([item.text], item.name)))
    switchTab('文件清单与逐项核对')
    fireEvent.click(screen.getByRole('button', { name: '查看内容 example-2.build' }))
    selectScope('当前文件')
    fireEvent.click(screen.getByRole('button', { name: '收起核对' }))
    switchTab('角色配装槽位盘')
    expect(screen.getByText('当前文件 · example-2.build')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '查看实际导出内容' }))
    expect(document.querySelector('.app__output-name')?.textContent).toBe('example-2.build')
  })

  it('部分文件失败时明确数量，成功文件仍可直接下载，失败文件不提供下载', async () => {
    await ready([new File(['{'], 'broken.build'), new File([rich], 'rich.build')])
    expect(screen.getByText('1 份可下载')).toBeTruthy()
    expect(screen.getByText('1 份解析失败，不会导出')).toBeTruthy()
    expect(screen.getByRole('button', { name: '下载中文文件' }).hasAttribute('disabled')).toBe(
      false,
    )
    switchTab('文件清单与逐项核对')
    expect(screen.getByRole('button', { name: '下载 rich.build' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '下载 broken.build' })).toBeNull()
  })

  it('全部失败时自动落在文件清单，移除后焦点落在相邻文件可用操作与上传入口', async () => {
    await ready([new File(['{'], 'a.build'), new File(['{'], 'b.build')])
    expect(document.querySelector('.delivery__groups')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '移除 a.build' }))
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: '移除 b.build' })),
    )
    fireEvent.click(screen.getByRole('button', { name: '移除 b.build' }))
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText('选择 .build 文件')),
    )
  })

  it('实际输出预览与所选范围一致（零裸 select），下载失败不丢文件和选项', async () => {
    await ready(EXAMPLE_SERIES.map((item) => new File([item.text], item.name)))
    fireEvent.click(screen.getByRole('button', { name: '导出选项' }))
    fireEvent.click(screen.getByLabelText('导出时保留英文原行'))
    selectScope('当前文件')
    fireEvent.click(screen.getByRole('button', { name: '查看实际导出内容' }))
    const panel = within(screen.getByRole('region', { name: '导出构筑' }))
    expect(panel.queryByRole('radiogroup', { name: '选择要查看的导出文件' })).toBeNull()
    expect(document.querySelectorAll('select')).toHaveLength(0)
    expect(
      (panel.getByRole('textbox', { name: '下载文件内容' }) as HTMLTextAreaElement).value,
    ).toContain('increased Spell Damage')
    Object.assign(URL, {
      createObjectURL: vi.fn(() => {
        throw new Error('blocked')
      }),
    })
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(screen.getByRole('alert').textContent).toContain('文件和设置已保留')
    expect(screen.getByText('3 份可下载')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '导出选项' }))
    expect((screen.getByLabelText('导出时保留英文原行') as HTMLInputElement).checked).toBe(true)
  })

  it('R1-#1：移除当前文件不扩大下载范围；先导坏文件再导好文件时“当前文件”立即可用', async () => {
    const blobs: Blob[] = []
    Object.assign(URL, {
      createObjectURL: vi.fn((blob: Blob) => {
        blobs.push(blob)
        return 'blob:r1'
      }),
      revokeObjectURL: vi.fn(),
    })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    const a1 = JSON.stringify({
      name: 'Stage 1 - SeriesA',
      link: 'https://example.invalid/a',
      passives: ['strength16'],
    })
    const a2 = JSON.stringify({
      name: 'Stage 2 - SeriesA',
      link: 'https://example.invalid/a',
      passives: ['strength16', 'strength16'],
    })
    const b = JSON.stringify({
      name: 'Only - SeriesB',
      link: 'https://example.invalid/b',
    })
    await ready([
      new File([a1], 'a1.build'),
      new File([a2], 'a2.build'),
      new File([b], 'b.build'),
      new File(['{ bad'], 'broken.build'),
    ])
    switchTab('文件清单与逐项核对')
    fireEvent.click(screen.getByRole('button', { name: '查看内容 b.build' }))
    selectScope('当前文件')
    expect(scopeChecked('当前文件')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '移除 b.build' }))
    // 不得回落为“全部构筑 · 2 份”并打成 ZIP，必须仍停在“当前文件”下载单文件
    expect(scopeChecked('当前文件')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '下载中文文件' }))
    expect(blobs).toHaveLength(1)
    expect(blobs[0]?.type).not.toBe('application/zip')

    // 另一入口：先导入坏文件，再追加同构筑两份好文件，“当前文件”必须可用并随时间轴切阶段同步
    cleanup()
    await ready([new File(['{ bad'], 'broken.build')])
    fireEvent.click(screen.getByRole('button', { name: /追加 \/ 粘贴 \.build/ }))
    fireEvent.change(screen.getByLabelText('选择 .build 文件'), {
      target: { files: [new File([a1], 'a1.build'), new File([a2], 'a2.build')] },
    })
    await screen.findByText('2 份可下载')
    const scopeGroup = screen.getByRole('radiogroup', { name: '下载范围' })
    const fileRadio = within(scopeGroup).getByRole('radio', {
      name: '当前文件',
    }) as HTMLInputElement
    expect(fileRadio.disabled).toBe(false)
    switchTab('角色配装槽位盘')
    fireEvent.click(
      within(screen.getByRole('region', { name: '阶段时间轴' })).getByRole('button', {
        name: /^Stage 2/,
      }),
    )
    selectScope('当前文件')
    expect(screen.getByText('当前文件 · a2.build')).toBeTruthy()
  })

  it('R1-#2：多构筑顶栏按本构筑与其他构筑拆分待核对计数，点其他构筑待核对不偷改当前导出对象', async () => {
    const buildA = JSON.stringify({
      name: 'Alpha',
      link: 'https://example.invalid/a',
      inventory_slots: [
        { inventory_id: 'Weapon1', slot_x: 0, additional_text: '1. Unknown Affix Alpha' },
      ],
    })
    const buildB = JSON.stringify({
      name: 'Beta',
      link: 'https://example.invalid/b',
      inventory_slots: [
        { inventory_id: 'Weapon1', slot_x: 0, additional_text: '1. Unknown Affix Beta' },
      ],
    })
    const buildC = JSON.stringify({
      name: 'Gamma',
      link: 'https://example.invalid/c',
      inventory_slots: [{ inventory_id: 'Weapon1', slot_x: 0, additional_text: 'Pyrophyte Staff' }],
    })
    await ready([
      new File([buildA], 'a.build'),
      new File([buildB], 'b.build'),
      new File([buildC], 'c.build'),
    ])
    const exportBar = within(screen.getByRole('region', { name: '导出构筑' }))
    expect(exportBar.getByRole('button', { name: '本构筑待核对 1 处 ↓' })).toBeTruthy()
    expect(exportBar.getByRole('button', { name: '其他构筑另有 1 处' })).toBeTruthy()
    // 切到全命中的 C，打开导出预览确认是 c.build，再点“其他构筑待核对 2 处”
    const seriesGroup = screen.getByRole('radiogroup', { name: '切换构筑' })
    fireEvent.click(within(seriesGroup).getByLabelText('Gamma'))
    expect(exportBar.getByText('本构筑无待核对')).toBeTruthy()
    fireEvent.click(exportBar.getByRole('button', { name: '查看实际导出内容' }))
    expect(document.querySelector('.app__output-name')?.textContent).toBe('c.build')
    fireEvent.click(exportBar.getByRole('button', { name: '其他构筑待核对 2 处' }))
    expect(document.getElementById('build-title')?.textContent).toContain('Alpha')
    // 导出预览仍为 c.build，绝不被待核对按钮改写成 a.build
    expect(document.querySelector('.app__output-name')?.textContent).toBe('c.build')
  })

  it('R1-#3 & #7：跨入口核对不留空白展开行、单文件核对单选态有效、装备检视卡返回聚焦原按钮', async () => {
    await ready(EXAMPLE_SERIES.map((item) => new File([item.text], item.name)))
    switchTab('文件清单与逐项核对')
    fireEvent.click(screen.getByRole('button', { name: '查看内容 example-1.build' }))
    expect(document.querySelector('.delivery__review #build-title')).not.toBeNull()
    switchTab('角色配装槽位盘')
    const inspectorBtn = document.querySelector(
      'button[data-review-source="inspector"]',
    ) as HTMLButtonElement | null
    expect(inspectorBtn).not.toBeNull()
    fireEvent.click(inspectorBtn as HTMLButtonElement)
    // 独立核对页下构筑视图单选组不得全未选中
    const tabsGroup = screen.getByRole('radiogroup', { name: '构筑视图' })
    expect(
      within(tabsGroup)
        .getAllByRole('radio')
        .some((el) => (el as HTMLInputElement).checked),
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '返回角色配装盘' }))
    // 焦点必须精准回到装备检视卡的“展开整份文件核对”，而非一屏之前的时间轴按钮
    expect((document.activeElement as HTMLElement | null)?.dataset.reviewSource).toBe('inspector')
    switchTab('文件清单与逐项核对')
    const btn1 = screen.getByRole('button', { name: '查看内容 example-1.build' })
    expect(btn1.getAttribute('aria-expanded')).toBe('true')
    const panelId = btn1.getAttribute('aria-controls')
    expect(panelId).toBeTruthy()
    const panel = document.getElementById(panelId as string)
    expect(panel?.querySelector('#build-title')).not.toBeNull()
  })

  it('R1-#4：收起再展开追加抽屉保留粘贴草稿，键盘提交后焦点回落输入框而非 BODY', async () => {
    await ready()
    fireEvent.click(screen.getByRole('button', { name: '追加 / 粘贴 .build' }))
    const draftText = JSON.stringify({ name: 'Draft Build', inventory_slots: [] })
    fireEvent.change(screen.getByLabelText('粘贴 .build 内容'), { target: { value: draftText } })
    fireEvent.click(screen.getByRole('button', { name: '收起追加面板' }))
    fireEvent.click(screen.getByRole('button', { name: '追加 / 粘贴 .build' }))
    expect((screen.getByLabelText('粘贴 .build 内容') as HTMLTextAreaElement).value).toBe(draftText)
    fireEvent.click(screen.getByRole('button', { name: '添加粘贴内容' }))
    expect(document.activeElement).toBe(screen.getByLabelText('粘贴 .build 内容'))
  })

  it('R1-#5：先发起的慢速导入晚于示例与核对完成时，不切回配装盘也不关掉已打开的核对', async () => {
    render(<App fetchImpl={fakeDictFetch(miniBundle)} />)
    await screen.findByText('词典就绪')
    let resolveSlow!: (value: string) => void
    const slowFile = new File([rich], 'slow.build', { type: 'application/json' })
    Object.defineProperty(slowFile, 'text', {
      value: () => new Promise<string>((resolve) => (resolveSlow = resolve)),
    })
    fireEvent.change(screen.getByLabelText('选择 .build 文件'), { target: { files: [slowFile] } })
    // 慢文件尚未完成时直接加载示例并进入文件清单核对第二份
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
    await screen.findByRole('region', { name: '导出构筑' })
    switchTab('文件清单与逐项核对')
    fireEvent.click(screen.getByRole('button', { name: '查看内容 example-2.build' }))
    expect(document.getElementById('build-title')).not.toBeNull()
    resolveSlow(JSON.stringify({ name: 'Late Arrival' }))
    await screen.findByText('4 份可下载')
    // 仍停留在文件清单且 example-2.build 的核对保持打开
    expect(document.querySelector('.delivery__review #build-title')).not.toBeNull()
    expect(document.querySelector('.paperdoll')).toBeNull()
  })

  it('R1-#6：批选中某份文件读取抛出 NotFoundError 时保留同批成功文件并给出 role=alert 提示', async () => {
    render(<App fetchImpl={fakeDictFetch(miniBundle)} />)
    await screen.findByText('词典就绪')
    const okFile = new File([rich], 'good.build', { type: 'application/json' })
    const brokenRead = new File(['{}'], 'vanished.build', { type: 'application/json' })
    Object.defineProperty(brokenRead, 'text', {
      value: () => Promise.reject(new DOMException('File not found', 'NotFoundError')),
    })
    fireEvent.change(screen.getByLabelText('选择 .build 文件'), {
      target: { files: [okFile, brokenRead] },
    })
    expect(await screen.findByText('1 份可下载')).toBeTruthy()
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('vanished.build')
  })

  it('R1-#8 & A4：交付条展示词缀命中统计、准确报出单文件多等级段，并在词典持续失败时诚实提示且重试交回焦点', async () => {
    await ready()
    const bar = within(screen.getByRole('region', { name: '导出构筑' }))
    expect(bar.getByText('词缀命中')).toBeTruthy()
    expect(bar.getByText('7/8')).toBeTruthy()

    // 单文件两个 level_interval 戒指：配装盘两段，交付条不得报成“1 个阶段”
    cleanup()
    const intervalBuild = JSON.stringify({
      name: 'Interval Ring Build',
      inventory_slots: [
        {
          inventory_id: 'Ring1',
          slot_x: 0,
          level_interval: [1, 20],
          additional_text: 'Ruby Ring\n1. +20 to maximum Life',
        },
        {
          inventory_id: 'Ring1',
          slot_x: 0,
          level_interval: [21, 50],
          additional_text: 'Sapphire Ring\n1. +30 to maximum Life',
        },
      ],
    })
    await ready([new File([intervalBuild], 'ring.build')])
    expect(screen.getByText('当前构筑 · 1 份文件（2 个等级段）')).toBeTruthy()

    // 词典持续 503 失败：交付条不得宣告“构筑文件处理中”或“等待词典就绪…”，再次失败交回重试按钮
    cleanup()
    const good = fakeDictFetch(miniBundle)
    render(
      <App
        fetchImpl={async (url) =>
          url.includes('/stats.json')
            ? { ok: false, status: 503, json: async () => null }
            : good(url)
        }
      />,
    )
    await screen.findByText('词典加载失败')
    fireEvent.change(screen.getByLabelText('选择 .build 文件'), {
      target: { files: [new File([rich], 'rich.build')] },
    })
    await screen.findByText('rich.build', { selector: '.delivery__filename' })
    expect(screen.queryByText(/构筑文件处理中/)).toBeNull()
    expect(screen.queryByText('等待词典就绪…')).toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: /词典加载失败/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '重新加载词典' }))
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: '重新加载词典' }))
    })
  })

  it('R2-B2 & A3：本构筑待核对跳槽不改写“当前文件”导出；其他构筑待核对轮询遍历多构筑且独立核对切构筑同步离开旧详情', async () => {
    const a1 = JSON.stringify({
      name: 'S1 - Alpha',
      link: 'https://example.invalid/a',
      passives: ['strength16'],
      inventory_slots: [{ inventory_id: 'Weapon1', slot_x: 0, additional_text: 'Pyrophyte Staff' }],
    })
    const a2 = JSON.stringify({
      name: 'S2 - Alpha',
      link: 'https://example.invalid/a',
      passives: ['strength16', 'strength16'],
      inventory_slots: [
        { inventory_id: 'Weapon1', slot_x: 0, additional_text: '1. Unknown Affix Alpha' },
      ],
    })
    const b = JSON.stringify({
      name: 'Only - Beta',
      link: 'https://example.invalid/b',
      inventory_slots: [
        { inventory_id: 'Weapon1', slot_x: 0, additional_text: '1. Unknown Affix Beta' },
      ],
    })
    const c = JSON.stringify({
      name: 'Only - Gamma',
      link: 'https://example.invalid/c',
      inventory_slots: [{ inventory_id: 'Weapon1', slot_x: 0, additional_text: 'Pyrophyte Staff' }],
    })
    await ready([
      new File([a1], 'a1.build'),
      new File([a2], 'a2.build'),
      new File([b], 'b.build'),
      new File([c], 'c.build'),
    ])
    const exportBar = within(screen.getByRole('region', { name: '导出构筑' }))
    // 明确选 S1 并选“当前文件”，打开预览为 a1.build
    fireEvent.click(
      within(screen.getByRole('region', { name: '阶段时间轴' })).getByRole('button', {
        name: /^S1/,
      }),
    )
    selectScope('当前文件')
    fireEvent.click(exportBar.getByRole('button', { name: '查看实际导出内容' }))
    expect(document.querySelector('.app__output-name')?.textContent).toBe('a1.build')
    // 点顶栏“本构筑待核对 1 处 ↓”跳到 S2 检视，当前文件导出仍为 a1.build
    fireEvent.click(exportBar.getByRole('button', { name: '本构筑待核对 1 处 ↓' }))
    expect(document.querySelector('.app__output-name')?.textContent).toBe('a1.build')
    expect(screen.getByText('当前文件 · a1.build')).toBeTruthy()

    // 切到 C，保持当前构筑，连续点两次“其他构筑待核对 2 处”依次打开 a2.build 与 b.build，导出始终保持 c.build
    selectScope('当前构筑')
    const seriesGroup = screen.getByRole('radiogroup', { name: '切换构筑' })
    fireEvent.click(within(seriesGroup).getByLabelText('Only - Gamma'))
    expect(document.querySelector('.app__output-name')?.textContent).toBe('c.build')
    fireEvent.click(exportBar.getByRole('button', { name: '其他构筑待核对 2 处' }))
    expect(document.getElementById('build-title')?.textContent).toContain('S2 - Alpha')
    expect(document.querySelector('.app__output-name')?.textContent).toBe('c.build')
    fireEvent.click(exportBar.getByRole('button', { name: '其他构筑待核对 2 处' }))
    expect(document.getElementById('build-title')?.textContent).toContain('Only - Beta')
    expect(document.querySelector('.app__output-name')?.textContent).toBe('c.build')

    // A3：在 A 的独立核对页主动切换构筑到 C，同步离开 A 的详情视图进入 C
    fireEvent.click(within(seriesGroup).getByLabelText('Alpha'))
    switchTab('角色配装槽位盘')
    fireEvent.click(screen.getByRole('button', { name: '逐项核对 S1' }))
    expect(document.getElementById('build-title')?.textContent).toContain('S1 - Alpha')
    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: '切换构筑' })).getByLabelText('Only - Gamma'),
    )
    expect(document.getElementById('build-title')).toBeNull()
    expect(document.querySelector('.paperdoll')).not.toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: /Only - Gamma/ })).toBeTruthy()
  })

  it('R2-B6 & A4：较早发起的成功批次不清除较晚批次的失读提示；关闭失读提示时焦点回落至文件选择器', async () => {
    render(<App fetchImpl={fakeDictFetch(miniBundle)} />)
    await screen.findByText('词典就绪')
    let resolveSlow!: (value: string) => void
    const slowOk = new File([rich], 'pending-ok.build', { type: 'application/json' })
    Object.defineProperty(slowOk, 'text', {
      value: () => new Promise<string>((resolve) => (resolveSlow = resolve)),
    })
    const missingLater = new File(['{}'], 'changed-on-disk.build', { type: 'application/json' })
    Object.defineProperty(missingLater, 'text', {
      value: () => Promise.reject(new DOMException('File not found', 'NotFoundError')),
    })
    const fileInput = screen.getByLabelText('选择 .build 文件')
    fireEvent.change(fileInput, { target: { files: [slowOk] } })
    fireEvent.change(fileInput, { target: { files: [missingLater] } })
    expect((await screen.findByRole('alert')).textContent).toContain('changed-on-disk.build')
    // 较早批次随后成功，不得清空较晚批次的失读提示
    resolveSlow(rich)
    await screen.findByText('1 份可下载')
    expect(screen.getByRole('alert').textContent).toContain('changed-on-disk.build')
    // 打开追加抽屉后关闭提示，焦点落在抽屉内 #file-input 而非 BODY
    fireEvent.click(screen.getByRole('button', { name: '追加 / 粘贴 .build' }))
    fireEvent.click(screen.getByRole('button', { name: '关闭提示' }))
    await waitFor(() => expect(document.activeElement?.id).toBe('file-input'))
  })

  it('R3-B6：同名文件补传成功后不再被早批过期失读误报；无关文件成功不吞掉未补传失读；同批同名失读一致去重', async () => {
    render(<App fetchImpl={fakeDictFetch(miniBundle)} />)
    await screen.findByText('词典就绪')
    const fileInput = screen.getByLabelText('选择 .build 文件')

    // 1. 第一批含失读 target.build + 较慢文件；第二批先成功补传 target.build；随后第一批完成不得误报 target.build
    let resolveSlowInBatch1!: (value: string) => void
    const staleMissingTarget = new File(['{}'], 'target.build', { type: 'application/json' })
    Object.defineProperty(staleMissingTarget, 'text', {
      value: () => Promise.reject(new DOMException('File not found', 'NotFoundError')),
    })
    const slowSibling = new File([rich], 'slow.build', { type: 'application/json' })
    Object.defineProperty(slowSibling, 'text', {
      value: () => new Promise<string>((resolve) => (resolveSlowInBatch1 = resolve)),
    })
    fireEvent.change(fileInput, { target: { files: [staleMissingTarget, slowSibling] } })
    fireEvent.change(fileInput, {
      target: { files: [new File([rich], 'target.build', { type: 'application/json' })] },
    })
    await screen.findByText('1 份可下载')
    resolveSlowInBatch1(rich)
    await screen.findByText('2 份可下载')
    expect(screen.queryByRole('alert')).toBeNull()

    // 2. 先选失读 failed-first.build，再选无关 good-second.build；无关成功不得吞掉失读提示，直至同名补传才清除
    fireEvent.click(screen.getByRole('button', { name: '追加 / 粘贴 .build' }))
    const drawerInput = screen.getByLabelText('选择 .build 文件')
    const failedFirst = new File(['{}'], 'failed-first.build', { type: 'application/json' })
    Object.defineProperty(failedFirst, 'text', {
      value: () => Promise.reject(new DOMException('File not found', 'NotFoundError')),
    })
    const goodSecond = new File([rich], 'good-second.build', { type: 'application/json' })
    fireEvent.change(drawerInput, { target: { files: [failedFirst] } })
    fireEvent.change(drawerInput, { target: { files: [goodSecond] } })
    await screen.findByText('3 份可下载')
    expect(screen.getByRole('alert').textContent).toContain('failed-first.build')
    // 同名补传后自动清除
    fireEvent.change(drawerInput, {
      target: { files: [new File([rich], 'failed-first.build', { type: 'application/json' })] },
    })
    await screen.findByText('4 份可下载')
    expect(screen.queryByRole('alert')).toBeNull()

    // 3. 同批内两份同名失读 + 第三份失读：一致去重为 2 份名称
    const dup1 = new File(['{}'], 'Same.build', { type: 'application/json' })
    const dup2 = new File(['{}'], 'Same.build', { type: 'application/json' })
    const third = new File(['{}'], 'Third.build', { type: 'application/json' })
    for (const f of [dup1, dup2, third]) {
      Object.defineProperty(f, 'text', {
        value: () => Promise.reject(new DOMException('File not found', 'NotFoundError')),
      })
    }
    fireEvent.change(drawerInput, { target: { files: [dup1, dup2, third] } })
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('以下 2 份文件未能读取')
    expect(alert.querySelector('.app__read-error-names')?.textContent).toBe(
      'Same.build、Third.build',
    )
  })

  it('M5/B9：纯内置示例一键清空并重置下载范围；有未提交草稿或在途用户读取时必须二次确认且清空后丢弃过期待归结果', async () => {
    render(<App fetchImpl={fakeDictFetch(miniBundle)} />)
    await screen.findByText('词典就绪')

    // 1. 纯内置示例：切为“当前文件”后点清空，直接回空态并复位下载范围回默认“当前构筑”
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
    await screen.findByText('3 份可下载')
    selectScope('当前文件')
    fireEvent.click(screen.getByRole('button', { name: '清空 / 换新构筑' }))
    await screen.findByText('试用示例构筑')
    await waitFor(() => expect(document.activeElement?.id).toBe('file-input'))

    // 重新导入多阶段示例，确认下载范围已复位为“当前构筑”
    fireEvent.click(screen.getByRole('button', { name: '试用示例构筑' }))
    await screen.findByText('3 份可下载')
    expect((screen.getByRole('radio', { name: /当前构筑/ }) as HTMLInputElement).checked).toBe(true)

    // 2. 仅加载示例但追加抽屉留有未提交草稿：必须弹二次确认，点取消保留草稿且焦点回触发钮
    fireEvent.click(screen.getByRole('button', { name: '追加 / 粘贴 .build' }))
    fireEvent.change(screen.getByLabelText('粘贴 .build 内容'), {
      target: { value: '{"draft":1}' },
    })
    const clearBtn = screen.getByRole('button', { name: '清空 / 换新构筑' })
    fireEvent.click(clearBtn)
    const confirmRegion = screen.getByRole('region', { name: '确认清空构筑' })
    expect(confirmRegion.textContent).toContain('未提交粘贴草稿')
    fireEvent.click(within(confirmRegion).getByRole('button', { name: '取消' }))
    expect(document.activeElement).toBe(clearBtn)
    expect((screen.getByLabelText('粘贴 .build 内容') as HTMLTextAreaElement).value).toBe(
      '{"draft":1}',
    )

    // 3. 发起慢速用户文件读取 → 确认清空后工作区代际递增，旧读取随后完成不得回填已清空工作区
    let resolveLateUser!: (value: string) => void
    const lateUser = new File([rich], 'example-1.build', { type: 'application/json' })
    Object.defineProperty(lateUser, 'text', {
      value: () => new Promise<string>((resolve) => (resolveLateUser = resolve)),
    })
    fireEvent.change(screen.getByLabelText('选择 .build 文件'), { target: { files: [lateUser] } })
    fireEvent.click(clearBtn)
    const confirm2 = screen.getByRole('region', { name: '确认清空构筑' })
    expect(confirm2.textContent).toContain('另有文件读取中')
    fireEvent.click(within(confirm2).getByRole('button', { name: '确认清空' }))
    await screen.findByText('试用示例构筑')
    // 慢速旧用户文件此刻才 resolve，必须被工作区代际守卫丢弃
    resolveLateUser(rich)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByText('试用示例构筑')).toBeTruthy()
    expect(screen.queryByText(/份可下载/)).toBeNull()
  })
})
