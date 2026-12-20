import { EngineError } from '../guide/engines/openai'
import { limitError } from '../guide/prefs'
import { testService } from '../guide/settings'
import {
  ask,
  button,
  cancelAsk,
  choices,
  fail,
  field,
  fold,
  make,
  row,
  sym,
  toggle,
} from './controls'
import {
  changeService,
  idle,
  local,
  read,
  refreshPermissions,
  type Snapshot,
  withSettings,
} from './platform'
import { configure, empty, type Profile, recipient, type Slot, sources } from './profiles'

export interface ServiceOptions {
  initial: Snapshot
  backAfterSave: () => Promise<void>
  goSites: () => void
  tasks: (message: string) => HTMLElement
  recent: () => HTMLElement
  dirtyGuard: (next: () => void) => void
}
export function servicePanel(options: ServiceOptions) {
  let snapshot = options.initial
  let slot: Slot | undefined = snapshot.catalog.active?.slot
  let busy = false,
    writing = false
  let testing: AbortController | undefined
  const sourcesRoot = make('div', {}),
    editor = make('section', { class: 'editor' }),
    permissions = make('div', {})
  const root = make('div', {}, sourcesRoot, editor, permissions)
  const find = (id: Slot) =>
    snapshot.catalog.active?.slot === id
      ? snapshot.catalog.active
      : snapshot.catalog.others.find((p) => p.slot === id)
  const dirty = () => !!(testing || writing || modified())
  let modified = () => false,
    update = () => {}
  function abort() {
    testing?.abort()
    testing = undefined
  }
  function select(id: Slot) {
    if (writing || slot === id) return
    const change = () => {
      cancelAsk()
      abort()
      slot = id
      render()
      sourcesRoot
        .querySelector<HTMLButtonElement>('[aria-pressed=true]')
        ?.focus({ preventScroll: true })
      editor.scrollIntoView({ block: 'nearest' })
    }
    if (dirty()) options.dirtyGuard(change)
    else change()
  }
  function render(result = '') {
    const { active } = snapshot.catalog
    const list = make('div', { class: 'sources', role: 'group', 'aria-label': '翻译服务' })
    for (const id of Object.keys(sources) as Slot[]) {
      const current = active?.slot === id,
        stored = !!find(id)
      const b = button('', () => select(id), 'source')
      b.setAttribute('aria-pressed', String(slot === id))
      b.append(
        make('span', {}, sources[id].label),
        make(
          'small',
          { class: current ? 'success' : stored ? 'stored' : '' },
          current ? '使用中' : stored ? '已保存' : '未配置',
        ),
        sym(slot === id ? 'chevronDown' : 'next'),
      )
      list.append(b)
    }
    sourcesRoot.replaceChildren()
    if (!active) sourcesRoot.append(make('h2', { class: 'sourceTitle' }, '选择 API Key 来源'))
    sourcesRoot.append(list)
    editor.replaceChildren()
    editor.hidden = !slot
    modified = () => false
    update = () => {}
    if (slot) edit(slot, find(slot), result)
    showAccess()
  }
  const char = field('单篇上限', snapshot.catalog.prefs.charLimit, '字符')
  let workers = Number(snapshot.values.guideMaximum ?? 6)
  const limitDirty = () =>
    char.input.value !== String(snapshot.catalog.prefs.charLimit) ||
    workers !== Number(snapshot.values.guideMaximum ?? 6)
  const concurrent = choices(
    '并发请求数',
    Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [n, String(n)])),
    String(workers),
    (value) => {
      workers = Number(value)
      for (const option of concurrent.querySelectorAll('button'))
        option.setAttribute('aria-pressed', String(option.dataset.value === value))
      updateLimits()
    },
  )
  const saveLimits = button('保存用量设置', async () => {
    const charLimit = char.input.valueAsNumber,
      error = limitError('charLimit', charLimit)
    if (error) return char.invalid(error)
    const maximum = workers
    await withSettings(snapshot.catalog, async (catalog) => {
      await idle()
      await local.set({ guide: { ...catalog.prefs, charLimit }, guideMaximum: maximum })
    })
    snapshot.catalog.prefs.charLimit = charLimit
    snapshot.values.guideMaximum = maximum
    if (char.input.valueAsNumber === charLimit) char.input.value = String(charLimit)
    updateLimits()
    limitResult.textContent = '用量设置已保存'
  })
  const limitResult = make('span', { role: 'status', class: 'success' })
  function updateLimits() {
    saveLimits.disabled = !limitDirty() || busy
    limitResult.textContent = ''
  }
  char.input.addEventListener('input', updateLimits)
  root.append(
    fold(
      '用量设置',
      make(
        'div',
        { class: 'limits' },
        char.root,
        row('最大并发请求数', concurrent),
        make('div', { class: 'actions end' }, limitResult, saveLimits),
      ),
    ),
  )
  function showAccess() {
    permissions.replaceChildren()
    const { active, locale } = snapshot.catalog
    if (!active) return
    const locked = slot !== active.slot
    const owner = button(
      recipient(active) + ' · ' + (locale === 'zh-TW' ? '台服繁体' : '国服简体'),
      () => select(active.slot),
      'link owner',
    )
    if (locked) owner.append(sym('next'))
    owner.disabled = !locked
    const controls = make('section', { class: 'consents' }, make('h2', {}, '发送前确认'), owner)
    const grants = active.grants?.[locale] ?? empty()
    for (const kind of ['manual', 'selection'] as const) {
      const label = kind === 'manual' ? '手动翻译攻略' : '划词翻译'
      const granted = grants[kind]
      const save = async () => {
        await withSettings(snapshot.catalog, (catalog) =>
          local.set(
            kind === 'selection'
              ? { readerSelectionConsent: !granted }
              : {
                  readerConsent: false,
                  readerSelectionConsent: catalog.active?.grants?.[locale]?.selection ?? false,
                  readerGuideConsent: granted ? false : JSON.stringify([locale, recipient(active)]),
                },
          ),
        )
        snapshot = await read()
        showAccess()
        permissions
          .querySelectorAll<HTMLButtonElement>('button[role=switch]')
          [kind === 'manual' ? 0 : 1]?.focus({ preventScroll: true })
      }
      const control = toggle(
        label + '时确认',
        !granted,
        () => {
          if (granted) return save()
          ask(
            line,
            '关闭' + label + '前的确认？',
            (locale === 'zh-TW' ? '台服繁体' : '国服简体') +
              '下，' +
              label +
              '时将直接发送给 ' +
              recipient(active) +
              '，可能产生费用。',
            '关闭确认',
            save,
          )
        },
        locked,
      )
      const line = row(label + '时确认', control)
      controls.append(line)
    }
    controls.append(
      row('自动翻译', button(grants.automatic.length + ' 个站点已开启', options.goSites, 'link')),
    )
    permissions.append(controls)
  }
  function edit(id: Slot, saved: Profile | undefined, result: string) {
    const current = id === snapshot.catalog.active?.slot
    const { name } = sources[id]
    const address = make('input', {
      type: 'url',
      'aria-label': '接口地址',
      autocomplete: 'off',
      placeholder: 'https://example.com/v1',
      spellcheck: 'false',
    })
    address.value = saved?.baseUrl ?? sources[id].baseUrl
    const model = make('input', {
      type: 'text',
      'aria-label': '模型',
      autocomplete: 'off',
      spellcheck: 'false',
    })
    model.value = saved?.model ?? sources[id].model
    const secret = make('input', {
      type: 'password',
      'aria-label': 'API Key',
      autocomplete: 'new-password',
      placeholder: saved ? '输入新的 API Key' : '输入 API Key',
    })
    const extra = make('textarea', {
      rows: '3',
      'aria-label': '请求参数',
      placeholder: '{}',
      spellcheck: 'false',
    })
    extra.value = saved?.extraBody ?? ''
    const inputRow = (label: string, input: HTMLElement) =>
      make('label', { class: 'line' }, make('span', {}, label), input)
    const keyLine = make('div', { class: 'line' }, make('span', {}, 'API Key'))
    const change = button(
      '更换 Key',
      () => {
        secret.hidden = false
        change.hidden = true
        secret.focus()
      },
      'inline',
    )
    secret.hidden = !!saved
    keyLine.append(
      make(
        'div',
        { class: 'secret' },
        saved && make('span', { class: 'success' }, '已保存'),
        secret,
        saved && change,
      ),
    )
    const advanced = fold(
      '高级参数',
      make(
        'div',
        { class: 'advanced' },
        id !== 'custom' && row('接口地址', make('span', { class: 'readout' }, address.value)),
        inputRow('请求参数', extra),
      ),
    )
    advanced.className = 'more-params'
    const form = make(
      'form',
      { class: 'gridform settings-form', autocomplete: 'off' },
      id === 'custom' && inputRow('接口地址', address),
      inputRow('模型', model),
      keyLine,
      make(
        'p',
        { class: 'footnote' },
        'Key 仅保存在本机，未加密。' +
          (id === 'deepseek' ? 'DeepSeek 可能使用提交的内容进行训练。' : ''),
      ),
      advanced,
    )
    form.onsubmit = (e) => e.preventDefault()
    const status = make(
      'div',
      { class: 'result success', role: 'status', id: 'service-result' },
      result,
    )
    const actions = make('div', { class: 'actions serviceActions' })
    const links = make('div', {})
    const values = () => ({
      baseUrl: address.value,
      model: model.value,
      apiKey: secret.value,
      extraBody: extra.value,
    })
    const initial = JSON.stringify(values())
    modified = () => JSON.stringify(values()) !== initial
    const notify = (message: string, error = false) => {
      status.className = 'result ' + (error ? 'err' : 'success')
      status.textContent = message
    }
    const mutate = async (change: Parameters<typeof changeService>[1], message: string) => {
      if (writing) return
      writing = true
      update()
      try {
        await changeService(snapshot.catalog, change)
        const wasPrimary = current || !snapshot.catalog.active
        snapshot = await read()
        secret.value = ''
        writing = false
        render(message)
        sourcesRoot
          .querySelector<HTMLButtonElement>('[aria-pressed=true]')
          ?.focus({ preventScroll: true })
        if (change.kind === 'save' && wasPrimary && !limitDirty()) await options.backAfterSave()
      } catch (e) {
        writing = false
        update()
        notify('未能保存，请重试。', true)
        fail(e)
      }
    }
    const previous =
      !!saved &&
      Object.values(saved.grants ?? {}).some((a) => a.manual || a.selection || a.automatic.length)
    const enable = () =>
      ask(
        actions,
        '启用 ' + name + '？',
        '已显示的译文会保留。默认关闭自动翻译，发送前重新确认。',
        '启用',
        (restore) => mutate({ kind: 'activate', slot: id, restore }, '已启用'),
        previous ? { choice: '恢复上次的发送授权和自动翻译' } : {},
      )
    const remove = () =>
      ask(
        actions,
        '删除 ' + name + ' 的配置？',
        '删除本机保存的 Key、模型、参数和翻译授权。保留译文。',
        '删除',
        () => mutate({ kind: 'delete', slot: id }, '已删除'),
        { risk: true },
      )
    function submit(mode: 'save' | 'test' | 'both') {
      if (writing || testing) return
      const resolved = configure(id, values(), saved)
      if (!resolved.ok) {
        const field = resolved.error.includes('Key')
          ? secret
          : resolved.error.includes('地址')
            ? address
            : resolved.error.includes('模型名') && !resolved.error.includes('参数')
              ? model
              : extra
        if (field === extra) advanced.open = true
        if (field === secret) {
          secret.hidden = false
          change.hidden = true
        }
        field.setAttribute('aria-invalid', 'true')
        field.setAttribute('aria-describedby', status.id)
        notify(resolved.error, true)
        field.focus()
        return
      }
      const target = id === 'custom' ? resolved.origin : name
      const same = resolved.profile.baseUrl === saved?.baseUrl
      const choice =
        mode !== 'test' && previous && same && secret.value.trim()
          ? { choice: '沿用原 Key 的翻译授权' }
          : {}
      const save = (restore: boolean) =>
        mutate(
          { kind: 'save', profile: resolved.profile, restore },
          mode === 'both' ? '测试通过，已保存' : '已保存',
        )
      if (mode === 'save') {
        if (!same || secret.value.trim())
          ask(
            actions,
            '仅保存配置？',
            '不测试连接。' +
              target +
              (snapshot.catalog.active && !current ? ' 将保存在本机。' : ' 将用于之后的翻译。'),
            '仅保存',
            save,
            choice,
          )
        else void save(false)
        return
      }
      ask(
        actions,
        mode === 'both' ? '测试并保存？' : '测试连接？',
        '向 ' +
          target +
          ' 发送一条简短测试消息，可能产生费用。' +
          (mode === 'both' ? '测试通过后保存。' : ''),
        '确认测试',
        async (restore) => {
          const task = new AbortController()
          testing = task
          notify('正在测试…')
          update()
          actions.querySelector('button')?.focus()
          try {
            await testService(resolved.config, task.signal)
            if (task.signal.aborted) return
            testing = undefined
            if (mode === 'both' && !document.querySelector('.confirm')) await save(restore)
            else notify(mode === 'both' ? '测试通过，尚未保存' : '测试通过')
          } catch (error) {
            if (task.signal.aborted) return
            // 只显示扩展生成的提示，不把服务返回的错误正文带进设置页。
            if (
              error instanceof EngineError &&
              [
                'timeout',
                'empty',
                'output-limit',
                'unsupported-effort',
                'translation-format',
              ].includes(error.kind)
            ) {
              if (error.kind === 'unsupported-effort') {
                advanced.open = true
                // 不覆盖手填参数。仅在空白草稿中提供可见的兼容选项，重新测试仍需用户确认。
                if (!extra.value.trim()) {
                  extra.value = '{"reasoning_effort":null}'
                  notify('接口不支持低推理，已在草稿中关闭。请重新测试。', true)
                  return
                }
              }
              notify(error.message, true)
            } else notify('连接失败，请检查地址、模型、参数或 Key。', true)
          } finally {
            if (testing === task) testing = undefined
            if (!task.signal.aborted) update()
          }
        },
        choice,
      )
    }
    update = () => {
      const locked = current && busy
      const disabled = !!testing || locked || writing
      for (const input of [address, model, secret, extra, change]) input.disabled = disabled
      actions.replaceChildren()
      links.replaceChildren()
      if (testing) {
        actions.append(
          button('取消测试', () => {
            abort()
            notify('测试已取消')
            update()
          }),
        )
        return
      }
      if (busy)
        links.append(
          options.tasks(
            current
              ? '结束翻译后可修改当前服务'
              : modified() || !saved
                ? '可先保存，结束翻译后再启用'
                : '结束翻译后可启用 ' + name,
          ),
        )
      if (!saved || secret.value.trim())
        actions.append(
          button('测试并保存', () => submit('both'), 'primary'),
          button('仅保存', () => submit('save')),
        )
      else {
        if (modified()) actions.append(button('保存修改', () => submit('save'), 'primary'))
        else if (!current && !busy) actions.append(button('启用 ' + name, enable, 'primary'))
        actions.append(button('测试连接', () => submit('test')))
      }
      if (saved && !locked) actions.append(button('删除配置', remove, 'link dangerText'))
      for (const b of actions.querySelectorAll('button'))
        b.disabled = writing || (locked && b.textContent !== '测试连接')
    }
    form.oninput = () => {
      cancelAsk()
      notify('')
      for (const input of [address, model, secret, extra]) input.removeAttribute('aria-invalid')
      update()
    }
    editor.append(
      make('h2', {}, '编辑 ' + name),
      form,
      status,
      make('div', { class: 'serviceBottom' }, options.recent(), links, actions),
    )
    update()
  }
  render()
  updateLimits()
  return {
    root,
    dirty: () => dirty() || limitDirty(),
    abort,
    updateTasks(locked: boolean) {
      busy = locked
      update()
      updateLimits()
    },
    select,
    refreshAccess(next: Snapshot) {
      if (!writing && refreshPermissions(snapshot.catalog, next.catalog)) showAccess()
    },
  }
}
