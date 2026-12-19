const required = <T>(value: T | null | undefined): T => {
  if (value == null) throw Error('fixture missing')
  return value
}

import { describe, expect, it } from 'vitest'
import {
  changedPaths,
  disableRevoked,
  normalizeSite,
  PRESET_SITES,
  readSites,
  siteMatches,
  sitePermission,
} from '../src/selection/sites'

describe('自动划词的精确站点和目录边界', () => {
  it('自定义目录在规范化后仍保持边界，不进入其他游戏或相似域名', () => {
    const site = required(normalizeSite('https://Example.COM/poe2/?sort=1#top'))
    expect(site).toEqual({ origin: 'https://example.com', path: '/poe2' })
    expect(siteMatches(site, 'https://example.com/poe2/builds/a')).toBe(true)
    for (const url of [
      'https://example.com/poe20',
      'https://example.com/poe',
      'https://example.com.evil/poe2',
      'http://example.com/poe2',
    ])
      expect(siteMatches(site, url)).toBe(false)
    expect(sitePermission(site)).toBe('https://example.com/*')
  })
  it('拒绝通配符、敏感URL和非网页协议，CoE仍走自己的本地翻译', () => {
    for (const url of [
      'file:///tmp/a',
      'javascript:alert(1)',
      'chrome://settings',
      'https://u:p@example.com/',
      'https://*.example.com/',
      'https://beta.craftofexile.com/',
      'https://craftofexile.com/',
      'not a url',
    ])
      expect(normalizeSite(url)).toBeNull()
  })
  it('可添加完整页面或全站，页面匹配不误包含同名前缀', () => {
    const site = required(normalizeSite('https://example.com/guide.html'))
    expect(siteMatches(site, 'https://example.com/guide.html?mode=1')).toBe(true)
    expect(siteMatches(site, 'https://example.com/guide.html2')).toBe(false)
    expect(
      siteMatches(required(normalizeSite('https://example.com')), 'https://example.com/anything'),
    ).toBe(true)
  })
  it('本地规则清洗去重并限制数量，预设每条都是有效且仅PoE2目录', () => {
    expect(
      readSites([
        { origin: 'https://example.com', path: '/poe2' },
        { origin: 'https://example.com', path: '/poe2' },
        {},
        null,
      ]),
    ).toHaveLength(1)
    expect(
      readSites(
        Array.from({ length: 101 }, (_, i) => ({ origin: `https://s${i}.example.com`, path: '/' })),
      ),
    ).toHaveLength(100)
    for (const p of PRESET_SITES)
      expect(normalizeSite(p.origin + p.path)).toEqual({ origin: p.origin, path: p.path })
  })
})

it('停用的目录仍可管理，不再自动注入，旧记录继续有效', () => {
  const origin = 'https://example.com'
  const saved = readSites([
    { origin, path: '/p', disabled: true },
    { origin, path: '/p/x' },
  ])
  expect(saved[0]?.disabled).toBe(true)
  expect(siteMatches(saved[0]!, origin + '/p/a')).toBe(false)
  expect(siteMatches(saved[1]!, origin + '/p/x/a')).toBe(true)
})
it('增删与启停只影响对应目录，顺序不影响临时状态', () => {
  const a = { origin: 'https://example.org', path: '/a' },
    b = { ...a, path: '/ab' },
    c = { ...a, path: '/c' }
  const changed = changedPaths({ oldValue: [a, b], newValue: [b, { ...a, disabled: true }, c] })
  expect(changed(a.origin + '/a/1')).toBe(true)
  expect(changed(a.origin + '/ab')).toBe(false)
  expect(changed(a.origin + '/c')).toBe(true)
  expect(changedPaths({ oldValue: [a, b], newValue: [b, a] })(a.origin + '/a')).toBe(false)
  expect(changedPaths({ oldValue: [{ ...a, disabled: true }] })(a.origin + '/a')).toBe(true)
})
it('撤销 Chrome 主机权限后全部端口均停用，单目录重新启用也产生目录变化', async () => {
  const entries = [
    { origin: 'https://example.org', path: '/a' },
    { origin: 'https://example.org:8443', path: '/b' },
    { origin: 'https://kept.org', path: '/' },
  ]
  const stopped = await disableRevoked(entries, async (origin) => origin === 'https://kept.org/*')
  expect(stopped.map((r) => !!r.disabled)).toEqual([true, true, false])
  expect(
    changedPaths({ oldValue: stopped, newValue: [entries[0], ...stopped.slice(1)] })(
      'https://example.org/a',
    ),
  ).toBe(true)
})
