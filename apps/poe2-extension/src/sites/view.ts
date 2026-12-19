import { el } from '../guide/dom'
import {
  normalizeSite,
  PRESET_SITES,
  readSites,
  type SelectionSite,
  siteKey,
  siteMatches,
  sitePermission,
} from '../selection/sites'
import { sym, toggle } from './controls'
export interface SitesApi {
  read(): Promise<SelectionSite[]>
  write(sites: SelectionSite[], base: SelectionSite[]): Promise<void>
  request(origins: string[]): Promise<boolean>
  contains(origin: string): Promise<boolean>
  remove(origin: string): Promise<boolean>
}
const READ_ERROR = '无法读取站点设置，请重新读取后重试。'
/** 规则的完整网址；根目录不重复写斜杠 */
const siteUrl = (site: SelectionSite) => `${site.origin}${site.path === '/' ? '' : site.path}`
/** 确认框里的长网址只截中间，完整内容放在悬停提示 */
const shortUrl = (url: string) => (url.length > 80 ? `${url.slice(0, 52)}…${url.slice(-24)}` : url)

export function createSitesView(doc: Document, api: SitesApi) {
  const state = el(doc, 'p', { role: 'status', class: 'settings-message', id: 'site-message' })
  const list = el(doc, 'div', { class: 'site-list' })
  const presets = el(doc, 'div', { class: 'site-presets' })
  const input = el(doc, 'input', {
    type: 'url',
    placeholder: 'https://example.com/poe2',
    required: true,
    autocomplete: 'off',
    spellcheck: 'false',
    'aria-label': '自动划词网址',
    'aria-describedby': 'site-hint site-message',
  })
  const button = (label: string, fn: () => void, action?: string) => {
    const b = el(doc, 'button', { type: 'button', class: 'pt-btn pt-btn--quiet' }, label)
    if (action) b.dataset.action = action
    b.addEventListener('click', fn)
    return b
  }
  let savedSites: SelectionSite[] = []
  let busy = false
  let refreshId = 0
  let pending: { box: HTMLElement; trigger: HTMLButtonElement } | null = null
  const closeConfirmation = (restore = false) => {
    if (!pending) return
    pending.box.remove()
    pending.trigger.setAttribute('aria-expanded', 'false')
    if (restore) pending.trigger.focus()
    pending = null
  }
  const lock = (value: boolean) => {
    busy = value
    for (const b of root.querySelectorAll<HTMLButtonElement>('button'))
      b.disabled = value || b.dataset.covered === 'true'
  }
  // 刷新列表时把焦点交还给新行里的同一操作，这次聚焦不算用户移开焦点。
  let refocusing = false
  // 禁用按钮可能让浏览器将焦点放回body；用户主动移开后，异步结束不得抢回来。
  const retainFocus = (owner: HTMLElement) => {
    let moved = false
    const track = (event: FocusEvent) => {
      if (refocusing) return
      if (event.target !== doc.body && !owner.contains(event.target as Node)) moved = true
    }
    doc.addEventListener('focusin', track)
    return (target: HTMLElement | null) => {
      doc.removeEventListener('focusin', track)
      if (!moved && root.isConnected && target?.isConnected) target.focus()
    }
  }
  const findRow = (key: string) =>
    [...root.querySelectorAll<HTMLElement>('.site-row')].find((row) => row.dataset.key === key)
  const rowControl = (key: string) =>
    findRow(key)?.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? addButton
  const requestDelete = (
    site: SelectionSite,
    row: HTMLElement,
    trigger: HTMLButtonElement,
    preset: boolean,
  ) => {
    if (busy) return
    closeConfirmation()
    const permission = sitePermission(site)
    const shared = savedSites.some(
      (s) => siteKey(s) !== siteKey(site) && sitePermission(s) === permission,
    )
    const cancel = button('取消', () => closeConfirmation(true), 'cancel-delete')
    const url = siteUrl(site)
    const urlText = el(doc, 'span', { class: 'site-confirmation-url', title: url }, shortUrl(url))
    const confirm = button(
      '确认删除',
      () => {
        if (busy) return
        const restore = retainFocus(row)
        lock(true)
        confirm.textContent = '正在删除…'
        void (async () => {
          let next: SelectionSite[]
          try {
            const current = await api.read()
            next = current.filter((s) => siteKey(s) !== siteKey(site))
            await api.write(next, current)
          } catch {
            state.textContent = '未能删除规则，站点与权限保留，请重试。'
            return
          }
          let removed = true
          const sharedPermission = next.some((s) => sitePermission(s) === permission)
          if (!sharedPermission) {
            try {
              removed = await api.remove(permission)
            } catch {
              removed = false
            }
          }
          const overlap = next.some(
            (s) => !s.disabled && (siteMatches(s, siteKey(site)) || siteMatches(site, siteKey(s))),
          )
          state.textContent = sharedPermission
            ? `规则已删除；同一网站仍有其他规则，权限保留。${overlap ? '其他规则覆盖的范围仍会自动启用划词。' : ''}`
            : removed
              ? '规则已删除，网站访问权限已收回。'
              : '规则已删除，但未能收回网站权限；请在 Chrome 扩展管理页检查并撤销该网站的访问权限。'
          await refresh()
        })().finally(() => {
          lock(false)
          confirm.textContent = '确认删除'
          restore(confirm.isConnected ? confirm : rowControl(siteKey(site)))
        })
      },
      'confirm-delete',
    )
    confirm.classList.replace('pt-btn--quiet', 'pt-btn--danger')
    const box = el(
      doc,
      'div',
      { class: 'site-confirmation', role: 'group', 'aria-label': '确认删除站点' },
      el(
        doc,
        'p',
        {},
        '删除 ',
        urlText,
        shared
          ? ' 这条规则；同一网站还有其他网址或目录在用，权限保留。'
          : ` 这条规则，并收回 ${new URL(site.origin).hostname} 的网站访问权限。`,
      ),
      ...(preset ? [el(doc, 'p', { class: 'note' }, '常用站仍留在列表，可以重新开启。')] : []),
      el(doc, 'div', { class: 'settings-actions' }, cancel, confirm),
    )
    box.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || busy) return
      event.preventDefault()
      closeConfirmation(true)
    })
    pending = { box, trigger }
    trigger.setAttribute('aria-expanded', 'true')
    row.append(box)
    cancel.focus()
  }

  const renderRow = (site: SelectionSite, granted: boolean, sites: SelectionSite[]) => {
    const key = siteKey(site)
    const row = el(doc, 'div', { class: 'site-row', 'data-key': key })
    const label = siteUrl(site)
    const preset = PRESET_SITES.find((s) => siteKey(s) === key)
    const parent = sites.find((s) => siteKey(s) !== key && siteMatches(s, key))
    const status = !granted
      ? '权限已撤销'
      : parent
        ? parent.path === '/'
          ? '整站已启用'
          : '上级目录已启用'
        : site.disabled
          ? '已停用'
          : '已开启'
    const control = granted
      ? toggle(
          label,
          !!parent || !site.disabled,
          async () => {
            if (busy || parent) return
            const restore = retainFocus(row)
            lock(true)
            try {
              const current = await api.read()
              if (
                !current.some((s) => siteKey(s) === key) ||
                current.some((s) => siteKey(s) !== key && siteMatches(s, key))
              )
                return
              await api.write(
                current.map((s) =>
                  siteKey(s) !== key
                    ? s
                    : s.disabled
                      ? { origin: s.origin, path: s.path }
                      : { ...s, disabled: true },
                ),
                current,
              )
              state.textContent = ''
            } catch {
              state.textContent = '未能保存划词设置，请重试。'
            } finally {
              await refresh()
              lock(false)
              restore(rowControl(key))
            }
          },
          !!parent,
        )
      : button('重新启用', () => enable([{ origin: site.origin, path: site.path }], row), 'enable')
    control.dataset.action = granted ? 'toggle' : 'enable'
    control.dataset.covered = String(!!parent && granted)
    if (!granted) control.setAttribute('aria-label', '重新启用 ' + label)
    const more = button(
      '',
      () => {
        closeConfirmation()
        menu.hidden = !menu.hidden
        more.setAttribute('aria-expanded', String(!menu.hidden))
        if (!menu.hidden) remove.focus()
      },
      'more',
    )
    more.append(sym('more'))
    more.setAttribute('aria-label', label + ' 更多操作')
    more.setAttribute('aria-expanded', 'false')
    const remove = button('移除规则', () => requestDelete(site, row, remove, !!preset), 'delete')
    remove.className = 'link dangerText'
    remove.setAttribute('aria-label', '删除 ' + label)
    remove.setAttribute('aria-expanded', 'false')
    const menu = el(doc, 'div', { class: 'ruleMenu', hidden: true }, remove)
    row.onkeydown = (e) => {
      if (e.key === 'Escape' && !pending && !menu.hidden) {
        menu.hidden = true
        more.setAttribute('aria-expanded', 'false')
        more.focus()
      }
    }
    row.append(
      el(
        doc,
        'div',
        { class: 'row' },
        el(
          doc,
          'div',
          {},
          el(doc, 'span', { class: 'rulePath' }, site.path === '/' ? '整站划词' : site.path),
          el(doc, 'small', {}, status),
        ),
        el(doc, 'div', { class: 'site-actions' }, control, more),
      ),
      menu,
    )
    return row
  }
  const refresh = async () => {
    const id = ++refreshId
    try {
      const sites = await api.read()
      const groups = Array.from(new Set(sites.map((s) => s.origin)))
      const domains = await Promise.all(
        groups.map(async (origin) => {
          const entries = sites
            .filter((s) => s.origin === origin)
            .sort((a, b) => Number(b.path === '/') - Number(a.path === '/'))
          const granted = await api.contains(sitePermission(entries[0]!))
          const domain = el(
            doc,
            'section',
            { class: 'domain' },
            el(doc, 'h3', {}, origin.startsWith('http:') ? origin : new URL(origin).host),
            ...entries.map((s) => renderRow(s, granted, entries)),
          )
          if (granted && !entries.some((s) => s.path === '/')) {
            const all = button(
              '启用整站划词',
              () => {
                closeConfirmation()
                const cancel = button('取消', () => closeConfirmation(true))
                const yes = button(
                  '开启',
                  () => enable([{ origin, path: '/' }], domain),
                  'confirm-whole',
                )
                const box = el(
                  doc,
                  'div',
                  { class: 'site-confirmation' },
                  el(doc, 'strong', {}, '启用整站划词？'),
                  el(
                    doc,
                    'p',
                    {},
                    new URL(origin).host + ' 的所有页面都将启用划词。关闭后恢复原有目录设置。',
                  ),
                  el(doc, 'div', { class: 'settings-actions' }, cancel, yes),
                )
                pending = { box, trigger: all }
                all.setAttribute('aria-expanded', 'true')
                domain.append(box)
                box.onkeydown = (e) => {
                  if (e.key === 'Escape') closeConfirmation(true)
                }
                cancel.focus()
              },
              'whole',
            )
            all.className = 'link'
            all.prepend(sym('plus'))
            domain.append(all)
          }
          return domain
        }),
      )
      if (id !== refreshId) return
      savedSites = sites
      const focused = doc.activeElement instanceof HTMLElement ? doc.activeElement : null
      const focusKey = focused?.closest<HTMLElement>('.site-row')?.dataset.key
      const focusAction = focused?.dataset.action
      closeConfirmation()
      presets.replaceChildren(
        ...PRESET_SITES.filter((site) => !sites.some((s) => siteKey(s) === siteKey(site))).map(
          (site) => {
            const b = button(
              site.name,
              () => {
                input.value = siteKey(site)
                describe()
                input.focus()
              },
              'preset',
            )
            b.dataset.key = siteKey(site)
            return b
          },
        ),
      )
      list.replaceChildren(...domains)
      // 重新读取成功：清掉读取失败提示；隐藏的重试按钮若有焦点，交给第一条站点的操作。
      if (state.textContent === READ_ERROR) state.textContent = ''
      const retryFocused = doc.activeElement === retry
      retry.hidden = true
      lock(busy)
      // 忙碌时按钮仍禁用，由发起操作的流程在结束后恢复焦点。
      const next = busy
        ? null
        : retryFocused
          ? addButton
          : focusKey !== undefined && !focused?.isConnected
            ? (() => {
                const row = findRow(focusKey)
                return (
                  row?.querySelector<HTMLButtonElement>(
                    `[data-action="${focusAction === 'delete' ? 'more' : focusAction}"]:not(:disabled)`,
                  ) ??
                  row?.querySelector<HTMLButtonElement>('button') ??
                  null
                )
              })()
            : null
      if (next) {
        refocusing = true
        next.focus()
        refocusing = false
      }
    } catch {
      if (id !== refreshId) return
      state.textContent = READ_ERROR
      retry.hidden = false
    }
  }
  function enable(added: SelectionSite[], owner: HTMLElement, clearDraft?: string) {
    if (busy) return
    const combined = readSites([...savedSites, ...added])
    if (!added.every((s) => combined.some((m) => siteKey(s) === siteKey(m)))) {
      state.textContent = '最多添加 100 个网址，请先移除不再使用的条目。'
      return
    }
    closeConfirmation()
    const restore = retainFocus(owner)
    lock(true)
    const origins = [...new Set(added.map(sitePermission))]
    state.textContent = '请在 Chrome 提示中确认所选网站的访问权限。'
    const before = Promise.all(origins.map((origin) => api.contains(origin))).catch(() => null)
    const rollback = async () => {
      const held = await before
      if (!held) throw Error('无法确认原有权限')
      const current = await api.read().catch(() => savedSites)
      for (const [i, origin] of origins.entries()) {
        if (
          !held[i] &&
          !current.some((s) => sitePermission(s) === origin && !s.disabled) &&
          !(await api.remove(origin))
        )
          throw Error('无法撤回新增权限')
      }
    }
    // Chrome要求权限申请直接位于用户手势回调内，前面不能await读取存储。
    const granted = api.request(origins)
    void granted
      .then(async (allowed) => {
        if (!allowed) {
          state.textContent = '未授予访问权限，自动划词未启用。'
          return
        }
        const existing = await api.read()
        const held = await before
        if (!held) throw Error('无法核实网站权限')
        // 主机权限恢复时不能顺带开启同域的其他旧目录。
        const merged = readSites([
          ...existing.map((s) =>
            held[origins.indexOf(sitePermission(s))] === false ? { ...s, disabled: true } : s,
          ),
          ...added,
        ])
        if (!added.every((s) => merged.some((m) => siteKey(s) === siteKey(m)))) {
          await rollback()
          state.textContent = '最多添加 100 个网址，请先移除不再使用的条目。'
          return
        }
        await api.write(merged, existing)
        if (clearDraft !== undefined && input.value === clearDraft) cancelAdd()
        // 与已有规则范围重叠时说明后果：删除其中一条，另一条覆盖的网址仍会自动划词。
        const overlaps = existing.filter((s) =>
          added.some(
            (a) =>
              siteKey(a) !== siteKey(s) &&
              (siteMatches(a, siteKey(s)) || siteMatches(s, siteKey(a))),
          ),
        ).length
        state.textContent = `已启用。${overlaps ? '路径重叠，子目录保留原设置。' : ''}`
        await refresh()
      })
      .catch(async () => {
        try {
          await rollback()
          state.textContent = '未能保存站点，新增授权已撤回，请重试。'
        } catch {
          state.textContent = '未能保存站点；请在 Chrome 扩展管理页检查并撤销多余的网站访问权限。'
        }
      })
      .finally(() => {
        lock(false)
        const first = added[0]
        restore(
          clearDraft === undefined && added.length === 1 && first
            ? rowControl(siteKey(first))
            : form.hidden
              ? addButton
              : input,
        )
      })
  }

  const hint = el(doc, 'p', { class: 'footnote', id: 'site-hint' })
  const choices = el(doc, 'div', {
    class: 'pathOptions',
    role: 'group',
    'aria-label': '划词生效目录',
  })
  const describe = () => {
    const site = normalizeSite(input.value)
    hint.textContent = site
      ? 'Chrome 将申请 ' +
        new URL(site.origin).hostname +
        ' 整站访问权限（含其他端口）。划词范围为 ' +
        siteKey(site) +
        ' 及其子目录。' +
        (PRESET_SITES.some((s) => s.origin === site.origin) ? '攻略页使用本地汉化设置。' : '')
      : ''
    for (const b of choices.querySelectorAll('button[data-url]'))
      b.setAttribute('aria-pressed', String(b.getAttribute('data-url') === input.value))
  }
  function cancelAdd() {
    input.value = ''
    input.removeAttribute('aria-invalid')
    state.textContent = ''
    choices.replaceChildren()
    form.hidden = true
    addButton.hidden = false
    describe()
  }
  function add(url = '') {
    cancelAdd()
    const site = normalizeSite(url)
    if (site) {
      input.value = siteKey(site)
      const pick = (path: string, label: string) => {
        const value = site.origin + path
        const b = button('', () => {
          input.value = value
          describe()
        })
        b.dataset.url = value
        b.append(el(doc, 'b', {}, label), el(doc, 'span', {}, path))
        return b
      }
      choices.append(pick(site.path, '当前路径'))
      const paths = site.path.split('/').slice(1)
      if (paths.length > 1) {
        const parents = el(doc, 'div', { hidden: true })
        for (let i = paths.length - 1; i > 0; i--)
          parents.append(pick('/' + paths.slice(0, i).join('/'), '上级目录'))
        const expand = button(
          '选择上级目录',
          () => {
            parents.hidden = !parents.hidden
            expand.textContent = parents.hidden ? '选择上级目录' : '收起上级目录'
            expand.setAttribute('aria-expanded', String(!parents.hidden))
          },
          'parents',
        )
        expand.className = 'link'
        expand.setAttribute('aria-expanded', 'false')
        choices.append(expand, parents)
      }
      if (site.path !== '/') choices.append(pick('/', '整站'))
    }
    presets.hidden = !!site
    form.hidden = false
    addButton.hidden = true
    describe()
    input.focus()
  }
  const addButton = button('添加网站', () => add(), 'add')
  addButton.prepend(sym('plus'))
  const form = el(
    doc,
    'form',
    { class: 'site-add', hidden: true },
    choices,
    presets,
    el(doc, 'label', { class: 'field' }, el(doc, 'span', {}, '网址或目录'), input),
    hint,
    el(
      doc,
      'div',
      { class: 'settings-actions' },
      button(
        '取消',
        () => {
          cancelAdd()
          addButton.focus()
        },
        'cancel',
      ),
      el(doc, 'button', { type: 'submit', class: 'primary' }, '添加并启用'),
    ),
  )
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (busy) return
    const site = normalizeSite(input.value)
    if (!site) {
      state.textContent = '请输入不含账号、密码或通配符的 HTTP(S) 网址；CoE 使用本地中文显示。'
      input.setAttribute('aria-invalid', 'true')
      input.focus()
      return
    }
    if (
      savedSites.some((s) => !s.disabled && siteKey(s) === siteKey(site)) &&
      findRow(siteKey(site))?.querySelector('[data-action=toggle]')
    ) {
      state.textContent = '已添加此目录'
      input.focus()
      return
    }
    input.removeAttribute('aria-invalid')
    enable([site], form, input.value)
  })
  input.addEventListener('input', () => {
    input.removeAttribute('aria-invalid')
    describe()
  })
  const retry = button('重新读取站点', () => {
    void refresh()
  })
  retry.hidden = true
  const root = el(
    doc,
    'section',
    { class: 'guide-settings sites-settings' },
    el(doc, 'h2', {}, '其他网页划词'),
    list,
    addButton,
    form,
    state,
    retry,
  )
  void refresh()
  return {
    root,
    refresh,
    add,
    reset() {
      closeConfirmation()
      cancelAdd()
    },
  }
}
