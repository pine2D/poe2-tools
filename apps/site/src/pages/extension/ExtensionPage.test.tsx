import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
// spec §5.14 的完整声明只有一处出处（契约 C5）；契约 C18 保证 happy-dom 测试里可以直接导入 compliance.mjs
import { FULL_DISCLAIMER } from '@poe2-tools/ui-theme/compliance'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { parseRules, rootTokens } from '../../../../../packages/ui-theme/src/testing/css'
// @ts-expect-error 构建脚本直接由 Node 执行，不进入浏览器包。
import { EXTENSION_PAGE_FORBIDDEN } from '../../../scripts/check-site.mjs'
import { L1_DEMO_LABEL } from '../../shared/l1Demo'
import { contrastRatio } from '../../shared/testing/contrast'
import { fsPathFromMetaUrl } from '../../shared/testing/fsPath'
import { ExtensionPage } from './ExtensionPage'
import { downloadHref, EXTENSION_RELEASE, formatSize } from './release'

afterEach(cleanup)

const FOCUSABLE = 'a, button, input, select, textarea, [tabindex]'
const COE_BETA = 'https://beta.craftofexile.com/?game=poe2'
const META = `（v${EXTENSION_RELEASE.version}，zip，${formatSize(EXTENSION_RELEASE.bytes)}）`
const DOWNLOAD_TEXT = `下载扩展${META}`
// 可访问名称在浏览器与 happy-dom 里可能在“下载扩展”与括号之间多一个空格，比较时忽略空白
const isDownloadName = (name: string) =>
  name.replace(/\s+/g, '') === DOWNLOAD_TEXT.replace(/\s+/g, '')
// 本文件在 apps/site/src/pages/extension/：上四级是 apps/，上五级是仓库根
const here = dirname(fsPathFromMetaUrl(import.meta.url))

function setup() {
  const view = render(<ExtensionPage />)
  const main = view.container.querySelector('main') as HTMLElement
  return { ...view, main }
}
const texts = (nodes: Iterable<Element>) => [...nodes].map((node) => node.textContent)
// section 的名称来自 aria-labelledby 指向的标题
function labelOf(root: HTMLElement, section: Element): string | null {
  const id = section.getAttribute('aria-labelledby')
  return id === null ? null : (root.querySelector(`#${id}`)?.textContent ?? null)
}

describe('扩展介绍页：面向普通用户', () => {
  it('下载按钮直链 zip、带 download 属性，文字取自 release.json；页面不出现开发向内容', () => {
    const { container, main } = setup()
    const download = screen.getByRole('link', { name: isDownloadName })
    expect(download.getAttribute('href')).toBe(downloadHref)
    expect(downloadHref).toBe(`/downloads/${EXTENSION_RELEASE.file}`)
    expect(download.hasAttribute('download')).toBe(true)
    expect(download.textContent).toBe(DOWNLOAD_TEXT)
    const hrefs = [...main.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '')
    for (const word of EXTENSION_PAGE_FORBIDDEN as string[]) {
      expect(main.textContent, word).not.toContain(word)
      for (const href of hrefs) expect(href, word).not.toContain(word)
    }
    expect(
      hrefs.some((href) => /\/archive\/|install\.md|compatibility\.md|[0-9a-f]{40}/.test(href)),
    ).toBe(false)
    // SHA-256 只放在 GitHub Release；页面也不链接 Release（扩展发布 spec §7、§9）
    expect(main.textContent).not.toContain(EXTENSION_RELEASE.sha256)
    expect(hrefs.some((href) => href.includes('/releases'))).toBe(false)
    expect(container.querySelector('pre')).toBeNull()
  })

  it('页面根带 pt-backdrop，跳转链接指向 main', () => {
    const { container } = setup()
    expect((container.firstElementChild as HTMLElement).className).toBe('pt-backdrop portal')
    expect(screen.getByRole('link', { name: '跳到主要内容' }).getAttribute('href')).toBe('#main')
    expect(container.querySelector('main#main')?.className).toBe('portal-main ext-main')
  })

  it('阅读顺序：下载紧接能力说明，环境清单与安装指引紧随其后', () => {
    const { container } = setup()
    const order = ['.ext-download__btn', '#env', '#install', '#verify', '#update'].map(
      (selector) => container.querySelector(selector) as Element,
    )
    for (const node of order) expect(node).not.toBeNull()
    for (let i = 1; i < order.length; i += 1) {
      const before = order[i - 1] as Element
      const after = order[i] as Element
      expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    }
    const env = container.querySelector('#env') as HTMLElement
    expect(env.contains(container.querySelector('.ext-download__btn'))).toBe(false)
  })
})

