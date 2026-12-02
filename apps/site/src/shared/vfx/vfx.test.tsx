import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readVfxCapabilities } from './capabilities'
import { ForgeAtmosphere } from './ForgeAtmosphere'

const REPO_ROOT = path.resolve(import.meta.dirname, '../../../../..')

function mockMatchMedia(overrides: Partial<Record<string, boolean>> = {}) {
  const defaults: Record<string, boolean> = {
    '(prefers-reduced-motion: reduce)': false,
    '(forced-colors: active)': false,
    '(min-width: 721px)': true,
    '(hover: hover) and (pointer: fine)': true,
    ...overrides,
  }
  const fn = vi.fn((query: string) => ({
    matches: defaults[query] ?? false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
  vi.stubGlobal('matchMedia', fn)
  return fn
}

function listSourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) {
      if (name === 'dist' || name === 'node_modules') continue
      out.push(...listSourceFiles(full))
    } else if (/\.(?:ts|tsx|css|html|mjs)$/.test(name)) {
      out.push(full)
    }
  }
  return out
}

describe('官网独占 VFX 能力守卫与挂载契约', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('桌面精细指针且算力充足时启用余烬与追光；任一退化条件命中即双关', () => {
    const origCores = Object.getOwnPropertyDescriptor(navigator, 'hardwareConcurrency')
    Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: 8 })
    try {
      mockMatchMedia()
      expect(readVfxCapabilities()).toMatchObject({
        canAnimateEmbers: true,
        canTrackTorch: true,
      })

      mockMatchMedia({ '(prefers-reduced-motion: reduce)': true })
      expect(readVfxCapabilities()).toMatchObject({
        reducedMotion: true,
        canAnimateEmbers: false,
        canTrackTorch: false,
      })

      mockMatchMedia({ '(forced-colors: active)': true })
      expect(readVfxCapabilities()).toMatchObject({
        forcedColors: true,
        canAnimateEmbers: false,
        canTrackTorch: false,
      })

      mockMatchMedia({ '(min-width: 721px)': false })
      expect(readVfxCapabilities()).toMatchObject({
        wideDesktop: false,
        canAnimateEmbers: false,
        canTrackTorch: false,
      })

      mockMatchMedia({ '(hover: hover) and (pointer: fine)': false })
      expect(readVfxCapabilities()).toMatchObject({
        fineHover: false,
        canAnimateEmbers: false,
        canTrackTorch: false,
      })

      Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: 4 })
      mockMatchMedia()
      expect(readVfxCapabilities()).toMatchObject({
        lowPower: true,
        canAnimateEmbers: false,
        canTrackTorch: false,
      })
    } finally {
      if (origCores) Object.defineProperty(navigator, 'hardwareConcurrency', origCores)
    }
  })

  it('ForgeAtmosphere 经 Portal 挂于 document.body 首位，不污染页面容器 firstElementChild，卸载即清理', () => {
    mockMatchMedia({ '(prefers-reduced-motion: reduce)': true })
    const { container, unmount } = render(
      <div className="pt-backdrop portal">
        <ForgeAtmosphere />
        <main>content</main>
      </div>,
    )

    expect(container.firstElementChild?.className).toBe('pt-backdrop portal')
    expect(container.querySelector('canvas')).toBeNull()

    const host = document.getElementById('poe2-vfx-host')
    expect(host).not.toBeNull()
    expect(document.body.firstElementChild).toBe(host)
    expect(host?.getAttribute('aria-hidden')).toBe('true')
    expect(host?.querySelector('canvas.vfx-embers')).not.toBeNull()
    expect(window.__POE2_VFX__?.activeLoops).toBe(0)
    expect(window.__POE2_VFX__?.running).toBe(false)

    unmount()
    expect(document.getElementById('poe2-vfx-host')).toBeNull()
  })

  it('扩展与共享 ui-theme 源码对 shared/vfx 保持绝对零引用', () => {
    const dirs = [
      path.join(REPO_ROOT, 'packages/ui-theme/src'),
      path.join(REPO_ROOT, 'apps/poe2-extension/src'),
    ]
    for (const dir of dirs) {
      for (const file of listSourceFiles(dir)) {
        const text = readFileSync(file, 'utf8')
        expect(text, file).not.toContain('shared/vfx')
        expect(text, file).not.toContain('ForgeAtmosphere')
      }
    }
  })
})
