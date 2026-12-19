import { resolveConfig } from '../guide/config'
import { DEEPSEEK } from '../guide/engines/presets'
import { type GuidePrefs, prefsFrom } from '../guide/prefs'
import { type Locale, localeOf } from '../guide/sites'
import type { KeyRecord } from '../guide/store/types'

export const sources = {
  deepseek: {
    name: 'DeepSeek',
    label: 'DeepSeek 官方',
    baseUrl: DEEPSEEK.baseUrl,
    model: DEEPSEEK.model,
  },
  gemini: {
    name: 'Google Gemini',
    label: 'Google Gemini 官方',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    model: 'gemini-4-hydrogen',
  },
  custom: { name: '自定义接口', label: '自定义接口', baseUrl: '', model: '' },
}
export type Slot = keyof typeof sources
export type Access = { manual: boolean; selection: boolean; automatic: string[]; paused?: string[] }
export interface Profile extends KeyRecord {
  slot: Slot
  extraBody: string
  grants?: Partial<Record<Locale, Access>>
}
export const list = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
export const empty = (): Access => ({ manual: false, selection: false, automatic: [] })
export function recipient(record: KeyRecord) {
  const host = new URL(record.origin).host
  return host === 'api.deepseek.com'
    ? 'DeepSeek'
    : host === 'generativelanguage.googleapis.com'
      ? 'Google Gemini'
      : host
}
export function configure(
  slot: Slot,
  fields: { baseUrl: string; model: string; apiKey: string; extraBody: string },
  existing?: Profile | null,
) {
  const baseUrl = sources[slot].baseUrl || fields.baseUrl.trim()
  const result = resolveConfig(
    {
      ...fields,
      baseUrl,
      provider: slot === 'deepseek' ? 'deepseek' : 'custom',
      editPreset: true,
      confirmOrigin: true,
    },
    existing?.slot === slot ? existing : null,
    [],
  )
  if (!result.ok) return result
  const url = new URL(baseUrl)
  if (url.username || url.password || url.hash)
    return { ok: false as const, error: '请移除接口地址中的账号、密码或片段。' }
  return { ...result, profile: { ...result.record, slot, extraBody: fields.extraBody.trim() } }
}

type Publication = {
  guide: GuidePrefs
  guideLocale: Locale
  readerConsent: boolean
  readerGuideConsent: string | false
  readerSelectionConsent: boolean
  guideAuto: string[]
  pausedGuideSites: string[]
  readerServiceRevision: string
}
export interface Catalogue {
  active: Profile | null
  others: Profile[]
  locale: Locale
  prefs: GuidePrefs
  disabled: string[]
  publish?: Publication
}
export function catalogue(
  key: KeyRecord | null,
  others: Profile[],
  local: Record<string, unknown>,
): Catalogue {
  const prefs = prefsFrom(local.guide),
    locale = localeOf(local.guideLocale)
  const result: Catalogue = {
    active: null,
    others,
    locale,
    prefs,
    disabled: list(local.guideDisabled),
  }
  if (!key) return result
  const saved = key as Partial<Profile>
  const slot =
    saved.slot ??
    (key.provider === 'deepseek'
      ? 'deepseek'
      : key.baseUrl.replace(/\/?$/, '/') === sources.gemini.baseUrl
        ? 'gemini'
        : 'custom')
  const grants = { ...saved.grants }
  // 运行中弹窗与原页也能更新授权，离开组合时才归档。不同步的残存记录不继承授权。
  grants[locale] =
    key.revision === prefs.serviceId
      ? {
          manual:
            local.readerConsent === true ||
            local.readerGuideConsent === JSON.stringify([locale, recipient(key)]),
          selection: (local.readerSelectionConsent ?? local.readerConsent) === true,
          automatic: list(local.guideAuto),
          paused: list(local.pausedGuideSites),
        }
      : empty()
  result.active = {
    ...key,
    slot,
    grants,
    extraBody: key.extraBody ?? (slot === 'deepseek' ? '' : prefs.extraBody),
  }
  return result
}

export type Change =
  | { kind: 'realm'; locale: Locale }
  | { kind: 'save'; profile: Profile; restore?: boolean }
  | { kind: 'activate'; slot: Slot; restore?: boolean }
  | { kind: 'delete'; slot: Slot }
  | { kind: 'erase' }

// 全局关闭站点时，同时暂停备用服务与另一游戏服的同站授权。
export function siteAccess(before: Catalogue, site: string, enabled: boolean, restore: boolean) {
  const disabled = new Set(before.disabled)
  if (enabled) disabled.delete(site)
  else disabled.add(site)
  function update(p: Profile) {
    const grants = structuredClone(p.grants ?? {})
    for (const access of Object.values(grants)) {
      const automatic = new Set(access.automatic),
        paused = new Set(access.paused)
      if (!enabled && automatic.delete(site)) paused.add(site)
      if (enabled && paused.delete(site) && restore) automatic.add(site)
      access.automatic = [...automatic]
      access.paused = [...paused]
    }
    return { ...p, grants }
  }
  return {
    ...before,
    active: before.active ? update(before.active) : null,
    others: before.others.map(update),
    disabled: [...disabled],
  }
}
export function transition(before: Catalogue, change: Change): Catalogue {
  let { active, locale, others } = before
  const slot =
    change.kind === 'save' ? change.profile.slot : 'slot' in change ? change.slot : undefined
  const current = active?.slot === slot
  const old = current ? active : others.find((p) => p.slot === slot)
  if (slot) others = others.filter((p) => p.slot !== slot)
  const next = { ...before, others }
  delete next.publish
  switch (change.kind) {
    case 'realm':
      locale = change.locale
      break
    case 'save': {
      const p = change.profile
      const keep = p.baseUrl === old?.baseUrl && (p.apiKey === old.apiKey || change.restore)
      const saved = { ...p, grants: keep ? { ...old.grants } : {} }
      if (active && !current) return { ...next, others: [...others, saved] }
      active = saved
      break
    }
    case 'activate':
      if (!old || current) throw Error('服务已更改，请重新打开设置。')
      if (active) others = [...others, active]
      active = change.restore ? old : { ...old, grants: {} }
      break
    case 'delete':
      if (!current) return next
      active = null
      break
    case 'erase':
      active = null
      others = []
      break
  }
  const revision = crypto.randomUUID()
  const access = active?.grants?.[locale] ?? empty()
  if (active) active = { ...active, revision }
  // 密钥和请求参数只保留在扩展来源的数据库，偏好仅发布活动版本和发送授权。
  const guide: GuidePrefs = {
    ...before.prefs,
    provider: active?.provider ?? 'deepseek',
    customBaseUrl: '',
    customModel: '',
    extraBody: '',
    confirmedOrigins: active ? [active.origin] : [],
    serviceId: revision,
  }
  const publish: Publication = {
    guide,
    guideLocale: locale,
    readerConsent: false,
    readerGuideConsent:
      active && access.manual ? JSON.stringify([locale, recipient(active)]) : false,
    readerSelectionConsent: !!active && access.selection,
    guideAuto: access.automatic.filter((site) => !before.disabled.includes(site)),
    pausedGuideSites: [
      ...new Set(
        [...(access.paused ?? []), ...access.automatic].filter((site) =>
          before.disabled.includes(site),
        ),
      ),
    ],
    readerServiceRevision: revision,
  }
  return { ...next, active, others, locale, prefs: guide, publish }
}
