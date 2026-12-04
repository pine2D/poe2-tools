// Singleton website-only Forge Atmosphere layer:
// Mounts via React Portal as document.body.firstChild (strictly BEFORE #root / .pt-backdrop, z-index: 0)
// and stays bounded strictly to the top 320px hearth band.
// Zero 2D Canvas and zero idle requestAnimationFrame loops: continuous embers use 10 pure-CSS GPU compositor nodes
// and unmount completely on background tabs, software GPUs, low-power, mobile, reduced-motion, or forced-colors.
import { type CSSProperties, type ReactElement, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { readVfxCapabilities, subscribeVfxCapabilities, updateVfxTelemetry } from './capabilities'
import { useForgeTorchlight } from './TorchLayer'

const HOST_ID = 'poe2-vfx-host'

interface EmberSpec {
  readonly id: string
  readonly leftPct: number
  readonly sizePx: number
  readonly durSec: number
  readonly delaySec: number
  readonly swayPx: number
  readonly alpha: number
  readonly warm: boolean
}

// 10 deterministic top-band embers biased gently across margins and hearth crown
const EMBER_SPECS: readonly EmberSpec[] = [
  {
    id: 'e0',
    leftPct: 6,
    sizePx: 7,
    durSec: 13,
    delaySec: -1.4,
    swayPx: 14,
    alpha: 0.44,
    warm: false,
  },
  {
    id: 'e1',
    leftPct: 14,
    sizePx: 9,
    durSec: 16,
    delaySec: -6.2,
    swayPx: -16,
    alpha: 0.52,
    warm: true,
  },
  {
    id: 'e2',
    leftPct: 23,
    sizePx: 6,
    durSec: 12,
    delaySec: -9.1,
    swayPx: 11,
    alpha: 0.38,
    warm: false,
  },
  {
    id: 'e3',
    leftPct: 35,
    sizePx: 8,
    durSec: 18,
    delaySec: -3.7,
    swayPx: -12,
    alpha: 0.42,
    warm: false,
  },
  {
    id: 'e4',
    leftPct: 47,
    sizePx: 10,
    durSec: 15,
    delaySec: -11.3,
    swayPx: 15,
    alpha: 0.48,
    warm: true,
  },
  {
    id: 'e5',
    leftPct: 58,
    sizePx: 7,
    durSec: 14,
    delaySec: -5.0,
    swayPx: -13,
    alpha: 0.4,
    warm: false,
  },
  {
    id: 'e6',
    leftPct: 70,
    sizePx: 9,
    durSec: 17,
    delaySec: -8.4,
    swayPx: 16,
    alpha: 0.5,
    warm: false,
  },
  {
    id: 'e7',
    leftPct: 79,
    sizePx: 8,
    durSec: 13,
    delaySec: -2.6,
    swayPx: -15,
    alpha: 0.46,
    warm: true,
  },
  {
    id: 'e8',
    leftPct: 87,
    sizePx: 7,
    durSec: 19,
    delaySec: -13.2,
    swayPx: 12,
    alpha: 0.42,
    warm: false,
  },
  {
    id: 'e9',
    leftPct: 94,
    sizePx: 10,
    durSec: 15,
    delaySec: -7.5,
    swayPx: -14,
    alpha: 0.54,
    warm: false,
  },
]

let hostRefCount = 0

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

function emberStyle(spec: EmberSpec): CSSProperties {
  return {
    '--ember-x': `${spec.leftPct}%`,
    '--ember-size': `${spec.sizePx}px`,
    '--ember-dur': `${spec.durSec}s`,
    '--ember-delay': `${spec.delaySec}s`,
    '--ember-sway': `${spec.swayPx}px`,
    '--ember-alpha': String(spec.alpha),
  } as CSSProperties
}

export function ForgeAtmosphere(): ReactElement | null {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const [caps, setCaps] = useState(() => readVfxCapabilities())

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
      document.documentElement.dataset.vfxTier = caps.canTrackTorch ? 'full' : 'reduced'
    }
    if (host) {
      host.dataset.vfxEmbers = caps.canAnimateEmbers ? 'active' : 'static'
    }
    updateVfxTelemetry({
      activeLoops: 0,
      emberMode: caps.canAnimateEmbers ? 'css' : 'static',
      emberCount: caps.canAnimateEmbers ? EMBER_SPECS.length : 0,
      running: caps.canAnimateEmbers,
      reducedMotion: caps.reducedMotion,
      forcedColors: caps.forcedColors,
      lowPower: caps.lowPower,
      softwareGpu: caps.softwareGpu,
    })

    return () => {
      updateVfxTelemetry({
        activeLoops: 0,
        emberMode: 'static',
        emberCount: 0,
        running: false,
      })
    }
  }, [
    caps.canAnimateEmbers,
    caps.canTrackTorch,
    caps.reducedMotion,
    caps.forcedColors,
    caps.lowPower,
    caps.softwareGpu,
    host,
  ])

  if (!host) return null

  return createPortal(
    <>
      <div className="vfx-hearth-glow" />
      {caps.canAnimateEmbers ? (
        <div className="vfx-embers-band">
          {EMBER_SPECS.map((spec) => (
            <span
              key={spec.id}
              className={spec.warm ? 'vfx-ember vfx-ember--warm' : 'vfx-ember'}
              style={emberStyle(spec)}
            />
          ))}
        </div>
      ) : null}
    </>,
    host,
  )
}