describe('下载区：标准主操作与真实下载信息', () => {
  it('主视觉提供唯一下载入口，示意不冒充当前浏览器状态', () => {
    const { container } = setup()
    const gate = container.querySelector('.ext-gate') as HTMLElement
    expect(container.querySelectorAll('.pt-frame')).toHaveLength(0)
    expect(gate.tagName).toBe('DIV')
    expect(gate.className).toBe('ext-gate')
    expect(container.querySelector('.pt-titlebar')).toBeNull()
    const title = screen.getByRole('heading', { level: 1 })
    expect(gate.contains(title)).toBe(true)
    expect(title.className).toBe('pt-hero-title pt-hero-title--extension')
    expect(title.textContent).toBe('熟悉的术语，就在原来的工具里。')
    expect(title.querySelector('br')?.className).toBe('mobile-break')
    expect(title.querySelector('.pt-hero-title__gold')?.textContent).toBe('就在原来的工具里。')
    const forge = container.querySelectorAll('.ext-download__btn')
    expect(forge).toHaveLength(1)
    const download = screen.getByRole('link', { name: isDownloadName })
    expect(download).toBe(forge[0])
    expect(download.className).toBe('pt-btn pt-btn--primary ext-download__btn')
    expect(download.querySelector('.ext-download__meta')?.textContent).toBe(META)
    expect(container.querySelector('#download')?.contains(download)).toBe(true)
    expect(gate.contains(download)).toBe(true)
  })

  it('hero 标题两个分句各自整体换行：宽度不够时只在“，”后断开', () => {
    const { container } = setup()
    const h1 = container.querySelector('h1') as HTMLElement
    expect(texts(h1.querySelectorAll('.hero-clause'))).toEqual([
      '熟悉的术语，',
      '就在原来的工具里。',
    ])
    expect(h1.querySelector('.pt-hero-title__gold')?.classList.contains('hero-clause')).toBe(true)
    const rules = parseRules(
      readFileSync(resolve(here, '../../shared/styles/site.css'), 'utf8'),
    ).filter((rule) => rule.selectors.includes('.hero-clause'))
    expect(rules.map((rule) => [rule.atRules, [...rule.declarations]])).toEqual([
      [[], [['display', 'inline-block']]],
    ])
  })

  it('导语一句话说清能力范围；安装路线是四个页内链接，目标都存在', () => {
    const { container } = setup()
    const lead = container.querySelector('.ext-gate__lead') as HTMLElement
    expect(lead.textContent).toBe(
      'PoE2 中文助手在 Craft of Exile 的英文界面上显示国服简体术语，可以用中文搜基底和词缀；部分装备的国服文本可转成英文导入。',
    )
    expect(texts(lead.querySelectorAll('.nw'))).toEqual([
      'Craft of Exile',
      '部分装备的国服文本',
      '可转成英文导入。',
    ])
    const nav = screen.getByRole('navigation', { name: '安装与使用' })
    expect(container.querySelector('.ext-gate')?.contains(nav)).toBe(true)
    const links = within(nav).getAllByRole('link')
    expect(texts(links)).toEqual([
      '下载',
      '安装（四步）',
      'CoE 中文显示',
      '装备文本转换',
      '网页翻译与划词',
    ])
    const targets = links.map((link) => link.getAttribute('href') ?? '')
    expect(targets).toEqual(['#download', '#install', '#verify', '#convert', '#guide'])
    for (const target of targets) expect(container.querySelector(target), target).not.toBeNull()
  })

  it('左栏“CoE 中文显示环境”：三项专用条件、不支持范围与 CoE Beta 链接', () => {
    const { container } = setup()
    const env = container.querySelector('section#env') as HTMLElement
    expect(labelOf(container, env)).toBe('CoE 中文显示环境')
    const heading = within(env).getByRole('heading', { level: 2 })
    expect(heading.className).toBe('pt-subhead')
    expect(heading.textContent).toBe('CoE 中文显示环境')
    // ui-copy 7：不写“以下几项”铺垫，标题已说明这一栏做什么
    expect(env.querySelector('.ext-gate__note')).toBeNull()
    expect(texts(env.querySelectorAll('dt'))).toEqual(['站点', '原站设置', '术语'])
    expect(texts(env.querySelectorAll('dd'))).toEqual([
      'beta.craftofexile.com 新版 Beta',
      'PoE2 → English',
      '国服简体中文 暂无台服繁体',
    ])
    expect(env.querySelector('.ext-env__not')?.textContent).toBe(
      '不支持旧版 www 站和 PoE1，也不会翻译所有英文段落。',
    )
    const coe = within(env).getByRole('link', { name: /打开 CoE Beta/ })
    expect(coe.getAttribute('href')).toBe(COE_BETA)
    expect(coe.getAttribute('target')).toBe('_blank')
    expect(coe.getAttribute('rel')).toBe('noopener noreferrer')
    expect(coe.className).toBe('text-link ext-env__link')
    // 外链箭头是 Icon external（aria-hidden 的 SVG），不用 Unicode 字形“↗”
    expect(coe.textContent?.trim()).toBe('打开 CoE Beta')
    const icon = coe.querySelector('svg.icon')
    expect(icon?.getAttribute('aria-hidden')).toBe('true')
    expect(icon?.querySelector('path')?.getAttribute('d')).toBe('M7 17 17 7')
  })

  it('右栏“再下载”：说明 → 下载按钮 → 发布日期、权限、更新入口 → 完整声明；中间的中缝只是装饰', () => {
    const { container } = setup()
    const download = container.querySelector('section#download') as HTMLElement
    expect(labelOf(container, download)).toBe('下载扩展')
    const heading = within(download).getByRole('heading', { level: 2 })
    expect(heading.className).toBe('visually-hidden')
    expect(heading.textContent).toBe('下载扩展')
    expect(download.querySelector('.ext-gate__note')?.textContent).toBe(
      '适用于电脑上的 Chrome。扩展尚未上架 Chrome 应用商店，从本站下载 zip，按下面四步安装。',
    )
    expect(texts(download.querySelectorAll('.ext-facts > li'))).toEqual([
      `发布于 ${EXTENSION_RELEASE.date}`,
      '固定权限：本机存储、当前页读取与侧边栏（storage、activeTab、scripting、sidePanel）',
      '自动划词只在你授权的站点申请访问，安装时不取得全站权限',
      '已装旧版？看更新方法',
    ])
    expect(
      within(download).getByRole('link', { name: '已装旧版？看更新方法' }).getAttribute('href'),
    ).toBe('#update')
    const legal = download.querySelector('.ext-gate__legal') as HTMLElement
    expect(legal.textContent).toBe(FULL_DISCLAIMER)
    expect(legal.querySelectorAll(FOCUSABLE)).toHaveLength(0)
    const demo = screen.getByRole('figure', { name: /扩展弹窗示意/ })
    expect(demo.querySelectorAll(FOCUSABLE)).toHaveLength(0)
    expect(download.querySelectorAll('.pt-subhead')).toHaveLength(0)
  })

  // B4-10：权限与 manifest 逐项一致（固定四项 + 按站授予的可选 host 权限）
  it('下载区写全 manifest 的固定权限，并说明按站授予的可选权限', () => {
    const { container } = setup()
    const manifest = JSON.parse(
      readFileSync(resolve(here, '../../../../poe2-extension/manifest.json'), 'utf8'),
    ) as { permissions: string[]; optional_host_permissions: string[] }
    const facts = container.querySelector('#download .ext-facts')?.textContent ?? ''
    for (const permission of manifest.permissions) expect(facts, permission).toContain(permission)
    expect(manifest.optional_host_permissions.length).toBeGreaterThan(0)
    expect(facts).toContain('自动划词只在你授权的站点申请访问')
  })
})

