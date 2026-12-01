import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { fsPathFromMetaUrl } from '../../shared/testing/fsPath'
import { ArchiveCraftPage } from './ArchiveCraftPage'

afterEach(cleanup)

describe('/craft/ 轻量归档引导页（DESIGN §6.1）', () => {
  it('保留装备工坊标题与归档说明，引导前往首页黑曜展台、CoE Beta 与中文助手', () => {
    render(<ArchiveCraftPage />)
    const main = screen.getByRole('main')
    expect(within(main).getByRole('heading', { level: 1 }).textContent).toBe('装备工坊')
    expect(within(main).getByRole('link', { name: '前往首页黑曜展台' }).getAttribute('href')).toBe(
      '/',
    )
    expect(
      within(main).getByRole('link', { name: '打开 Craft of Exile Beta' }).getAttribute('href'),
    ).toBe('https://beta.craftofexile.com/?game=poe2')
    expect(within(main).getByRole('link', { name: '安装中文助手' }).getAttribute('href')).toBe(
      '/extension/',
    )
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
