import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readVfxCapabilities } from './capabilities'
import { ForgeAtmosphere } from './ForgeAtmosphere'
import { TorchLayer, useForgeTorchlight } from './TorchLayer'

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

      Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: 8 })
      Object.defineProperty(navigator, 'connection', {
        configurable: true,
        value: { saveData: true },
      })
      mockMatchMedia()
      expect(readVfxCapabilities()).toMatchObject({
        lowPower: true,
        canAnimateEmbers: false,
        canTrackTorch: false,
      })
    } finally {
      if (origCores) Object.defineProperty(navigator, 'hardwareConcurrency', origCores)
      Reflect.deleteProperty(navigator, 'connection')
    }
  })

  it('useForgeTorchlight 将坐标直接写入叶子 .vfx-torch-disc（O(1)）并跳过 [data-vfx-torch-opaque] 遮挡区', () => {
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(16)
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    function Harness() {
      useForgeTorchlight(true)
      return (
        <section id="host" data-vfx-torch="">
          <TorchLayer />
          <div id="opaque" data-vfx-torch-opaque="">
            <span id="inner-text">text</span>
          </div>
          <div id="visible-edge">edge</div>
        </section>
      )
    }
    const { container } = render(<Harness />)
    const host = container.querySelector<HTMLElement>('#host')
    const disc = container.querySelector<HTMLElement>('.vfx-torch-disc')
    const edge = container.querySelector<HTMLElement>('#visible-edge')
    const inner = container.querySelector<HTMLElement>('#inner-text')
    expect(host && disc && edge && inner).toBeTruthy()
    if (!host || !disc || !edge || !inner) return

    vi.spyOn(host, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      top: 50,
      width: 400,
      height: 300,
      right: 500,
      bottom: 350,
      x: 100,
      y: 50,
      toJSON: () => ({}),
    })

    const moveEdge = new Event('pointermove', { bubbles: true })
    Object.defineProperty(moveEdge, 'clientX', { value: 180 })
    Object.defineProperty(moveEdge, 'clientY', { value: 110 })
    edge.dispatchEvent(moveEdge)

    expect(host.dataset.vfxTorchLit).toBe('true')
    expect(host.style.getPropertyValue('--fx-x')).toBe('')
    expect(disc.style.getPropertyValue('--fx-x')).toBe('80.0px')
    expect(disc.style.getPropertyValue('--fx-y')).toBe('60.0px')

    const moveOpaque = new Event('pointermove', { bubbles: true })
    Object.defineProperty(moveOpaque, 'clientX', { value: 200 })
    Object.defineProperty(moveOpaque, 'clientY', { value: 120 })
    inner.dispatchEvent(moveOpaque)

    expect(host.dataset.vfxTorchLit).toBeUndefined()
    expect(window.__POE2_VFX__?.torchActive).toBe(false)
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

  it('ForgeAtmosphere 活跃态启动单 rAF 循环，页面隐藏时立即停帧、恢复可见时重连，卸载彻底撤回 rAF', () => {
    const origCores = Object.getOwnPropertyDescriptor(navigator, 'hardwareConcurrency')
    const origHidden = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden')
    const origVis = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState')
    Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: 8 })
    let hidden = false
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (hidden ? 'hidden' : 'visible'),
    })

    const ctxMock = {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      fillStyle: '',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      ctxMock as unknown as CanvasRenderingContext2D,
    )
    let nextId = 1
    const pending = new Map<number, FrameRequestCallback>()
    const raf = vi.fn((cb: FrameRequestCallback) => {
      const id = nextId++
      pending.set(id, cb)
      return id
    })
    const caf = vi.fn((id: number) => {
      pending.delete(id)
    })
    vi.stubGlobal('requestAnimationFrame', raf)
    vi.stubGlobal('cancelAnimationFrame', caf)
    mockMatchMedia()

    try {
      const { unmount } = render(<ForgeAtmosphere />)
      expect(window.__POE2_VFX__?.running).toBe(true)
      expect(window.__POE2_VFX__?.activeLoops).toBe(1)
      expect(pending.size).toBe(1)

      // 跑一帧验证绘制不报错且维持单循环
      const firstId = [...pending.keys()][0]
      if (firstId !== undefined) {
        const cb = pending.get(firstId)
        pending.delete(firstId)
        cb?.(100)
      }
      expect(pending.size).toBe(1)
      expect(ctxMock.clearRect).toHaveBeenCalled()

      // 后台隐藏立即停帧
      hidden = true
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(window.__POE2_VFX__?.running).toBe(false)
      expect(window.__POE2_VFX__?.activeLoops).toBe(0)
      expect(pending.size).toBe(0)

      // 切回前台恢复单循环
      hidden = false
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(window.__POE2_VFX__?.running).toBe(true)
      expect(window.__POE2_VFX__?.activeLoops).toBe(1)
      expect(pending.size).toBe(1)

      // 卸载清理 rAF 与宿主容器
      unmount()
      expect(pending.size).toBe(0)
      expect(caf).toHaveBeenCalled()
      expect(document.getElementById('poe2-vfx-host')).toBeNull()
    } finally {
      if (origCores) Object.defineProperty(navigator, 'hardwareConcurrency', origCores)
      if (origHidden) Object.defineProperty(document, 'hidden', origHidden)
      else Reflect.deleteProperty(document, 'hidden')
      if (origVis) Object.defineProperty(document, 'visibilityState', origVis)
      else Reflect.deleteProperty(document, 'visibilityState')
    }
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
        expect(text, file).not.toContain('TorchLayer')
        expect(text, file).not.toContain('vfx.css')
      }
    }
  })
})