describe('安装与确认生效（L0）', () => {
  it('安装四步：标题与文案按样稿，第 4 步写明拼图图标要点两次', () => {
    const { container } = setup()
    const install = container.querySelector('section#install') as HTMLElement
    expect(labelOf(container, install)).toBe('安装')
    expect(install.closest('.pt-frame')).toBeNull()
    expect(install.querySelector('.ext-guide__head p')?.textContent).toBe(
      `当前版本 v${EXTENSION_RELEASE.version}。已装旧版时按“更新与恢复”操作。`,
    )
    const steps = [...install.querySelectorAll('.ext-steps > li.ext-step')]
    expect(texts(steps.map((li) => li.querySelector('h3') as Element))).toEqual([
      '解压到固定文件夹',
      '打开开发者模式',
      '加载扩展',
      '打开中文助手',
    ])
    expect(steps.map((li) => texts(li.querySelectorAll('p')))).toEqual([
      ['把下载的 zip 解压到一个固定的文件夹，之后不要删除或移动它。'],
      ['在 Chrome 地址栏打开 chrome://extensions，打开右上角“开发者模式”。'],
      ['点“加载已解压的扩展程序”，选刚才解压的文件夹。'],
      [
        '点工具栏的拼图图标，在展开的列表里点“PoE2 中文助手”打开弹窗。',
        '在 CoE Beta 选 PoE2 → English 并刷新，再打开“启用简体中文”；读攻略时点“预览此页翻译范围”。',
      ],
    ])
    expect(install.querySelector('.ext-guide__note')?.textContent).toBe(
      'Chrome 会提示扩展不是来自应用商店。开发者模式需要一直开着，关掉后扩展会停用；Chrome 更新后如果扩展被停用，回到扩展页重新打开。',
    )
    for (const h3 of install.querySelectorAll('h3')) expect(h3.className).toBe('')
  })

  it('确认生效：两处检查项，搜索候选示意取自正式词典、用共用的 l1demo__ 类并标明是自绘示意', () => {
    const { container } = setup()
    const verify = container.querySelector('section#verify') as HTMLElement
    expect(labelOf(container, verify)).toBe('确认 CoE 中文显示')
    expect(verify.closest('.pt-frame')).toBeNull()
    expect(verify.querySelector('.ext-verify__mark')?.getAttribute('aria-hidden')).toBe('true')
    expect(verify.querySelector('.ext-verify__intro')?.textContent).toBe(
      '装好后回到 CoE Beta 刷新页面，看下面两处。',
    )
    const see = [...verify.querySelectorAll('.ext-see > li > span')].map((span) => [
      span.firstChild?.textContent,
      span.querySelector('small')?.textContent,
    ])
    expect(see).toEqual([
      [
        '导航、按钮等已收录的界面文字显示为中文',
        '未收录词条保持英文；可在弹窗打开“显示中英对照”。',
      ],
      [
        '首页的基底搜索框输入“水晶”，出现中英对照的候选',
        '选“水晶法器”后搜索框填入 Crystal Focus，原站照常用英文搜索。',
      ],
    ])
    const demo = verify.querySelector('figure') as HTMLElement
    expect(demo.className).toBe('pt-panel pt-panel--card ext-demo')
    const caption = demo.querySelector('figcaption') as HTMLElement
    expect(caption.className).toBe('l1demo__cap')
    expect(demo.getAttribute('aria-labelledby')).toBe(caption.id)
    expect(caption.textContent).toBe('示例中文助手的搜索候选 · 自绘示意，不是 CoE 截图')
    expect(caption.querySelector('.l1demo__tag')?.textContent).toBe('示例')
    // 搜索框标签画的是扩展生效时原站标签的译名（与首页同一常量），不再写英文 “Base search”
    const label = demo.querySelector('.l1demo__label') as HTMLElement
    expect(label.textContent).toBe(L1_DEMO_LABEL)
    expect(label.hasAttribute('lang')).toBe(false)
    // 搜索框的放大镜是 Task 2 加入的 Icon search；候选框是整框，不用首页的拆段修饰类
    expect(demo.querySelectorAll('.l1demo__field > svg.icon')).toHaveLength(1)
    // 扩展不渲染“中文输入”之类的徽记：示意只画扩展真实输出的部分
    expect(demo.querySelector('.l1demo__ime')).toBeNull()
    expect(demo.querySelector('.l1demo__field')?.textContent).toBe('水晶')
    expect([...demo.querySelectorAll('.l1demo__box')].map((box) => box.className)).toEqual([
      'l1demo__box',
    ])
    expect(demo.querySelector('.l1demo__help')?.textContent).toBe(
      '“水晶”：选择英文查询（方向键移动，Enter 选择，Escape 取消）',
    )
    const options = [...demo.querySelectorAll('.l1demo__opt')]
    const pairs = options.map((option) => [
      option.firstElementChild?.textContent ?? '',
      option.querySelector('[lang="en"]')?.textContent ?? '',
    ])
    expect(pairs).toEqual([
      ['水晶法器', 'Crystal Focus'],
      ['符文水晶法器', 'Runeforged Crystal Focus'],
      ['符文师匠水晶法器', 'Runemastered Crystal Focus'],
    ])
    // 选中只靠类名表示外观（与首页同一写法），不写 ARIA 状态或 data 属性
    expect(options.map((option) => option.className)).toEqual([
      'l1demo__opt l1demo__opt--selected',
      'l1demo__opt',
      'l1demo__opt',
    ])
    expect(demo.querySelector('[aria-selected], [data-selected]')).toBeNull()
    const by = demo.querySelector('.l1demo__by') as HTMLElement
    expect(by.textContent).toBe('PoE2 中文助手 · 非官方')
    expect(by.getAttribute('aria-hidden')).toBe('true')
    expect(by.querySelector('.pt-motif.pt-motif--gem.pt-attr-ext')).not.toBeNull()
    expect(demo.querySelector('.l1demo__foot')?.textContent).toBe(
      '候选框底部带有“PoE2 中文助手 · 非官方”署名。',
    )
    expect(demo.querySelectorAll(FOCUSABLE)).toHaveLength(0)
    // 示意不能和扩展实际行为脱节：候选名在正式词典里，搜索框标签是扩展对原站标签的译名，
    // 说明句与扩展搜索框一致，弹窗开关名与弹窗一致
    const items = readFileSync(resolve(here, '../../../../../data/dict/zh-CN/items.json'), 'utf8')
    for (const [zh, en] of pairs) expect(items, en).toContain(`"${en}": "${zh}"`)
    const search = readFileSync(
      resolve(here, '../../../../poe2-extension/src/content/search-controller.ts'),
      'utf8',
    )
    expect(search).toContain('：选择英文查询（方向键移动，Enter 选择，Escape 取消）')
    const ui = JSON.parse(
      readFileSync(resolve(here, '../../../../../data/l10n/coe-beta/ui.zh-CN.json'), 'utf8'),
    ) as { entries: Record<string, string> }
    expect(ui.entries['Search for a craftable item']).toBe(L1_DEMO_LABEL)
    const popup = readFileSync(resolve(here, '../../../../poe2-extension/popup.html'), 'utf8')
    for (const label of ['启用简体中文', '显示中英对照']) expect(popup).toContain(label)
    expect(readFileSync(resolve(here, '../../../../poe2-extension/sites.html'), 'utf8')).toContain(
      '检查更新',
    )
  })

  // B4-16：弹窗示意的开关名、副文案与状态字和真实弹窗一致
  it('弹窗示意的开关行逐字对应真实弹窗', () => {
    const { container } = setup()
    const rows = [...container.querySelectorAll('.ext-popup__rows > div')].map((row) => [
      row.querySelector('dt')?.textContent,
      row.querySelector('dd')?.firstChild?.textContent,
      row.querySelector('dd span')?.textContent,
    ])
    expect(rows).toEqual([
      ['启用简体中文', '开启', '国服术语显示与中文搜索'],
      ['显示中英对照', '关闭', '同时显示英文原名'],
    ])
    const popup = readFileSync(resolve(here, '../../../../poe2-extension/popup.html'), 'utf8')
    const script = readFileSync(
      resolve(here, '../../../../poe2-extension/src/popup/index.ts'),
      'utf8',
    )
    for (const [label, state, desc] of rows) {
      expect(popup).toContain(`>${label}</span>`)
      expect(popup).toContain(`>${desc}</small>`)
      expect(script).toContain(`'${state}'`)
    }
    expect(popup).toContain('CoE 中文显示')
  })

  it('三种状态与 0.4.0 弹窗同词：判据用弹窗状态词与带署名的候选，未生效三个原因的做法与弹窗状态 5、3、6 一致', () => {
    const { container } = setup()
    const states = [...container.querySelectorAll('#verify .ext-states > .ext-state')]
    expect(states.map((state) => state.className)).toEqual([
      'ext-state ext-state--ok',
      'ext-state ext-state--part',
      'ext-state ext-state--off',
    ])
    expect(states.map((state) => state.querySelector('dt')?.textContent)).toEqual([
      '生效中',
      '部分生效',
      '未生效',
    ])
    for (const state of states) {
      expect(state.querySelector('dt svg')?.getAttribute('aria-hidden')).toBe('true')
    }
    const [ok, part, off] = states as [Element, Element, Element]
    expect(ok.querySelector('dd')?.textContent).toBe(
      '两处都对上了。未收录的内容保持英文原文。转换装备文本后，仍要在原站核对导入结果。',
    )
    expect(part.querySelector('dd')?.textContent).toBe(
      '弹窗显示“部分生效”，或界面已有中文但基底搜索框输入“水晶”不出候选，或某一整块区域的界面文字仍全是英文。先刷新页面；仍不行请反馈，并写明是哪个区域。',
    )
    const offDd = off.querySelector('dd') as HTMLElement
    // 不再用“页面有没有中文”判断：语言不是 English 时扩展会显示中文提示，原站自带中文界面时页面本来就是中文
    expect(offDd.firstChild?.textContent).toBe(
      '扩展弹窗顶部显示“未生效”；或者在搜索框输入“水晶”，没有出现带“PoE2 中文助手 · 非官方”署名的候选。原站自带的中文界面不算生效。',
    )
    const causes = [...offDd.querySelectorAll('.ext-causes > li.ext-cause')].map((cause) => [
      cause.querySelector('.ext-cause__why')?.textContent,
      cause.querySelector('.ext-cause__fix')?.textContent,
    ])
    expect(causes).toEqual([
      [
        '不是 CoE Beta 页面',
        '地址请用 beta.craftofexile.com（不支持旧版 www 站），安装或切换后请刷新页面。',
      ],
      ['没切到 PoE2 + English', '在原站选 PoE2，右上角语言选 English，再刷新页面。'],
      ['扩展未启用', '在 chrome://extensions 确认开发者模式和这个扩展都开着，开启后刷新页面。'],
    ])
    // 不为“初始化失败”单列第四条：弹窗状态 7 自带做法句与“刷新页面”按钮
    expect(offDd.querySelectorAll('.ext-causes > li')).toHaveLength(3)
    // 状态词与弹窗同源：0.4.0 弹窗的状态词是 page-view.ts 里 PageView['word'] 的字面量
    const pageView = readFileSync(
      resolve(here, '../../../../poe2-extension/src/popup/page-view.ts'),
      'utf8',
    )
    for (const word of ['生效中', '部分生效', '未生效'])
      expect(pageView, word).toContain(`'${word}'`)
  })
})

