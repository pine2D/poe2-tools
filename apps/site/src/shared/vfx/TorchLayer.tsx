// Zero-idle-layer pure-GPU cursor torchlight & single-rAF controller (website-only).
// Renders an empty clip host at rest (0 idle .vfx-torch-disc GPU layers); lazily mounts ONE shared leaf
// .vfx-torch-disc node into the currently hovered [data-vfx-torch] host and removes it on leave/opaque/blur/scroll.
import { type ReactElement, useEffect } from 'react'
import { updateVfxTelemetry } from './capabilities'

export function TorchLayer(): ReactElement {
  return <span className="vfx-torch-clip" aria-hidden="true" />
}

export function useForgeTorchlight(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof document === 'undefined' || typeof window === 'undefined') {
      updateVfxTelemetry({ torchActive: false, torchMounted: false })
      return
    }
    updateVfxTelemetry({ torchActive: false, torchMounted: false })

    let rafId: number | null = null
    let scheduled = false
    let litHost: HTMLElement | null = null
    let sharedDisc: HTMLSpanElement | null = null
    let pendingEvent: { x: number; y: number; target: EventTarget | null } | null = null
    const clipCache = new WeakMap<HTMLElement, HTMLElement>()

    const getClip = (host: HTMLElement): HTMLElement | null => {
      const cached = clipCache.get(host)
      if (cached && host.contains(cached)) return cached
      const found = host.querySelector<HTMLElement>(':scope > .vfx-torch-clip')
      if (found) clipCache.set(host, found)
      return found
    }

    const ensureDisc = (): HTMLSpanElement => {
      if (sharedDisc === null) {
        sharedDisc = document.createElement('span')
        sharedDisc.className = 'vfx-torch-disc'
      }
      return sharedDisc
    }

    const clearLit = () => {
      if (litHost !== null) {
        delete litHost.dataset.vfxTorchLit
        litHost = null
      }
      if (sharedDisc !== null && sharedDisc.parentNode !== null) {
        sharedDisc.parentNode.removeChild(sharedDisc)
      }
      updateVfxTelemetry({ torchActive: false, torchMounted: false })
    }

    const flush = () => {
      scheduled = false
      rafId = null
      const ev = pendingEvent
      pendingEvent = null
      if (ev === null) return

      const hit =
        ev.target instanceof Element
          ? ev.target.closest<HTMLElement>('[data-vfx-torch], [data-vfx-torch-opaque]')
          : null
      const nextHost = hit?.hasAttribute('data-vfx-torch') ? hit : null

      if (nextHost === null) {
        clearLit()
        return
      }

      const clip = getClip(nextHost)
      if (clip === null) {
        clearLit()
        return
      }

      if (litHost !== null && litHost !== nextHost) {
        delete litHost.dataset.vfxTorchLit
      }

      const disc = ensureDisc()
      if (disc.parentNode !== clip) {
        clip.appendChild(disc)
      }

      const rect = nextHost.getBoundingClientRect()
      const rx = ev.x - rect.left
      const ry = ev.y - rect.top
      // Write directly onto single leaf disc node (zero children -> O(1) style recalc)
      disc.style.setProperty('--fx-x', `${rx.toFixed(1)}px`)
      disc.style.setProperty('--fx-y', `${ry.toFixed(1)}px`)
      if (nextHost.dataset.vfxTorchLit !== 'true') {
        nextHost.dataset.vfxTorchLit = 'true'
      }
      litHost = nextHost
      updateVfxTelemetry({ torchActive: true, torchMounted: true })
    }

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') {
        clearLit()
        return
      }
      pendingEvent = { x: event.clientX, y: event.clientY, target: event.target }
      if (!scheduled) {
        scheduled = true
        rafId = window.requestAnimationFrame(flush)
      }
    }

    const onLeave = () => {
      pendingEvent = null
      if (scheduled && rafId !== null) {
        window.cancelAnimationFrame(rafId)
      }
      scheduled = false
      rafId = null
      clearLit()
    }

    const rootEl = document.documentElement
    document.addEventListener('pointermove', onPointerMove, { passive: true })
    rootEl?.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)
    window.addEventListener('pagehide', onLeave)
    window.addEventListener('scroll', onLeave, { passive: true, capture: true })

    return () => {
      document.removeEventListener('pointermove', onPointerMove)
      rootEl?.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      window.removeEventListener('pagehide', onLeave)
      window.removeEventListener('scroll', onLeave, { capture: true })
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      clearLit()
      sharedDisc = null
    }
  }, [enabled])
}
