import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { fsPathFromMetaUrl } from '../../shared/testing/fsPath'
import { ArchiveCraftPage } from './ArchiveCraftPage'

afterEach(cleanup)

describe('/craft/ 轻量归档引导页（DESIGN §6.1）', () => {
  it('保留装备工坊标题与分流卡，引导前往首页鉴装、CoE Beta、中文助手与构筑汉化，不含研发内部备注', () => {
    render(<ArchiveCraftPage />)
    const main = screen.getByRole('main')
    expect(within(main).getByRole('heading', { level: 1 }).textContent).toBe('装备工坊')
    expect(within(main).getByRole('link', { name: '前往首页鉴装' }).getAttribute('href')).toBe('/')
    expect(
      within(main).getByRole('link', { name: '打开 Craft of Exile Beta' }).getAttribute('href'),
    ).toBe('https://beta.craftofexile.com/?game=poe2')
    expect(within(main).getByRole('link', { name: '安装中文助手' }).getAttribute('href')).toBe(
      '/extension/',
    )
    expect(within(main).getByRole('link', { name: '打开构筑汉化' }).getAttribute('href')).toBe(
      '/build/',
    )
    expect(main.textContent).not.toContain('代码仓库')
    const nav = screen.getByRole('navigation', { name: '工具导航' })
    expect(within(nav).queryByRole('link', { name: '装备工坊' })).toBeNull()
  })

  it('入口 HTML 指向归档引导页并保留深色元数据与装备工坊标题', () => {
    const html = readFileSync(
      resolve(dirname(fsPathFromMetaUrl(import.meta.url)), '../../../craft/index.html'),
      'utf8',
    )
    expect(html).toContain('装备工坊')
    expect(html).toContain('<meta name="color-scheme" content="dark" />')
    expect(html).toContain('<meta name="theme-color" content="#0a0b0f" />')
    expect(html).toContain('/src/pages/craft/main.tsx')
  })
})
