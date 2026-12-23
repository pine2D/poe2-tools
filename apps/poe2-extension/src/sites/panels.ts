import { ORB_1A_32_SVG_BODY } from '@poe2-tools/ui-theme/motif'
import { limitError } from '../guide/prefs'
import { localeOf, type Site, sites } from '../guide/sites'
import { platform } from '../platform'
import { ask, button, choices, field, fold, group, make, note, row, sym, toggle } from './controls'
import {
  browser,
  changeService,
  idle,
  local,
  read,
  refreshPermissions,
  type Snapshot,
  setLocalSite,
  store,
  withSettings,
} from './platform'
import { list, recipient } from './profiles'

export function star() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 32 32')
  svg.setAttribute('aria-hidden', 'true')
  svg.innerHTML = ORB_1A_32_SVG_BODY
  return svg
}
type Tasks = (reason: string) => HTMLElement
export function general({ values, catalog }: Snapshot, tasks: Tasks) {
  const realm = choices(
    '游戏服务器',
    { 'zh-CN': '国服简体', 'zh-TW': '台服繁体' },
    catalog.locale,
    async (v) => {
      const locale = localeOf(v)
      await changeService(catalog, { kind: 'realm', locale })
      catalog = (await read()).catalog
      example.lang = locale
      example.textContent = locale === 'zh-TW' ? '旋風斬' : '旋风斩'
      choose(realm, v)
    },
    'servers',
  )
  const choose = (root: HTMLElement, v: string) => {
    for (const b of root.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.value === v))
  }
  const example = make(
    'b',
    { lang: catalog.locale },
    catalog.locale === 'zh-TW' ? '旋風斬' : '旋风斩',
  )
  const game = group(
    '游戏服务器',
    row('游戏术语', realm),
    tasks('结束翻译后可切换游戏服'),
    make('div', { class: 'termLine' }, sym('book'), 'Cyclone', sym('arrow'), example),
  )
  const display = choices(
    '显示方式',
    { edge: '贴边隐藏一半', full: '完整显示', hide: '隐藏' },
    values.readerHiddenAll ? 'hide' : values.readerFull ? 'full' : 'edge',
    async (v) => {
      await local.set({ readerFull: v === 'full', readerHiddenAll: v === 'hide' })
      choose(display, v)
    },
  )
  const orb = group('网页悬浮球', display)
  for (const [site, [name]] of Object.entries(sites)) {
    if (!list(values.readerHidden).includes(site)) continue
    const line = row(
      name + ' 已隐藏',
      button(
        '恢复显示',
        async () => {
          const current = await local.get(['readerHidden'])
          await local.set({ readerHidden: list(current.readerHidden).filter((s) => s !== site) })
          line.remove()
        },
        'link',
      ),
    )
    orb.append(line)
  }
  const methods = make('div', { class: 'radioList', role: 'radiogroup', 'aria-label': '划词方式' })
  for (const [key, text, tip] of [
    ['flag', '点击浮标', '选中后显示浮标'],
    ['auto', '选中即查本地', '词典与缓存'],
    ['key', '仅快捷键', 'Alt + T'],
  ] as const) {
    const radio = make('input', {
      type: 'radio',
      name: 'trigger',
      value: key,
      checked: (values.readerSelection ?? 'flag') === key,
    })
    radio.onchange = async () => {
      try {
        await local.set({ readerSelection: key })
        values.readerSelection = key
      } catch {
        for (const r of methods.querySelectorAll('input'))
          r.checked = r.value === (values.readerSelection ?? 'flag')
        note('未能保存划词方式，请重试。', true)
      }
    }
    methods.append(make('label', {}, radio, make('span', {}, text), make('small', {}, tip)))
  }
  const label = '按住 Alt 悬停回查原文'
  const alt = toggle(label, values.readerAlt === true, async () => {
    const enabled = alt.getAttribute('aria-checked') !== 'true'
    await local.set({ readerAlt: enabled })
    alt.setAttribute('aria-checked', String(enabled))
  })
  const selection = group('划词方式', methods, row(label, alt))
  selection.id = 'trigger'
  return {
    root: make(
      'div',
      {},
      game,
      orb,
      selection,
      row('减少动态效果', make('span', { class: 'muted' }, '跟随系统')),
    ),
    refreshAccess(next: Snapshot) {
      refreshPermissions(catalog, next.catalog)
    },
    updateTasks(locked: boolean) {
      for (const b of realm.querySelectorAll('button')) b.disabled = locked
    },
  }
}
export async function sitePanel(
  snapshot: Snapshot,
  permissions: HTMLElement,
  tasks: Tasks,
  configure: () => void,
) {
  let busy = false
  const grid = make('div', { class: 'native-settings' })
  const heading = make(
    'div',
    { class: 'siteGrid labels' },
    make('span', {}, '站点'),
    make('span', {}, '本地汉化'),
    make('span', {}, '自动翻译'),
  )
  async function refresh() {
    snapshot = await read()
    render()
  }
  function render() {
    const { catalog, values } = snapshot
    const auto = new Set(list(values.guideAuto))
    grid.replaceChildren(heading)
    for (const [site, [name]] of Object.entries(sites)) {
      const off = catalog.disabled.includes(site)
      const remembered = [catalog.active, ...catalog.others].flatMap((p) =>
        p
          ? Object.entries(p.grants ?? {})
              .filter(([, a]) => a.paused?.includes(site))
              .map(
                ([locale]) => recipient(p) + ' · ' + (locale === 'zh-TW' ? '台服繁体' : '国服简体'),
              )
          : [],
      )
      const save = async (enabled: boolean, automatic: boolean) => {
        if (off || !enabled) await setLocalSite(catalog, site, enabled, automatic)
        else
          await withSettings(catalog, () =>
            local.set({
              pausedGuideSites: list(values.pausedGuideSites).filter((s) => s !== site),
              guideAuto: automatic ? [...auto, site] : [...auto].filter((s) => s !== site),
            }),
          )
        await refresh()
      }
      const localSwitch = toggle(name + ' 本地汉化', !off, () => {
        if (off && remembered.length)
          ask(
            line,
            '恢复 ' + name + ' 本地汉化？',
            '自动翻译将发送已展开的正文，可能产生费用。',
            '恢复',
            (restore) => save(true, restore),
            { choice: '恢复此站点的自动翻译（' + remembered.join('、') + '）' },
          )
        else if (!off && auto.has(site))
          ask(line, '关闭 ' + name + ' 本地汉化？', '本站自动翻译也会暂停。', '关闭', () =>
            save(false, false),
          )
        else return save(off, false)
      })
      localSwitch.disabled = busy && !off
      const automatic = toggle(
        name + ' 自动翻译',
        auto.has(site) && !off,
        () => {
          if (auto.has(site)) return save(true, false)
          if (!catalog.active) {
            ask(line, '需要翻译服务', '请先配置一个翻译服务。', '前往配置', configure)
            return
          }
          ask(
            line,
            '开启 ' + name + ' 自动翻译？',
            '访问攻略时，将已展开的正文和必要语境发给 ' +
              recipient(catalog.active) +
              '，可能产生费用。',
            '开启',
            () => save(true, true),
          )
        },
        off,
      )
      const line = make(
        'div',
        { class: 'siteGrid' },
        make('span', {}, name),
        localSwitch,
        automatic,
      )
      grid.append(line)
    }
  }
  render()
  const coe = await platform.read()
  const title = '启用 Craft of Exile 助手'
  const control = toggle(title, coe.enabled, async () => {
    const enabled = control.getAttribute('aria-checked') !== 'true'
    const current = await platform.read()
    await platform.write({ ...current, enabled })
    control.setAttribute('aria-checked', String(enabled))
  })
  control.id = 'coe-assistant'
  return {
    root: make(
      'div',
      {},
      group('攻略站点', grid, tasks('结束翻译后可关闭本站汉化')),
      group('Craft of Exile', row(title, control)),
      permissions,
    ),
    updateTasks(locked: boolean) {
      if (busy !== locked) {
        busy = locked
        render()
      }
    },
    refreshAccess(next: Snapshot) {
      if (!refreshPermissions(snapshot.catalog, next.catalog)) return
      snapshot = next
      render()
    },
  }
}
const mb = (n: number) => (n > 0 && n < 10486 ? '<0.01' : String(+(n / 1048576).toFixed(2)))
export async function dataPanel(snapshot: Snapshot, tasks: Tasks) {
  let busy = false
  let limit = snapshot.catalog.prefs.cacheLimitMb
  const value = make('div', { class: 'storage' })
  const progress = make('progress', { 'aria-label': '缓存空间' })
  const cap = field('缓存上限', limit, 'MB')
  const save = button('保存上限', async () => {
    const n = cap.input.valueAsNumber,
      error = limitError('cacheLimitMb', n)
    if (error) return cap.invalid(error)
    const apply = async () => {
      await withSettings(snapshot.catalog, async (catalog) => {
        await idle()
        await local.set({ guide: { ...catalog.prefs, cacheLimitMb: n } })
        await store.trim(n * 1048576)
      })
      limit = n
      cap.input.value = String(n)
      save.disabled = true
      await refresh()
    }
    if ((await store.usage()) > n * 1048576)
      ask(
        save.parentElement!,
        '降低缓存上限？',
        '将优先删除最久未读的译文。' + fee(),
        '降低上限',
        apply,
        { risk: true },
      )
    else await apply()
  })
  const dirty = () => cap.input.value !== String(limit)
  cap.input.addEventListener('input', () => {
    save.disabled = busy || !dirty()
  })
  save.disabled = true
  const fee = (site?: string) => {
    const auto = Object.values(snapshot.catalog.active?.grants ?? {}).flatMap((a) => a.automatic)
    return (site ? auto.includes(site) : !!auto.length)
      ? '开启自动翻译的站点下次访问时可能产生费用。'
      : ''
  }
  const clear = (site?: string) => {
    const name = site ? sites[site as Site][0] : ''
    const b = button(
      site ? '清除' : '清空译文缓存',
      () =>
        ask(
          line,
          site ? '清除 ' + name + ' 的缓存？' : '清空译文缓存？',
          '已显示的译文会保留。' + fee(site),
          '清除',
          async () => {
            await store.clearCache(site)
            await refresh()
            note('已清除译文缓存')
          },
          { risk: true },
        ),
      site ? 'inline' : 'inline risk',
    )
    if (site) b.setAttribute('aria-label', '清除 ' + name + ' 缓存')
    const line = row(name || '全部缓存', b)
    return { b, line }
  }
  const siteRows = Object.keys(sites).map((site) => ({ site, ...clear(site) }))
  const all = clear()
  async function refresh() {
    const [size, sizes] = await Promise.all([store.usage(), store.cacheSizes()])
    value.replaceChildren(make('b', {}, mb(size) + ' MB'), ' / ' + limit + ' MB')
    progress.max = limit * 1048576
    progress.value = size
    all.b.disabled = !size
    for (const { site, b } of siteRows) b.disabled = !sizes.get(site)
  }
  await refresh()
  const erase = button(
    '全部删除',
    () =>
      ask(
        danger,
        '删除所有服务配置与缓存？',
        '将删除所有 Key、模型、参数、翻译授权和译文缓存。已打开的攻略恢复英文正文，保留站点权限和显示偏好。',
        '全部删除',
        async () => {
          if (dirty()) throw Error('请先保存缓存上限或还原修改。')
          await changeService(snapshot.catalog, { kind: 'erase' })
          snapshot = await read()
          await refresh()
          note('已删除服务配置与缓存')
        },
        { risk: true },
      ),
    'inline risk',
  )
  const danger = row('所有服务的 Key、配置、授权和译文缓存', erase, '保留站点权限和显示偏好')
  const remove = fold('删除服务配置与缓存', danger)
  remove.classList.add('dangerFold')
  return {
    dirty,
    root: make(
      'div',
      {},
      group(
        '译文缓存',
        value,
        progress,
        cap.root,
        tasks('结束翻译后可调整上限或删除全部数据'),
        make('div', { class: 'actions end' }, save),
        fold('按站点清除', ...siteRows.map((v) => v.line)),
        all.line,
      ),
      remove,
    ),
    refreshAccess(next: Snapshot) {
      refreshPermissions(snapshot.catalog, next.catalog)
    },
    updateTasks(locked: boolean) {
      busy = locked
      save.disabled = busy || !dirty()
      danger.hidden = locked
    },
  }
}
export function about(footer: HTMLElement) {
  const link = (href: string, label: string) =>
    make('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label, sym('next'))
  const version = footer.querySelector('#version')!
  version.textContent = browser.runtime.getManifest().version
  const update = footer.querySelector('#check-update')!
  const brand = make(
    'div',
    { class: 'aboutBrand' },
    star(),
    make('h2', {}, 'PoE2 中文助手'),
    version,
  )
  return make(
    'div',
    {},
    brand,
    group(
      '版本与反馈',
      row('版本记录', update),
      row('PoE2 Tools', link('https://poe2-tools.pine2d.com/', '项目主页')),
      row('GitHub', link('https://github.com/pine2D/poe2-tools/issues', '反馈问题')),
    ),
    group(
      '使用帮助',
      make(
        'details',
        {},
        make('summary', {}, '中文搜索与装备文本转换', sym('chevronDown')),
        make(
          'p',
          {},
          '在 Craft of Exile 的 PoE2 英文页面，可用中文搜索词缀。搜索基底或导入装备时，请使用英文基底名。选择英文显示仍可使用这些工具。',
        ),
      ),
    ),
    group(
      '隐私',
      make(
        'p',
        {},
        '本地汉化和原文回查使用本机词典与缓存。翻译攻略时，所选服务会收到已展开的正文、相关术语和必要语境。启用自动翻译后，新展开的攻略内容也会发送。',
      ),
      make(
        'p',
        {},
        '主动翻译选文或请求 AI 解释时，仅发送所选内容及相关术语。测试连接只发送简短测试消息。Key 保存在本机，未加密。',
      ),
      link(
        'https://github.com/pine2D/poe2-tools/blob/main/docs/chrome-extension/privacy.md',
        '完整隐私说明',
      ),
    ),
    footer,
  )
}
