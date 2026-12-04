import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readVfxCapabilities, resetVfxProbeCacheForTest } from './capabilities'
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

function mockWebGlRenderer(renderer: string | null) {
  const loseContext = vi.fn()
  const getContextSpy = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation((kind: string) => {
      if (kind !== 'webgl2' && kind !== 'webgl') return null
      if (renderer === null) return null
      return {
        RENDERER: 0x1f01,
        getExtension: vi.fn((name: string) => {
          if (name === 'WEBGL_debug_renderer_info') {
            return { UNMASKED_RENDERER_WEBGL: 0x9246 }
          }
          if (name === 'WEBGL_lose_context') {
            return { loseContext }
          }
          return null
        }),
        getParameter: vi.fn(() => renderer),
      } as unknown as WebGLRenderingContext
    })
  return { getContextSpy, loseContext }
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
  beforeEach(() => {
    resetVfxProbeCacheForTest()
  })

  afterEach(() => {
    cleanup()
    resetVfxProbeCacheForTest()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('廉价门禁先行；仅前台合格硬件桌面探测一次 WebGL 并立刻释放上下文，软解或无法判定均保守静态', () => {
    const origCores = Object.getOwnPropertyDescriptor(navigator, 'hardwareConcurrency')
    Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: 8 })
    try {
      // 1) 任一廉价门禁命中时不得创建 WebGL 上下文
      const { getContextSpy: spyCheap } = mockWebGlRenderer('ANGLE (NVIDIA GeForce RTX 4080)')
      mockMatchMedia({ '(prefers-reduced-motion: reduce)': true })
      expect(readVfxCapabilities()).toMatchObject({
        reducedMotion: true,
        canAnimateEmbers: false,
        canTrackTorch: false,
      })
      expect(spyCheap).not.toHaveBeenCalled()

      mockMatchMedia({ '(forced-colors: active)': true })
      expect(readVfxCapabilities()).toMatchObject({
        forcedColors: true,
        canAnimateEmbers: false,
        canTrackTorch: false,
      })
      expect(spyCheap).not.toHaveBeenCalled()

      mockMatchMedia({ '(min-width: 721px)': false })
      expect(readVfxCapabilities()).toMatchObject({
        wideDesktop: false,
        canAnimateEmbers: false,
        canTrackTorch: false,
      })
      expect(spyCheap).not.toHaveBeenCalled()

      mockMatchMedia({ '(hover: hover) and (pointer: fine)': false })
      expect(readVfxCapabilities()).toMatchObject({
        fineHover: false,
        canAnimateEmbers: false,
        canTrackTorch: false,
      })
      expect(spyCheap).not.toHaveBeenCalled()

      Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: 4 })
      mockMatchMedia()
      expect(readVfxCapabilities()).toMatchObject({
        lowPower: true,
        canAnimateEmbers: false,
        canTrackTorch: false,
      })
      expect(spyCheap).not.toHaveBeenCalled()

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
      expect(spyCheap).not.toHaveBeenCalled()

      // 2) 硬件 GPU：仅探测一次、立即 loseContext() 释放并缓存
      Reflect.deleteProperty(navigator, 'connection')
      vi.restoreAllMocks()
      resetVfxProbeCacheForTest()
      const hw = mockWebGlRenderer('ANGLE (NVIDIA GeForce RTX 4080 Direct3D11)')
      mockMatchMedia()
      expect(readVfxCapabilities()).toMatchObject({
        softwareGpu: false,
        canAnimateEmbers: true,
        canTrackTorch: true,
      })
      expect(readVfxCapabilities()).toMatchObject({
        softwareGpu: false,
        canAnimateEmbers: true,
        canTrackTorch: true,
      })
      expect(hw.getContextSpy).toHaveBeenCalledTimes(1)
      expect(hw.loseContext).toHaveBeenCalledTimes(1)

      // 3) 软件渲染（SwiftShader）：常驻余烬静态停帧，按需悬停火炬保持可用
      vi.restoreAllMocks()
      resetVfxProbeCacheForTest()
      const sw = mockWebGlRenderer(
        'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)',
      )
      mockMatchMedia()
      expect(readVfxCapabilities()).toMatchObject({
        softwareGpu: true,
        canAnimateEmbers: false,
        canTrackTorch: true,
      })
      expect(sw.loseContext).toHaveBeenCalledTimes(1)

      // 4) 无法获取 WebGL 上下文：保守静态
      vi.restoreAllMocks()
      resetVfxProbeCacheForTest()
      mockWebGlRenderer(null)
      mockMatchMedia()
      expect(readVfxCapabilities()).toMatchObject({
        softwareGpu: true,
        canAnimateEmbers: false,
        canTrackTorch: true,
      })
    } finally {
      if (origCores) Object.defineProperty(navigator, 'hardwareConcurrency', origCores)
      Reflect.deleteProperty(navigator, 'connection')
    }
  })

  it('useForgeTorchlight 悬停前零光盘节点；悬停时全局最多挂载一个叶子光盘，跨卡迁移并在遮挡/离开/卸载时彻底移除', () => {
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(16)
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    function Harness() {
      useForgeTorchlight(true)
      return (
        <div>
          <section id="host1" data-vfx-torch="">
            <TorchLayer />
            <div id="opaque" data-vfx-torch-opaque="">
              <span id="inner-text">text</span>
            </div>
            <div id="visible-edge">edge1</div>
          </section>
          <section id="host2" data-vfx-torch="">
            <TorchLayer />
            <div id="visible-edge-2">edge2</div>
          </section>
        </div>
      )
    }
    const { container, unmount } = render(<Harness />)
    const host1 = container.querySelector<HTMLElement>('#host1')
    const host2 = container.querySelector<HTMLElement>('#host2')
    const edge1 = container.querySelector<HTMLElement>('#visible-edge')
    const edge2 = container.querySelector<HTMLElement>('#visible-edge-2')
    const inner = container.querySelector<HTMLElement>('#inner-text')
    expect(host1 && host2 && edge1 && edge2 && inner).toBeTruthy()
    if (!host1 || !host2 || !edge1 || !edge2 || !inner) return

    // 悬停前：零空闲光盘 GPU 层
    expect(container.querySelectorAll('.vfx-torch-disc')).toHaveLength(0)
    expect(window.__POE2_VFX__?.torchMounted).toBe(false)

    vi.spyOn(host1, 'getBoundingClientRect').mockReturnValue({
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
    vi.spyOn(host2, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      top: 400,
      width: 400,
      height: 200,
      right: 500,
      bottom: 600,
      x: 100,
      y: 400,
      toJSON: () => ({}),
    })

    // 悬停卡片 1：挂载单例叶子光盘，坐标写入叶子节点
    const moveEdge1 = new Event('pointermove', { bubbles: true })
    Object.defineProperty(moveEdge1, 'clientX', { value: 180 })
    Object.defineProperty(moveEdge1, 'clientY', { value: 110 })
    edge1.dispatchEvent(moveEdge1)

    expect(container.querySelectorAll('.vfx-torch-disc')).toHaveLength(1)
    const disc1 = host1.querySelector<HTMLElement>(':scope > .vfx-torch-clip > .vfx-torch-disc')
    expect(disc1).not.toBeNull()
    expect(host1.dataset.vfxTorchLit).toBe('true')
    expect(host1.style.getPropertyValue('--fx-x')).toBe('')
    expect(disc1?.style.getPropertyValue('--fx-x')).toBe('80.0px')
    expect(disc1?.style.getPropertyValue('--fx-y')).toBe('60.0px')
    expect(window.__POE2_VFX__?.torchActive).toBe(true)
    expect(window.__POE2_VFX__?.torchMounted).toBe(true)

    // 移入卡片 2：单例迁移，全页仍只有一个光盘
    const moveEdge2 = new Event('pointermove', { bubbles: true })
    Object.defineProperty(moveEdge2, 'clientX', { value: 150 })
    Object.defineProperty(moveEdge2, 'clientY', { value: 450 })
    edge2.dispatchEvent(moveEdge2)

    expect(container.querySelectorAll('.vfx-torch-disc')).toHaveLength(1)
    expect(host1.dataset.vfxTorchLit).toBeUndefined()
    expect(host2.dataset.vfxTorchLit).toBe('true')
    const disc2 = host2.querySelector<HTMLElement>(':scope > .vfx-torch-clip > .vfx-torch-disc')
    expect(disc2).toBe(disc1)
    expect(disc2?.style.getPropertyValue('--fx-x')).toBe('50.0px')
    expect(disc2?.style.getPropertyValue('--fx-y')).toBe('50.0px')

    // 移入不透光遮挡区：立即卸载光盘
    const moveOpaque = new Event('pointermove', { bubbles: true })
    Object.defineProperty(moveOpaque, 'clientX', { value: 200 })
    Object.defineProperty(moveOpaque, 'clientY', { value: 120 })
    inner.dispatchEvent(moveOpaque)

    expect(container.querySelectorAll('.vfx-torch-disc')).toHaveLength(0)
    expect(host2.dataset.vfxTorchLit).toBeUndefined()
    expect(window.__POE2_VFX__?.torchActive).toBe(false)
    expect(window.__POE2_VFX__?.torchMounted).toBe(false)

    // 再次点亮后卸载：无残留光盘
    edge1.dispatchEvent(moveEdge1)
    expect(container.querySelectorAll('.vfx-torch-disc')).toHaveLength(1)
    unmount()
    expect(document.querySelectorAll('.vfx-torch-disc')).toHaveLength(0)
  })

  it('ForgeAtmosphere 经 Portal 挂于 document.body 首位且零 Canvas/零空闲 rAF；减动效不渲染微尘，卸载即清理', () => {
    mockMatchMedia({ '(prefers-reduced-motion: reduce)': true })
    const { container, unmount } = render(
      <div className="pt-backdrop portal">
        <ForgeAtmosphere />
        <main>content</main>
      </div>,
    )

    expect(container.firstElementChild?.className).toBe('pt-backdrop portal')
    expect(document.querySelector('canvas')).toBeNull()

    const host = document.getElementById('poe2-vfx-host')
    expect(host).not.toBeNull()
    expect(document.body.firstElementChild).toBe(host)
    expect(host?.getAttribute('aria-hidden')).toBe('true')
    expect(host?.querySelector('.vfx-hearth-glow')).not.toBeNull()
    expect(host?.querySelectorAll('.vfx-ember')).toHaveLength(0)
    expect(host?.dataset.vfxEmbers).toBe('static')
    expect(window.__POE2_VFX__?.activeLoops).toBe(0)
    expect(window.__POE2_VFX__?.running).toBe(false)

    unmount()
    expect(document.getElementById('poe2-vfx-host')).toBeNull()
  })

  it('ForgeAtmosphere 硬件桌面渲染 10 个顶带纯 CSS 微尘且零 rAF；后台隐藏立刻卸载微尘、前台恢复', () => {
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

    const hw = mockWebGlRenderer('ANGLE (NVIDIA GeForce RTX 4080)')
    const raf = vi.fn(() => 1)
    vi.stubGlobal('requestAnimationFrame', raf)
    mockMatchMedia()

    try {
      const { unmount } = render(<ForgeAtmosphere />)
      const host = document.getElementById('poe2-vfx-host')
      expect(host?.querySelector('canvas')).toBeNull()
      expect(host?.querySelectorAll('.vfx-ember')).toHaveLength(10)
      expect(host?.dataset.vfxEmbers).toBe('active')
      expect(window.__POE2_VFX__?.activeLoops).toBe(0)
      expect(window.__POE2_VFX__?.emberMode).toBe('css')
      expect(window.__POE2_VFX__?.emberCount).toBe(10)
      expect(window.__POE2_VFX__?.running).toBe(true)
      expect(raf).not.toHaveBeenCalled()

      // 后台隐藏立即卸载全部微尘节点
      hidden = true
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(host?.querySelectorAll('.vfx-ember')).toHaveLength(0)
      expect(host?.dataset.vfxEmbers).toBe('static')
      expect(window.__POE2_VFX__?.running).toBe(false)
      expect(window.__POE2_VFX__?.emberCount).toBe(0)

      // 切回前台恢复 10 个微尘且不重复探测 WebGL
      hidden = false
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(host?.querySelectorAll('.vfx-ember')).toHaveLength(10)
      expect(window.__POE2_VFX__?.running).toBe(true)
      expect(hw.getContextSpy).toHaveBeenCalledTimes(1)

      unmount()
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
