// 首页黑曜展台纯内联矢量图标：5 枚 PoE2 风格通货槽徽章、符文孔菱形与锁标（零位图）。
import type { ReactElement } from 'react'
import type { OrbId } from './inspect'

export interface OrbMeta {
  id: OrbId
  name: string
  en: string
}

export const ALTAR_ORBS: readonly OrbMeta[] = [
  { id: 'chaos', name: '混沌石', en: 'Chaos Orb' },
  { id: 'exalt', name: '崇高石', en: 'Exalted Orb' },
  { id: 'annul', name: '剥离石', en: 'Orb of Annulment' },
  { id: 'divine', name: '神圣石', en: 'Divine Orb' },
  { id: 'fracture', name: '破裂石', en: 'Fracturing Orb' },
]

export function OrbGlyph({ id }: { id: OrbId }): ReactElement {
  if (id === 'chaos') {
    return (
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
        <defs>
          <radialGradient id="altar-chaos" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#efe1b8" />
            <stop offset="52%" stopColor="#9c7938" />
            <stop offset="100%" stopColor="#3c2a12" />
          </radialGradient>
        </defs>
        <circle
          cx="16"
          cy="16"
          r="13"
          fill="url(#altar-chaos)"
          stroke="#efd085"
          strokeWidth="1.2"
        />
        <path
          d="M11 11.5c1.6-2 8.4-2 10 0M10.5 21c1.8-2.2 9.2-2.2 11 0M16 7v18"
          stroke="#1b1209"
          strokeWidth="1.7"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="12.2" cy="14.5" r="1.5" fill="#1b1209" />
        <circle cx="19.8" cy="14.5" r="1.5" fill="#1b1209" />
      </svg>
    )
  }
  if (id === 'exalt') {
    return (
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
        <defs>
          <radialGradient id="altar-exalt" cx="35%" cy="28%" r="70%">
            <stop offset="0%" stopColor="#fff3c4" />
            <stop offset="55%" stopColor="#c9953c" />
            <stop offset="100%" stopColor="#4f330f" />
          </radialGradient>
        </defs>
        <circle
          cx="16"
          cy="16"
          r="13"
          fill="url(#altar-exalt)"
          stroke="#fbf0cf"
          strokeWidth="1.2"
        />
        <path
          d="M16 6l2.5 7.5L26 16l-7.5 2.5L16 26l-2.5-7.5L6 16l7.5-2.5z"
          fill="#2d1c08"
          fillOpacity="0.55"
        />
        <circle cx="16" cy="16" r="3" fill="#fff3c4" />
      </svg>
    )
  }
  if (id === 'annul') {
    return (
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
        <defs>
          <radialGradient id="altar-annul" cx="35%" cy="28%" r="70%">
            <stop offset="0%" stopColor="#e8eef8" />
            <stop offset="55%" stopColor="#77849c" />
            <stop offset="100%" stopColor="#262c38" />
          </radialGradient>
        </defs>
        <circle
          cx="16"
          cy="16"
          r="13"
          fill="url(#altar-annul)"
          stroke="#c7d1e4"
          strokeWidth="1.2"
        />
        <circle cx="16" cy="16" r="7" fill="none" stroke="#181c24" strokeWidth="2.2" />
        <path d="M11 21L21 11" stroke="#181c24" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    )
  }
  if (id === 'divine') {
    return (
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
        <defs>
          <radialGradient id="altar-divine" cx="35%" cy="25%" r="72%">
            <stop offset="0%" stopColor="#fff8e0" />
            <stop offset="48%" stopColor="#d8b566" />
            <stop offset="100%" stopColor="#5a3b14" />
          </radialGradient>
        </defs>
        <circle
          cx="16"
          cy="16"
          r="13"
          fill="url(#altar-divine)"
          stroke="#fff6e0"
          strokeWidth="1.3"
        />
        <path
          d="M16 6.5v19M9 12.5c2.2-1.8 11.8-1.8 14 0M9 19.5c2.2 1.8 11.8 1.8 14 0"
          fill="none"
          stroke="#2d1d09"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="16" cy="16" r="2.6" fill="#fff8e0" stroke="#2d1d09" strokeWidth="1" />
      </svg>
    )
  }
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <radialGradient id="altar-fracture" cx="35%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#f8e39c" />
          <stop offset="52%" stopColor="#a77d33" />
          <stop offset="100%" stopColor="#31220c" />
        </radialGradient>
      </defs>
      <circle
        cx="16"
        cy="16"
        r="13"
        fill="url(#altar-fracture)"
        stroke="#ecc472"
        strokeWidth="1.2"
      />
      <path
        d="M8 12l6 4-3 8M24 11l-7 5 4 7M15 6l1 10"
        fill="none"
        stroke="#1c1306"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function RuneSocketGlyph(): ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
      <polygon
        points="9,1.5 16.5,9 9,16.5 1.5,9"
        fill="#0b0d12"
        stroke="#9e7738"
        strokeWidth="1.4"
      />
      <polygon
        points="9,4.6 13.4,9 9,13.4 4.6,9"
        fill="#232938"
        stroke="#efd085"
        strokeWidth="0.9"
      />
    </svg>
  )
}

export function KeepLockIcon({ locked }: { locked: boolean }): ReactElement {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill={locked ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="5" y="11" width="14" height="10" rx="1" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  )
}
