import type { Estimate, PopupState, Scope } from '../extract/popup-state'
import { el } from '../guide/dom'
import type { Site } from '../guide/sites'
import { type IconName, icon } from '../ui/icons'
import type { guidePlatform } from './guide-platform'

type Api = Pick<typeof guidePlatform, 'popup' | 'read' | 'write' | 'selection'>
const num = (n: number) => n.toLocaleString('en-US')

export async function setupGuideButton(
  doc: Document,
  api: Api,
  close: () => void,
  id: number,
  path: string,
  site: Site,
) {
  const root = doc.querySelector<HTMLElement>('#guide')!
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false,
    busy = false,
    revision = 0
  const dispose = () => {
    disposed = true
    clearTimeout(timer)
  }
  const send = (action: string, stamp?: string, remember = false): Promise<PopupState> =>
    api.popup(id, path, action, stamp, remember).catch(() => ({ ok: false }))
  const button = (text: string, action: string, click: () => void, cls = '', sym?: IconName) => {
    const b = el(
      doc,
      'button',
      { type: 'button', class: cls, 'data-op': action },
      sym && icon(doc, sym),
      text,
    )
    b.onclick = click
    return b
  }
  const link = (text: string, hash: string, cls = 'link') =>
    el(
      doc,
      'a',
      {
        class: cls,
        href: 'sites.html#' + hash,
        target: '_blank',
        'data-op': 'open-' + (cls.includes('provider') ? 'provider' : hash),
      },
      text,
    )
  const info = (text: string) => el(doc, 'p', { class: 'parts' }, text)
  const auto = await api.read('guideAuto').catch(() => null)
  function disabledGuide() {
    const status = el(doc, 'p', { class: 'issue', role: 'status', hidden: true })
    const report = (text: string) => {
      status.textContent = text
      status.hidden = false
    }
    const local = button(
      '开启本地汉化',
      'enable-local',
      async () => {
        if (busy) return
        busy = true
        try {
          // 恢复本地显示不恢复自动发送。
          for (const key of ['guideAuto', 'pausedGuideSites', 'guideDisabled']) {
            const list = await api.read(key)
            if (Array.isArray(list) && list.includes(site))
              await api.write(
                key,
                list.filter((x) => x !== site),
              )
          }
          close()
        } catch {
          report('未能开启本地汉化，请重试。')
        } finally {
          busy = false
        }
      },
      'primary full',
      'book',
    )
    const temp = el(doc, 'input', {
      type: 'checkbox',
      role: 'switch',
      class: 'pt-switch',
      disabled: true,
    })
    const row = el(doc, 'label', { class: 'temporary' }, '本页划词', temp)
    const select = async (action: 'status' | 'enable' | 'disable') => {
      temp.disabled = true
      const result = await api.selection(id, action).catch(() => null)
      if (!result?.ok) {
        temp.checked = action === 'disable'
        report(result?.message ?? '此页无法启用划词，请刷新后重试。')
      } else {
        status.hidden = true
        temp.checked = !!result.enabled
      }
      temp.disabled = action === 'status' && !result?.ok
    }
    temp.onchange = () => void select(temp.checked ? 'enable' : 'disable')
    void select('status')
    root.replaceChildren(el(doc, 'div', { class: 'summary' }, '本地汉化已关闭'), local, row, status)
  }
  async function run(action: string, stamp?: string, remember = false) {
    if (disposed || busy) return
    busy = true
    revision++
    clearTimeout(timer)
    root.setAttribute('aria-busy', 'true')
    const result = await send(action, stamp, remember)
    root.removeAttribute('aria-busy')
    busy = false
    if (disposed) return
    if (result?.ok) {
      dispose()
      close()
      return
    }
    await refresh('页面已变化，请重新选择。')
  }
  function confirm(v: PopupState, scope: Scope, plan: Estimate, trigger: HTMLElement) {
    if (busy) return
    const rewrite = scope === 'force' || scope === 'kept'
    if ((v.consent || (scope === 'retry' && plan.approved)) && !rewrite)
      return void run(scope, plan.stamp)
    revision++
    clearTimeout(timer)
    const title = {
      force: '重新翻译正文？',
      kept: '继续重译剩余段落？',
      added: '翻译新增内容？',
      retry: '重试所选段落？',
      start: v.cached || v.failed ? '翻译剩余内容？' : '翻译这篇攻略？',
    }[scope]
    const cancel = button('取消', 'cancel', () => {
      if (!busy) paint(v, trigger.dataset.op)
    })
    const remember = el(doc, 'input', { type: 'checkbox' })
    const approve = button(
      rewrite ? '重新翻译' : scope === 'retry' ? '重试 ' + plan.count + ' 段' : '开始翻译',
      'confirm',
      () => void run(scope, plan.stamp, remember.checked),
      'primary',
    )
    const box = el(
      doc,
      'section',
      {
        role: 'group',
        class: 'confirm',
        'aria-labelledby': 'question',
        'aria-describedby': 'impact',
      },
      el(doc, 'strong', { id: 'question' }, title),
      el(
        doc,
        'p',
        { id: 'impact' },
        '将向 ' +
          v.provider +
          ' 发送 ' +
          plan.count +
          ' 段正文和必要语境，约 ' +
          num(plan.chars) +
          ' 字符，可能产生费用。',
      ),
      !rewrite && el(doc, 'label', {}, remember, '以后手动翻译攻略时不再询问'),
      el(doc, 'div', { class: 'actions' }, cancel, approve),
    )
    box.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        cancel.click()
      }
    }
    const row = root.querySelector('.actions')
    row?.classList.remove('failed')
    row?.replaceChildren(box)
    root.querySelector('.extras')?.remove()
    root.querySelector('.scope-row')?.remove()
    cancel.focus()
  }
  function paint(v: PopupState, focus?: string) {
    if (v.disabled) return disabledGuide()
    const content = doc.createDocumentFragment()
    const actions = el(doc, 'div', { class: 'actions' })
    const extras = el(doc, 'div', { class: 'extras' })
    const op = (label: string, key: string, cls = '', sym?: IconName, stamp?: string) =>
      button(label, key, () => void run(key, stamp), cls, sym)
    const translate = (label: string, scope: Scope, cls = 'primary', sym?: IconName) => {
      const plan = v.plans?.[scope]
      if (!plan) return null
      const b = button(label, scope, () => confirm(v, scope, plan, b), cls, sym)
      return b
    }
    const original = op('查看原文', 'toggle', '', 'eye')
    const stop = op('停止', 'stop', 'quiet')
    const configure = link('设置正文翻译', 'guide', 'primary')
    configure.prepend(icon(doc, 'settings'))
    const { failed = 0, remaining = 0, done = 0, total = 0, plans = {}, offer } = v
    const pending = plans.start?.count ?? 0
    const added = plans.added?.count ?? 0
    const notice = v.error && v.error !== '已停止' ? v.error : ''
    const invalidKey = notice === 'Key 无效或没有权限'
    function statusLabel() {
      if (v.ending) return '正在收尾'
      if (v.loading) return '正在准备'
      if (offer) return '等待确认'
      if (v.original) return '正在查看原文'
      if (v.localOnly) return '仅本地汉化'
      if (v.paused) return '已暂停'
      if (v.active) return '翻译中'
      if (invalidKey) return 'Key 无效或权限不足'
      if (notice) return notice
      if (failed) return remaining ? '部分完成' : failed + ' 段翻译失败'
      if (plans.kept) return '已保留原译'
      if (v.settled) return '正文已译完'
      if (added) return '有新增内容'
      if (v.error) return v.error
      if (v.cached) return '已恢复 ' + v.cached + ' 段译文'
      return v.local ? '术语已汉化' : '等待翻译'
    }
    const flag = el(
      doc,
      'span',
      {
        class: 'flag' + (failed || offer || notice ? ' warn' : v.original || v.paused ? '' : ' ok'),
        role: 'status',
      },
      statusLabel(),
    )
    const provider = v.provider
      ? link(v.provider, 'guide', 'link provider')
      : el(doc, 'span', {}, '本地词典')
    if (v.provider) {
      provider.append(icon(doc, 'next'))
      provider.setAttribute('aria-label', '翻译服务，' + v.provider)
    }
    if (!v.ok) {
      content.append(
        el(doc, 'p', { class: 'issue', role: 'status' }, icon(doc, 'warn'), '攻略页未连接'),
      )
      actions.append(
        button(
          '重新连接',
          'connect',
          () => void refresh('如仍未连接，请刷新攻略页。'),
          'primary',
          'reload',
        ),
      )
    } else {
      content.append(el(doc, 'div', { class: 'summary' }, flag, !v.loading && provider))
      if (
        total &&
        (v.active || v.paused || offer || failed || v.cached || v.settled || v.error || added)
      ) {
        content.append(
          el(
            doc,
            'div',
            { class: 'meter' },
            el(doc, 'progress', {
              'aria-label': '翻译进度',
              max: String(total),
              value: String(done),
            }),
            el(doc, 'span', {}, done + ' / ' + total + ' 段'),
          ),
        )
      }
      if (v.ending) actions.append(op('强制停止', 'stop', 'quiet'))
      else if (v.loading) {
        // 等待本地词典和服务状态，不能把还没收到答复当作缺少 Key。
      } else if (offer) {
        const quota = el(
          doc,
          'div',
          { class: 'quota' },
          el(doc, 'strong', {}, '本篇已用 ' + num(v.used ?? 0) + ' 字符'),
          v.limit ? el(doc, 'p', {}, '单篇上限 ' + num(v.limit) + ' 字符') : null,
          el(
            doc,
            'p',
            {},
            '将向 ' +
              offer.provider +
              ' 追加发送 ' +
              offer.count +
              ' 段，最多 ' +
              num(offer.chars) +
              ' 字符，可能产生费用。',
          ),
        )
        content.append(quota)
        actions.append(
          op('停止翻译', 'stop'),
          op('继续翻译 ' + offer.count + ' 段', 'approve', 'primary', 'resume', offer.stamp),
        )
      } else if (v.original) {
        if (v.paused && !v.missingService)
          actions.append(
            op('继续翻译', 'resume', 'primary', 'resume'),
            op('仅显示已有译文', 'toggle'),
            stop,
          )
        else actions.append(op('显示中文', 'toggle', 'primary', 'eye'))
      } else if (v.localOnly) {
        actions.append(op('查看原文', 'toggle', 'primary', 'eye'))
      } else if (v.active || v.paused) {
        if (failed) content.append(info(failed + ' 段失败'))
        actions.append(
          v.missingService
            ? configure
            : v.active
              ? op('暂停翻译', 'pause', 'primary', 'pause')
              : op('继续翻译', 'resume', 'primary', 'resume'),
          op(v.active ? '暂停并查看原文' : '查看原文', 'toggle', '', 'eye'),
          stop,
        )
      } else {
        const meta = el(doc, 'div', { class: 'scope-row' })
        if (failed && remaining) meta.append(info(failed + ' 段失败 · ' + remaining + ' 段未发送'))
        if (added && (added !== pending || plans.kept)) {
          const more = translate('翻译新增 ' + added + ' 段', 'added', 'link')
          if (more) meta.append(more)
        }
        if (v.preservedNames) {
          const names = op(v.preservedNames + ' 段保留英文名', 'review-locate', 'link')
          names.append(icon(doc, 'next'))
          meta.append(names)
        }
        if (meta.childElementCount) content.append(meta)
        if (plans.kept) {
          actions.append(
            translate('继续重译剩余 ' + plans.kept.count + ' 段', 'kept', 'primary', 'resume')!,
            original,
          )
          if (plans.force)
            extras.append(
              translate('重新翻译全部 ' + plans.force.count + ' 段', 'force', 'link', 'reload')!,
            )
        } else if (v.settled) {
          actions.append(op('查看原文', 'toggle', 'primary', 'eye'))
          if (plans.force) actions.append(translate('重新翻译', 'force', 'quiet', 'reload')!)
        } else if (v.missingService) {
          actions.append(configure, original)
        } else if (failed) {
          actions.classList.add('failed')
          const more = !!remaining && !!pending && !invalidKey
          // 余额等服务异常解除后，先重试失败的少数段落。
          const mixed = more && !notice
          if (invalidKey) {
            const edit = link('修改 API Key', 'guide', 'primary')
            edit.prepend(icon(doc, 'settings'))
            actions.append(edit)
          }
          if (mixed)
            actions.append(
              translate('翻译剩余 ' + pending + ' 段', 'start', 'primary', 'translate')!,
            )
          if (plans.retry)
            actions.append(
              translate(
                (mixed ? '仅' : '') + '重试 ' + plans.retry.count + ' 段',
                'retry',
                mixed || invalidKey ? '' : 'primary',
                mixed || invalidKey ? undefined : 'reload',
              )!,
            )
          if (more && !mixed) actions.append(translate('翻译剩余 ' + pending + ' 段', 'start', '')!)
          actions.append(
            op('定位失败段落', 'locate', mixed || invalidKey ? 'quiet' : '', 'selection'),
            op('查看原文', 'toggle', 'quiet', 'eye'),
          )
        } else if (pending) {
          const onlyNew = added === pending
          const title = onlyNew
            ? '翻译新增 ' + added + ' 段'
            : v.error || v.cached
              ? '翻译剩余 ' + pending + ' 段'
              : '翻译当前攻略'
          actions.append(
            translate(title, onlyNew ? 'added' : 'start', 'primary', 'translate')!,
            original,
          )
        } else actions.append(original)
      }
      if (Array.isArray(auto) && auto.includes(site))
        extras.append(link('本站自动翻译已开启', 'native'))
      if (v.orbHidden) extras.append(op('显示悬浮球', 'show', 'link', 'eye'))
    }
    if (actions.childElementCount) content.append(actions)
    if (extras.childElementCount) content.append(extras)
    root.replaceChildren(content)
    if (focus)
      root.querySelector<HTMLElement>('[data-op="' + focus + '"]')?.focus({ preventScroll: true })
    if (v.loading || v.active || v.ending || v.paused || v.offer)
      timer = setTimeout(() => void refresh(), v.loading ? 350 : 900)
  }
  let previous = '',
    preparingSince = 0
  async function refresh(error = '') {
    const rev = ++revision
    let v = (await send('status')) ?? { ok: false }
    if (disposed || busy || rev !== revision) return
    if (!v.loading) preparingSince = 0
    else {
      preparingSince ||= Date.now()
      if (Date.now() - preparingSince >= 10000) {
        v = { ok: false }
        preparingSince = 0
      }
    }
    const key = JSON.stringify(v)
    if (!error && key === previous) {
      timer = setTimeout(() => void refresh(), 900)
      return
    }
    previous = key
    const focused = doc.activeElement as HTMLElement | null
    paint(v, focused?.dataset.op)
    if (error && (!v.ok || error.startsWith('页面')))
      root.append(el(doc, 'p', { class: 'issue', role: 'alert' }, error))
  }
  await refresh()
  return dispose
}
