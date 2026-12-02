// Singleton website-only Forge Atmosphere layer:
// Mounts via React Portal as document.body.firstChild (strictly BEFORE #root / .pt-backdrop) so embers and top hearth glow
// paint behind page content without disturbing any page container's firstElementChild contract.
import { type ReactElement, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { readVfxCapabilities, subscribeVfxCapabilities, updateVfxTelemetry } from './capabilities'
import { useForgeTorchlight } from './TorchLayer'

const HOST_ID = 'poe2-vfx-host'
const PARTICLE_COUNT = 28
const MAX_DPR = 1.5

interface EmberParticle {
  x: number
  y: number
  size: number
  speedY: number
  swayAmp: number
  swayFreq: number
  phase: number
  baseAlpha: number
  spriteIdx: 0 | 1
}

let hostRefCount = 0
let activeLoopToken = 0

function acquireHost(): HTMLDivElement | null {
  if (typeof document === 'undefined' || !document.body) return null
  hostRefCount += 1
  const existing = document.getElementById(HOST_ID)
  if (existing instanceof HTMLDivElement) return existing

  const el = document.createElement('div')
  el.id = HOST_ID
  el.className = 'vfx-atmosphere'
  el.setAttribute('aria-hidden', 'true')
  document.body.insertBefore(el, document.body.firstChild)
  return el
}

function releaseHost(): void {
  hostRefCount = Math.max(0, hostRefCount - 1)
  if (hostRefCount > 0 || typeof document === 'undefined') return
  const existing = document.getElementById(HOST_ID)
  if (existing && existing.parentNode === document.body) {
    document.body.removeChild(existing)
  }
  delete document.documentElement?.dataset.vfxTier
}

function createEmberSprite(coreHex: string, midRgba: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = 24
  c.height = 24
  const ctx = c.getContext('2d')
  if (!ctx) return null
  const grad = ctx.createRadialGradient(12, 12, 0.5, 12, 12, 11.5)
  grad.addColorStop(0, coreHex)
  grad.addColorStop(0.32, midRgba)
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 24, 24)
  return c
}

function seedParticles(vw: number, vh: number): EmberParticle[] {
  const list: EmberParticle[] = []
  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    // Deterministic Halton-like spread so embers never clump into one corner
    const t = (i + 0.5) / PARTICLE_COUNT
    const jitter = Math.sin(i * 12.9898) * 0.5 + 0.5
    // Gently bias embers toward margins and upper hearth so center text remains crisp
    const sideBand = i % 3 === 0 ? jitter * 0.24 : i % 3 === 1 ? 0.76 + jitter * 0.24 : jitter
    list.push({
      x: sideBand * vw,
      y: t * vh,
      size: 6 + (i % 5) * 2.2,
      speedY: 14 + (i % 7) * 3.4,
      swayAmp: 8 + (i % 4) * 4.5,
      swayFreq: 0.45 + (i % 5) * 0.14,
      phase: i * 1.37,
      baseAlpha: 0.32 + (i % 4) * 0.13,
      spriteIdx: i % 4 === 0 ? 1 : 0,
    })
  }
  return list
}

