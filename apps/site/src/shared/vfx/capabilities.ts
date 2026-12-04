// Website-only VFX capability detector & runtime telemetry (zero extension import).
// Unified gate for top-band pure-CSS embers and lazy single-instance cursor torchlight:
// cheap media/power/visibility gates run first; software GPU probe runs at most once per document and releases its WebGL context immediately.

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
  softwareGpu: boolean
  canAnimateEmbers: boolean
  canTrackTorch: boolean
}

export interface VfxTelemetry {
  activeLoops: number
  emberMode: 'css' | 'static'
  emberCount: number
  running: boolean
  torchActive: boolean
  torchMounted: boolean
  reducedMotion: boolean
  forcedColors: boolean
  lowPower: boolean
  softwareGpu: boolean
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
const SOFTWARE_RENDERER_RE =
  /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render|mesa offscreen|subzero/i

let cachedSoftwareGpu: boolean | null = null

export function resetVfxProbeCacheForTest(): void {
  cachedSoftwareGpu = null
}

function matchMediaSafe(query: string): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia(query).matches
}

// Single-shot per-document probe: invoked ONLY after all cheap desktop/power/visibility gates pass.
// Immediately destroys the temporary WebGL context via WEBGL_lose_context; falls back to static when unverifiable.
function detectSoftwareGpuOnce(): boolean {
  if (cachedSoftwareGpu !== null) return cachedSoftwareGpu
  if (typeof document === 'undefined') {
    cachedSoftwareGpu = true
    return true
  }
  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ??
      (canvas.getContext('webgl') as WebGLRenderingContext | null)
    if (!gl) {
      cachedSoftwareGpu = true
      return true
    }
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info') as {
      UNMASKED_RENDERER_WEBGL: number
    } | null
    const rawRenderer = debugExt
      ? gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER)
    const renderer = typeof rawRenderer === 'string' ? rawRenderer.trim() : ''
    cachedSoftwareGpu = renderer === '' || SOFTWARE_RENDERER_RE.test(renderer)
    return cachedSoftwareGpu
  } catch {
    cachedSoftwareGpu = true
    return true
  } finally {
    try {
      const loseExt = gl?.getExtension('WEBGL_lose_context') as {
        loseContext?: () => void
      } | null
      loseExt?.loseContext?.()
    } catch {
      // Ignore cleanup failures on stubbed/restricted contexts
    }
  }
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
  const allowInteractive =
    !reducedMotion && !forcedColors && wideDesktop && fineHover && !lowPower && !hidden
  const softwareGpu = allowInteractive ? detectSoftwareGpuOnce() : (cachedSoftwareGpu ?? false)

  return {
    reducedMotion,
    forcedColors,
    wideDesktop,
    fineHover,
    lowPower,
    hidden,
    softwareGpu,
    canAnimateEmbers: allowInteractive && !softwareGpu,
    canTrackTorch: allowInteractive,
  }
}

const DEFAULT_TELEMETRY: VfxTelemetry = {
  activeLoops: 0,
  emberMode: 'static',
  emberCount: 0,
  running: false,
  torchActive: false,
  torchMounted: false,
  reducedMotion: false,
  forcedColors: false,
  lowPower: false,
  softwareGpu: false,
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
