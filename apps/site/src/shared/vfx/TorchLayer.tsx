// Zero-Paint pure-GPU cursor torchlight layer & single-rAF controller (website-only).
// Moves a pre-painted radial disc purely via transform: translate3d() inside an isolated clip layer (z-index: -1),
// guaranteeing 0 Paint / 0 Layout per pointer frame and zero pseudo-element collisions.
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
    let litHost: HTMLElement | null = null
    let pendingEvent: { x: number; y: number; target: EventTarget | null } | null = null

    const clearLit = () => {
      if (litHost !== null) {
        delete litHost.dataset.vfxTorchLit
        litHost = null
      }
      updateVfxTelemetry({ torchActive: false })
    }

    const flush = () => {
      rafId = null
      const ev = pendingEvent
      pendingEvent = null
      if (ev === null) return

      const nextHost =
        ev.target instanceof Element ? ev.target.closest<HTMLElement>('[data-vfx-torch]') : null

      if (litHost !== null && litHost !== nextHost) {
        delete litHost.dataset.vfxTorchLit
        litHost = null
      }

      if (nextHost === null) {
        updateVfxTelemetry({ torchActive: false })
        return
      }

      const rect = nextHost.getBoundingClientRect()
      const rx = ev.x - rect.left
      const ry = ev.y - rect.top
      nextHost.style.setProperty('--fx-x', `${rx.toFixed(1)}px`)
      nextHost.style.setProperty('--fx-y', `${ry.toFixed(1)}px`)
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
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flush)
      }
    }

    const onLeave = () => {
      pendingEvent = null
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      clearLit()
    }

    document.addEventListener('pointermove', onPointerMove, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)

    return () => {
      document.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      clearLit()
    }
  }, [enabled])
}