export function ForgeAtmosphere(): ReactElement | null {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const [caps, setCaps] = useState(() => readVfxCapabilities())
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const acquired = acquireHost()
    setHost(acquired)
    return () => {
      setHost(null)
      releaseHost()
    }
  }, [])

  useEffect(() => {
    const sync = () => setCaps(readVfxCapabilities())
    sync()
    return subscribeVfxCapabilities(setCaps)
  }, [])

  useForgeTorchlight(caps.canTrackTorch)

  useEffect(() => {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dataset.vfxTier = caps.canAnimateEmbers ? 'full' : 'reduced'
    }
    updateVfxTelemetry({
      reducedMotion: caps.reducedMotion,
      forcedColors: caps.forcedColors,
      lowPower: caps.lowPower,
    })

    const canvas = canvasRef.current
    if (!host || !caps.canAnimateEmbers || !canvas || typeof window === 'undefined') {
      activeLoopToken += 1
      if (canvas) {
        const ctx = canvas.getContext('2d')
        if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height)
      }
      updateVfxTelemetry({ activeLoops: 0, running: false })
      return
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      updateVfxTelemetry({ activeLoops: 0, running: false })
      return
    }

    const goldSprite = createEmberSprite('#fff2c4', 'rgba(232, 174, 72, 0.58)')
    const emberSprite = createEmberSprite('#ffd8b2', 'rgba(232, 92, 52, 0.55)')
    if (!goldSprite || !emberSprite) {
      updateVfxTelemetry({ activeLoops: 0, running: false })
      return
    }
    const sprites: readonly [HTMLCanvasElement, HTMLCanvasElement] = [goldSprite, emberSprite]

    let vw = Math.max(1, window.innerWidth)
    let vh = Math.max(1, window.innerHeight)

    const resizeCanvas = () => {
      vw = Math.max(1, window.innerWidth)
      vh = Math.max(1, window.innerHeight)
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
      canvas.width = Math.max(1, Math.round(vw * dpr))
      canvas.height = Math.max(1, Math.round(vh * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resizeCanvas()
    const particles = seedParticles(vw, vh)
    const myToken = ++activeLoopToken
    let rafId = 0
    let lastTime = performance.now()
    let elapsed = 0

    updateVfxTelemetry({ activeLoops: 1, running: true })

    const mqlReduced =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null
    const mqlForced =
      typeof window.matchMedia === 'function' ? window.matchMedia('(forced-colors: active)') : null

    const tick = (now: number) => {
      if (activeLoopToken !== myToken) return
      if (
        document.visibilityState === 'hidden' ||
        mqlReduced?.matches === true ||
        mqlForced?.matches === true
      ) {
        activeLoopToken += 1
        ctx.clearRect(0, 0, vw, vh)
        updateVfxTelemetry({ activeLoops: 0, running: false })
        return
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000))
      lastTime = now
      elapsed += dt

      ctx.clearRect(0, 0, vw, vh)

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i]
        if (!p) continue
        p.y -= p.speedY * dt
        p.x += Math.sin(p.phase + elapsed * p.swayFreq) * p.swayAmp * dt

        if (p.y < -20) {
          p.y = vh + 14 + (i % 5) * 8
          p.x = ((p.x % vw) + vw) % vw
        }
        if (p.x < -16) p.x = vw + 12
        else if (p.x > vw + 16) p.x = -12

        const ratio = Math.max(0, Math.min(1, p.y / vh))
        // Fade gently near top and bottom edges
        const edgeFade = ratio < 0.14 ? ratio / 0.14 : ratio > 0.88 ? (1 - ratio) / 0.12 : 1
        const flicker = 0.72 + 0.28 * Math.sin(p.phase * 2.1 + elapsed * 2.3)
        const alpha = p.baseAlpha * edgeFade * flicker
        if (alpha <= 0.01) continue

        ctx.globalAlpha = alpha
        const half = p.size * 0.5
        ctx.drawImage(sprites[p.spriteIdx], p.x - half, p.y - half, p.size, p.size)
      }
      ctx.globalAlpha = 1

      const prevCount = window.__POE2_VFX__?.frameCount ?? 0
      updateVfxTelemetry({ activeLoops: 1, running: true, frameCount: prevCount + 1 })
      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    window.addEventListener('resize', resizeCanvas, { passive: true })

    return () => {
      window.removeEventListener('resize', resizeCanvas)
      if (rafId !== 0) window.cancelAnimationFrame(rafId)
      if (activeLoopToken === myToken) {
        activeLoopToken += 1
        updateVfxTelemetry({ activeLoops: 0, running: false })
      }
    }
  }, [caps.canAnimateEmbers, caps.reducedMotion, caps.forcedColors, caps.lowPower, host])

  if (!host) return null

  return createPortal(
    <>
      <div className="vfx-hearth-glow" />
      <canvas ref={canvasRef} className="vfx-embers" />
    </>,
    host,
  )
}