describe('参考信息与删除项', () => {
  it('按核心功能（装备文本转换、攻略翻译、划词翻译）与维护隐私支持（更新、隐私、范围、反馈）两组呈现，各自带 aria-labelledby；章节标题用衬线', () => {
    const { container } = setup()
    const core = [...container.querySelectorAll('.ext-details__grid--core > section')]
    const support = [...container.querySelectorAll('.ext-details__grid--support > section')]
    const details = [...core, ...support]
    expect(core.map((section) => labelOf(container, section))).toEqual([
      '装备文本转换',
      '攻略翻译',
      '划词翻译',
    ])
    expect(support.map((section) => labelOf(container, section))).toEqual([
      '更新与恢复',
      '文本处理与隐私',
      '支持范围与已知限制',
      '遇到问题？',
    ])
    expect(details.map((section) => section.id)).toEqual([
      'convert',
      'guide',
      'selection',
      'update',
      'privacy',
      '',
      '',
    ])
    for (const section of core) {
      expect(section.classList.contains('pt-forge-card')).toBe(true)
      expect(section.classList.contains('pt-forge-card--featured')).toBe(true)
      expect(section.classList.contains('pt-forge-well')).toBe(false)
    }
    for (const section of support) {
      expect(section.classList.contains('pt-forge-card')).toBe(true)
      expect(section.classList.contains('pt-forge-card--featured')).toBe(false)
      expect(section.classList.contains('pt-forge-well')).toBe(false)
    }
    expect(texts(container.querySelectorAll('#update p'))).toEqual([
      '下载新版 zip，解压覆盖原文件夹里的文件，在扩展页点该扩展的“重新加载”（圆形箭头），再刷新 CoE 页面；设置页里的“检查更新”会打开本页对比版本。',
      '关闭汉化可恢复原文。禁用或卸载扩展后，也请刷新原站页面。',
    ])
    expect(texts(container.querySelectorAll('#privacy p'))).toEqual([
      '术语显示和装备文本转换都在你的浏览器里完成，设置也保存在本机。攻略翻译只在你点击后读取当前页；只有配置了翻译服务并开始翻译，侧边栏才把所选段落、必要原文语境和术语发给你自己选择的服务商。',
      '划词翻译在你点“翻译”后，由扩展后台发送选中的文字和相关术语，不附带页面地址。设置里的“测试连接”只发送一句简短的测试消息，不含攻略文字。',
      '扩展不内置任何 Key，Key 与译文缓存只保存在本机，Key 未加密保存；可在侧边栏设置里一键清除。扩展不需要游戏账号登录，也不代替你执行原站导入。',
    ])
    // B4-10：划词翻译写明发送时机、单次上限、按站授权与 CoE 不启用
    const selection = texts(container.querySelectorAll('#selection p')).join('')
    for (const fact of ['整句要点“翻译”才会发送', '6000', '启用本页划词', '始终启用…', '撤回'])
      expect(selection, fact).toContain(fact)
    const popup = readFileSync(resolve(here, '../../../../poe2-extension/popup.html'), 'utf8')
    for (const label of ['启用本页划词', '始终启用…']) expect(popup).toContain(label)
    expect(screen.getByRole('link', { name: '查看权限与隐私说明' }).getAttribute('href')).toBe(
      'https://github.com/pine2D/poe2-tools/blob/main/docs/chrome-extension/privacy.md',
    )
    expect((support[2] as Element).querySelector('p')?.textContent).toBe(
      '未收录、有歧义或损坏的数值会保留原文并提示核对。使用 Windows 自带中文输入法在搜索框连续输入时，如遇候选出错，可先切英文或提交反馈。',
    )
    expect((support[3] as Element).querySelector('p')?.textContent).toBe(
      '可以先关闭扩展，看看原站是否也有同样的问题。反馈时请说明页面、操作步骤和扩展版本；如果附上装备样本，请先删去私人信息。',
    )
    expect(
      within(support[3] as HTMLElement)
        .getByRole('link', { name: '反馈问题' })
        .getAttribute('href'),
    ).toBe('https://github.com/pine2D/poe2-tools/issues')
    for (const name of [
      '安装',
      '确认 CoE 中文显示',
      '更新与恢复',
      '文本处理与隐私',
      '攻略翻译',
      '划词翻译',
      '装备文本转换',
      '支持范围与已知限制',
      '遇到问题？',
    ]) {
      // B4-07：章节标题用衬线（ui-theme 的 .pt-subhead），安装与确认生效用宣传面大号
      expect(screen.getByRole('heading', { name }).className, name).toBe(
        name === '安装' || name === '确认 CoE 中文显示'
          ? 'pt-subhead pt-subhead--lg'
          : 'pt-subhead',
      )
    }
  })

  // 首页写“部分装备的国服文本可转成英文导入（支持范围见介绍页）”，落点就是这一节；
  // 按钮名逐字取自扩展实际渲染的文字（import-controller.ts）与扩展对原站按钮的译名（ui.zh-CN.json）
  it('装备文本转换：在“确认生效”之后，有序步骤写明入口、快捷键、预览与由玩家在原站确认，限制写明咒符和传奇', () => {
    const { container, main } = setup()
    const section = container.querySelector('#convert') as HTMLElement
    expect(section).not.toBeNull()
    expect(section.tagName).toBe('SECTION')
    expect(labelOf(container, section)).toBe('装备文本转换')
    const heading = within(section).getByRole('heading', { level: 2, name: '装备文本转换' })
    expect(heading.className).toBe('pt-subhead')
    const verify = container.querySelector('#verify') as Element
    expect(verify.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    const steps = texts(section.querySelectorAll('ol > li'))
    expect(steps).toEqual([
      '在 CoE Beta 点原站的“导入装备”，粘贴在游戏里按 Ctrl+Alt+C 复制的国服装备文本。',
      '点“预览中文转换”，对照原文与英文两栏核对。',
      '显示“可以填入”时，点“填入英文到原站导入框”；显示“需先核对 N 行”时，点“第 N 行”定位核对后再预览。',
      '在原站点“继续”（Proceed）完成导入，结果以原站为准。',
    ])
    expect(texts(section.querySelectorAll('ol > li:nth-child(3) strong'))).toEqual([
      '填入英文到原站导入框',
      '第 N 行',
    ])
    // 第 2、3 步引用的按钮名、结论词与定位按钮逐字取自面板源码（第三期核对清单）：控制器改词时这里先失败
    const controller = readFileSync(
      resolve(here, '../../../../poe2-extension/src/content/import-controller.ts'),
      'utf8',
    )
    for (const text of ['预览中文转换', '填入英文到原站导入框', '可以填入', '需先核对']) {
      expect(controller, text).toContain(text)
    }
    // 定位按钮的文字是模板串 `第 ${行号} 行`；用正则字面量，避免字符串里出现 ${ 触发 Biome 报警
    expect(controller).toMatch(/`第 \$\{/)
    const limits = section.querySelector('ol + p')?.textContent ?? ''
    expect(limits).toContain('咒符')
    expect(limits).toContain('传奇')
    expect(limits).toContain('仅供对照')
    expect(limits).toContain('保持原文')
    for (const word of EXTENSION_PAGE_FORBIDDEN as string[]) {
      expect(section.textContent, word).not.toContain(word)
    }
    expect(main.querySelectorAll('#convert').length).toBe(1)
  })

  it('能力区与旧“确认翻译生效”一节已删去', () => {
    const { container, main } = setup()
    expect(container.querySelector('section[aria-label="主要能力"]')).toBeNull()
    expect(main.querySelector('.pt-divider')).toBeNull()
    for (const word of ['看得懂', '搜得到', '核对后再导入']) {
      expect(main.textContent, word).not.toContain(word)
    }
    expect(screen.queryByRole('heading', { name: '确认翻译生效' })).toBeNull()
    expect(screen.queryByRole('heading', { name: '先确认你的使用环境' })).toBeNull()
  })
})

describe('extension.css（二期样稿，令牌化）', () => {
  const css = readFileSync(resolve(here, '../../shared/styles/extension.css'), 'utf8')
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = parseRules(css)
  const squash = (value: string) => value.replace(/\s+/g, '')
  const norm = (value: string | undefined) => (value ?? '').replace(/\s+/g, ' ').trim()
  const NARROW = ['max-width: 620px']
  const FORCED = ['forced-colors: active']
  // 取某个选择器在指定条件（外层 @media，由外到内）下的全部声明；conditions 为空表示顶层
  function decls(selector: string, conditions: readonly string[] = []): Map<string, string> {
    const merged = new Map<string, string>()
    for (const rule of rules) {
      if (!rule.selectors.map(norm).includes(selector)) continue
      if (rule.atRules.length !== conditions.length) continue
      if (!conditions.every((c, i) => squash(rule.atRules[i] ?? '').includes(squash(c)))) continue
      for (const [name, value] of rule.declarations) merged.set(name, norm(value))
    }
    return merged
  }

  it('font-size 声明不少于 10 处，严格档门禁不空转（规则见 scale-tokens.test.ts）', () => {
    let sizes = 0
    for (const rule of rules) if (rule.declarations.has('font-size')) sizes += 1
    expect(sizes).toBeGreaterThan(10)
  })

  it('颜色只取 ui-theme 令牌：不写十六进制、rgb()、hsl() 字面颜色', () => {
    expect(bare).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(bare).not.toMatch(/\b(rgba?|hsla?)\(/)
  })

  it('页面层不写衬线字体栈、不设层级、不裁切角饰、不引用外部资源（spec §7.1、§4.5、§8.5）', () => {
    expect(bare).not.toMatch(/--pt-(serif|cinzel)/)
    expect(bare).not.toMatch(/z-index/)
    expect(bare).not.toMatch(/overflow\s*:\s*(hidden|clip)|contain\s*:\s*paint/)
    expect(bare).not.toMatch(/url\(/)
  })

  it('主视觉宽屏并列、窄屏按阅读顺序排列', () => {
    expect(decls('.ext-gate').get('grid-template-columns')).toBe('minmax(0, 7fr) minmax(0, 5fr)')
    expect(decls('.ext-gate', ['max-width: 980px']).get('grid-template-columns')).toBe(
      'minmax(0, 1fr)',
    )
  })

  it('安装四步：宽屏四列，≤1099px 两列，≤620px 单列竖排、轨线在左', () => {
    expect(decls('.ext-steps').get('grid-template-columns')).toBe('repeat(4, minmax(0, 1fr))')
    expect(decls('.ext-steps', ['max-width: 980px']).get('grid-template-columns')).toBe(
      'repeat(2, minmax(0, 1fr))',
    )
    expect(decls('.ext-steps', NARROW).get('grid-template-columns')).toBe('minmax(0, 1fr)')
    expect(decls('.ext-verify__grid', ['max-width: 980px']).get('grid-template-columns')).toBe(
      'minmax(0, 1fr)',
    )
  })

  it('桌面端下载按钮收紧比例不拉成红砖条；≤620px 解除上限占满父容器；页内链接可点高 ≥44px', () => {
    expect(decls('.ext-download__btn').get('max-width')).toBe('360px')
    expect(decls('.ext-download__btn', NARROW).get('width')).toBe('100%')
    expect(decls('.ext-download__btn', NARROW).get('max-width')).toBe('none')
    expect(decls('.ext-route a').get('min-height')).toBe('44px')
    // B4-04：最短的“下载”也要 ≥44px 宽
    expect(decls('.ext-route a').get('min-width')).toBe('44px')
    for (const selector of ['.ext-facts .text-link', '.ext-details .text-link']) {
      expect(decls(selector, NARROW).get('min-height'), selector).toBe('44px')
    }
  })

  // B4-07：章节标题下方一条板岩色细线（--metal-line）
  it('章节标题下方使用分层细线（页级 --metal-line，卡内 --line-2 不喧宾夺主）', () => {
    for (const selector of ['.ext-guide h2', '.ext-verify h2']) {
      expect(decls(selector).get('border-block-end'), selector).toBe('1px solid var(--metal-line)')
    }
    expect(decls('.ext-details h2').get('border-block-end'), '.ext-details h2').toBe(
      '1px solid var(--line-2)',
    )
  })

  it('状态色写在 dt 上、图标随文字色；写了颜色的图标在强制色彩下改为 inherit', () => {
    expect(decls('.ext-state--ok dt').get('color')).toBe('var(--ok)')
    expect(decls('.ext-state--part dt').get('color')).toBe('var(--miss)')
    expect(decls('.ext-state--off dt').get('color')).toBe('var(--danger)')
    expect(decls('.ext-see .icon').get('color')).toBe('var(--ok)')
    expect(decls('.ext-see .icon', FORCED).get('color')).toBe('inherit')
  })

  it('候选下拉示意的样式来自共用的 l1-demo.css：本页不重复写，只放大选中项', () => {
    // 底色、边框、选中外观与搜索框图标的强制色彩由 l1-demo.css 负责（apps/site/src/testing/l1-demo.test.ts）
    expect(bare).not.toMatch(/\.ext-(cands|coe)\b|\.ext-demo__/)
    expect(bare).not.toMatch(/aria-selected|data-selected/)
    const selected = decls('.ext-demo .l1demo__opt--selected')
    expect(selected.get('font-size')).toBe('var(--fs-lead)')
    expect(selected.get('margin-block')).toBe('var(--sp-1)')
  })

  it('下载按钮的版本与大小文字继承主按钮字色，常态与悬停全部绯红色标均 ≥4.5:1', () => {
    expect(decls('.ext-download__meta').get('color')).toBe('inherit')
    const tokens = rootTokens(
      readFileSync(resolve(here, '../../../../../packages/ui-theme/src/tokens.css'), 'utf8'),
    ).tokens
    const fg = tokens.get('--label') ?? ''
    for (const stop of [
      '--crimson-top',
      '--crimson-bot',
      '--crimson-hover-top',
      '--crimson-hover-bot',
    ]) {
      expect(contrastRatio(fg, tokens.get(stop) ?? ''), stop).toBeGreaterThanOrEqual(4.5)
    }
  })
})
