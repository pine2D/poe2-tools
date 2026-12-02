// Website-only VFX capability detector & runtime telemetry (zero extension import).
// Unified gate for Canvas embers and GPU cursor torchlight: desktop + fine hover + sufficient cores + non-saveData + visible + no reduced-motion/forced-colors.

interface NetworkInfoLike {
  saveData?: boolean
  addEventListener?: (type: 'change', listener: () => void) => void
  removeEventListener?: (type: 'change', listener: () => void) => void
}

interface NavigatorWithConnection extends Navigator {
  connection?: NetworkInfoLike
}

export interface VfxCapabilities {
  reducedMotion: boolean
  forcedColors: boolean
  wideDesktop: boolean
  fineHover: boolean
  lowPower: boolean
  hidden: boolean
  canAnimateEmbers: boolean
  canTrackTorch: boolean
}

export interface VfxTelemetry {
  activeLoops: number
  frameCount: number
  running: boolean
  torchActive: boolean
  reducedMotion: boolean
  forcedColors: boolean
  lowPower: boolean
}

declare global {
  interface Window {
    __POE2_VFX__?: VfxTelemetry
  }
}

const QUERY_REDUCED = '(prefers-reduced-motion: reduce)'
const QUERY_FORCED = '(forced-colors: active)'
const QUERY_WIDE = '(min-width: 721px)'
const QUERY_FINE = '(hover: hover) and (pointer: fine)'

function matchMediaSafe(query: string): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia(query).matches
}

export function readVfxCapabilities(): VfxCapabilities {
  const reducedMotion = matchMediaSafe(QUERY_REDUCED)
  const forcedColors = matchMediaSafe(QUERY_FORCED)
  const wideDesktop = matchMediaSafe(QUERY_WIDE)
  const fineHover = matchMediaSafe(QUERY_FINE)

  let lowPower = false
  if (typeof navigator !== 'undefined') {
    const cores = navigator.hardwareConcurrency
    if (typeof cores === 'number' && cores > 0 && cores <= 4) {
      lowPower = true
    }
    const conn = (navigator as NavigatorWithConnection).connection
    if (conn?.saveData === true) {
      lowPower = true
    }
  }

  const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
  const allowRealtime =
    !reducedMotion && !forcedColors && wideDesktop && fineHover && !lowPower && !hidden

  return {
    reducedMotion,
    forcedColors,
    wideDesktop,
    fineHover,
    lowPower,
    hidden,
    canAnimateEmbers: allowRealtime,
    canTrackTorch: allowRealtime,
  }
}

const DEFAULT_TELEMETRY: VfxTelemetry = {
  activeLoops: 0,
  frameCount: 0,
  running: false,
  torchActive: false,
  reducedMotion: false,
  forcedColors: false,
  lowPower: false,
}

export function getVfxTelemetry(): VfxTelemetry {
  if (typeof window === 'undefined') return { ...DEFAULT_TELEMETRY }
  if (!window.__POE2_VFX__) {
    window.__POE2_VFX__ = { ...DEFAULT_TELEMETRY }
  }
  return window.__POE2_VFX__
}

export function updateVfxTelemetry(patch: Partial<VfxTelemetry>): VfxTelemetry {
  const current = getVfxTelemetry()
  const next = Object.assign(current, patch)
  if (typeof window !== 'undefined') {
    window.__POE2_VFX__ = next
  }
  return next
}

export function subscribeVfxCapabilities(onChange: (caps: VfxCapabilities) => void): () => void {
  if (typeof window === 'undefined') return () => {}

  const emit = () => onChange(readVfxCapabilities())
  const cleanups: Array<() => void> = []

  if (typeof window.matchMedia === 'function') {
    for (const query of [QUERY_REDUCED, QUERY_FORCED, QUERY_WIDE, QUERY_FINE]) {
      const mql = window.matchMedia(query)
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', emit)
        cleanups.push(() => mql.removeEventListener('change', emit))
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(emit)
        cleanups.push(() => mql.removeListener(emit))
      }
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', emit)
    cleanups.push(() => document.removeEventListener('visibilitychange', emit))
  }

  if (typeof navigator !== 'undefined') {
    const conn = (navigator as NavigatorWithConnection).connection
    if (conn?.addEventListener && conn.removeEventListener) {
      conn.addEventListener('change', emit)
      cleanups.push(() => conn.removeEventListener?.('change', emit))
    }
  }

  return () => {
    for (const fn of cleanups) fn()
  }
}
