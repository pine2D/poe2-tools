// Zero-Paint pure-GPU cursor torchlight layer & single-rAF controller (website-only).
// Writes --fx-x / --fx-y directly onto the leaf .vfx-torch-disc node (O(1) style recalc, zero subtree
// invalidation) and skips occluded [data-vfx-torch-opaque] areas.
import { type ReactElement, useEffect } from 'react'
import { updateVfxTelemetry } from './capabilities'

export function TorchLayer(): ReactElement {
  return (
    <span className="vfx-torch-clip" aria-hidden="true">
      <span className="vfx-torch-disc" />
    </span>
  )
}

export function useForgeTorchlight(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof document === 'undefined' || typeof window === 'undefined') {
      updateVfxTelemetry({ torchActive: false })
      return
    }

    let rafId: number | null = null
    let scheduled = false
    let litHost: HTMLElement | null = null
    let pendingEvent: { x: number; y: number; target: EventTarget | null } | null = null
    const discCache = new WeakMap<HTMLElement, HTMLElement>()

    const getDisc = (host: HTMLElement): HTMLElement | null => {
      const cached = discCache.get(host)
      if (cached && host.contains(cached)) return cached
      const found = host.querySelector<HTMLElement>(':scope > .vfx-torch-clip > .vfx-torch-disc')
      if (found) discCache.set(host, found)
      return found
    }

    const clearLit = () => {
      if (litHost !== null) {
        delete litHost.dataset.vfxTorchLit
        litHost = null
      }
      updateVfxTelemetry({ torchActive: false })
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

      if (litHost !== null && litHost !== nextHost) {
        delete litHost.dataset.vfxTorchLit
        litHost = null
      }

      if (nextHost === null) {
        updateVfxTelemetry({ torchActive: false })
        return
      }

      const disc = getDisc(nextHost)
      if (disc === null) {
        updateVfxTelemetry({ torchActive: false })
        return
      }

      const rect = nextHost.getBoundingClientRect()
      const rx = ev.x - rect.left
      const ry = ev.y - rect.top
      // Write directly onto leaf disc node (zero children -> O(1) style recalc)
      disc.style.setProperty('--fx-x', `${rx.toFixed(1)}px`)
      disc.style.setProperty('--fx-y', `${ry.toFixed(1)}px`)
      if (nextHost.dataset.vfxTorchLit !== 'true') {
        nextHost.dataset.vfxTorchLit = 'true'
      }
      litHost = nextHost
      updateVfxTelemetry({ torchActive: true })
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
    window.addEventListener('scroll', onLeave, { passive: true, capture: true })

    return () => {
      document.removeEventListener('pointermove', onPointerMove)
      rootEl?.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      window.removeEventListener('scroll', onLeave, { capture: true })
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      clearLit()
    }
  }, [enabled])
}
