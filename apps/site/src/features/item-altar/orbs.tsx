// 首页黑曜展台纯内联矢量雕塑饰件（零位图，完整对齐 v4.5 原型 app-ornaments.js）：
// - ItemPlateWing：40×58 实体金属受光浮雕稀有度双翼
// - RuneSocketGlyph：22×22 圆形铸金符文插槽纹章
// - OrbGlyph：5 颗 44×44 3D 体积光影雕塑通货宝珠（带顶光高光弧与暗部过渡）
// - KeepLockIcon：想保词缀锁标
import { type ReactElement, useId } from 'react'
import type { OrbId } from './inspect'

export { ItemPlateWing } from '../../shared/components/ForgeOrnaments'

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
  const uid = useId()
  if (id === 'chaos') {
    const bodyId = `${uid}-oc-body`
    const coreId = `${uid}-oc-core`
    return (
      <svg width="38" height="38" viewBox="0 0 44 44" fill="none" aria-hidden="true">
        <defs>
          <radialGradient id={bodyId} cx="34%" cy="26%" r="72%">
            <stop offset="0%" stopColor="#f3d28e" />
            <stop offset="32%" stopColor="#a87634" />
            <stop offset="72%" stopColor="#4c3114" />
            <stop offset="100%" stopColor="#190e06" />
          </radialGradient>
          <radialGradient id={coreId} cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#4a241b" />
            <stop offset="100%" stopColor="#140907" />
          </radialGradient>
        </defs>
        <circle cx="22" cy="22" r="19" fill={`url(#${bodyId})`} stroke="#090604" strokeWidth="2" />
        <circle
          cx="22"
          cy="22"
          r="14.5"
          fill={`url(#${coreId})`}
          stroke="#d9aa56"
          strokeWidth="1.3"
        />
        <path
          d="M13,18 C15.5,13.5 19,12.5 22,12.5 C25,12.5 28.5,13.5 31,18"
          stroke="#f0c978"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M13.5,27 C16.5,24 27.5,24 30.5,27"
          stroke="#c89443"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M16,30.5 C19,28.5 25,28.5 28,30.5"
          stroke="#875c24"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <g className="altar-orb__core">
          <circle cx="17.2" cy="20.4" r="2.6" fill="#ff6a56" />
          <circle cx="16.6" cy="19.6" r="1" fill="#fff2d6" />
          <circle cx="26.8" cy="20.4" r="2.6" fill="#ff6a56" />
          <circle cx="26.2" cy="19.6" r="1" fill="#fff2d6" />
        </g>
        <ellipse
          cx="16"
          cy="11"
          rx="6"
          ry="2.2"
          transform="rotate(-24 16 11)"
          fill="#fff5d4"
          opacity="0.38"
        />
      </svg>
    )
  }
  if (id === 'exalt') {
    const bodyId = `${uid}-oe-body`
    const gemId = `${uid}-oe-gem`
    return (
      <svg width="38" height="38" viewBox="0 0 44 44" fill="none" aria-hidden="true">
        <defs>
          <radialGradient id={bodyId} cx="32%" cy="24%" r="72%">
            <stop offset="0%" stopColor="#fff6cc" />
            <stop offset="32%" stopColor="#e2b451" />
            <stop offset="72%" stopColor="#7c541a" />
            <stop offset="100%" stopColor="#281806" />
          </radialGradient>
          <radialGradient id={gemId} cx="35%" cy="30%" r="68%">
            <stop offset="0%" stopColor="#d2ffdc" />
            <stop offset="45%" stopColor="#48c46b" />
            <stop offset="100%" stopColor="#114021" />
          </radialGradient>
        </defs>
        <circle cx="22" cy="22" r="19" fill={`url(#${bodyId})`} stroke="#0a0704" strokeWidth="2" />
        <circle cx="22" cy="22" r="14.2" fill="#211608" stroke="#f7da8c" strokeWidth="1.3" />
        <polygon
          points="22,8 33,22 22,36 11,22"
          fill={`url(#${bodyId})`}
          stroke="#120c05"
          strokeWidth="1.3"
        />
        <polygon points="22,12 29,22 22,32 15,22" fill="#2e1f0b" stroke="#fbe6a4" strokeWidth="1" />
        <circle
          className="altar-orb__core"
          cx="22"
          cy="22"
          r="4.6"
          fill={`url(#${gemId})`}
          stroke="#fff3c4"
          strokeWidth="1.2"
        />
        <ellipse
          cx="15"
          cy="11"
          rx="6.5"
          ry="2.3"
          transform="rotate(-26 15 11)"
          fill="#ffffff"
          opacity="0.42"
        />
      </svg>
    )
  }
  if (id === 'annul') {
    const bodyId = `${uid}-oa-body`
    return (
      <svg width="38" height="38" viewBox="0 0 44 44" fill="none" aria-hidden="true">
        <defs>
          <radialGradient id={bodyId} cx="34%" cy="26%" r="70%">
            <stop offset="0%" stopColor="#e8e2d5" />
            <stop offset="34%" stopColor="#8c8378" />
            <stop offset="74%" stopColor="#38343a" />
            <stop offset="100%" stopColor="#100f14" />
          </radialGradient>
        </defs>
        <circle cx="22" cy="22" r="19" fill={`url(#${bodyId})`} stroke="#08080c" strokeWidth="2" />
        <circle cx="22" cy="22" r="13.5" fill="#15121a" stroke="#c8b498" strokeWidth="1.3" />
        <g className="altar-orb__core">
          <circle
            cx="22"
            cy="22"
            r="9"
            fill="none"
            stroke="#f47e6e"
            strokeWidth="1.6"
            strokeDasharray="4 3"
          />
          <path
            d="M15,15 L29,29 M29,15 L15,29"
            stroke="#ffe0da"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path
            d="M15,15 L29,29 M29,15 L15,29"
            stroke="#f47e6e"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
        </g>
        <ellipse
          cx="15.5"
          cy="11"
          rx="6"
          ry="2.1"
          transform="rotate(-24 15.5 11)"
          fill="#ffffff"
          opacity="0.36"
        />
      </svg>
    )
  }
  if (id === 'divine') {
    const bodyId = `${uid}-od-body`
    const auraId = `${uid}-od-aura`
    return (
      <svg width="38" height="38" viewBox="0 0 44 44" fill="none" aria-hidden="true">
        <defs>
          <radialGradient id={bodyId} cx="32%" cy="26%" r="72%">
            <stop offset="0%" stopColor="#fff8e2" />
            <stop offset="36%" stopColor="#d8c18b" />
            <stop offset="72%" stopColor="#5d5244" />
            <stop offset="100%" stopColor="#18171c" />
          </radialGradient>
          <radialGradient id={auraId} cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#9ad8ff" />
            <stop offset="55%" stopColor="#2c5f94" />
            <stop offset="100%" stopColor="#0b1526" />
          </radialGradient>
        </defs>
        <circle cx="22" cy="22" r="19" fill={`url(#${bodyId})`} stroke="#09090d" strokeWidth="2" />
        <circle
          cx="22"
          cy="22"
          r="13.2"
          fill={`url(#${auraId})`}
          stroke="#f6e4b6"
          strokeWidth="1.4"
        />
        <g className="altar-orb__core">
          <polygon
            points="22,10 25.5,18.5 34,22 25.5,25.5 22,34 18.5,25.5 10,22 18.5,18.5"
            fill="#fff7dc"
            stroke="#182538"
            strokeWidth="1"
          />
          <circle cx="22" cy="22" r="2.8" fill="#ffffff" />
        </g>
        <ellipse
          cx="15.5"
          cy="10.8"
          rx="6.2"
          ry="2.2"
          transform="rotate(-25 15.5 10.8)"
          fill="#ffffff"
          opacity="0.45"
        />
      </svg>
    )
  }
  const bodyId = `${uid}-of-body`
  return (
    <svg width="38" height="38" viewBox="0 0 44 44" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id={bodyId} cx="35%" cy="26%" r="72%">
          <stop offset="0%" stopColor="#ffefba" />
          <stop offset="36%" stopColor="#bc8b3b" />
          <stop offset="74%" stopColor="#473317" />
          <stop offset="100%" stopColor="#150f08" />
        </radialGradient>
      </defs>
      <circle cx="22" cy="22" r="19" fill={`url(#${bodyId})`} stroke="#080604" strokeWidth="2" />
      <circle cx="22" cy="22" r="14.5" fill="#18120a" stroke="#e5b860" strokeWidth="1.2" />
      <g className="altar-orb__core">
        <path
          d="M23,6 L26,17 L18,23 L24,38"
          stroke="#fff6cf"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M8,18 L18,23 M36,20 L26,17 M11,31 L18,23"
          stroke="#f0be62"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="21.5" cy="20.5" r="3.2" fill="#ffdf7a" opacity="0.78" />
      </g>
      <ellipse
        cx="15"
        cy="11"
        rx="5.5"
        ry="2"
        transform="rotate(-24 15 11)"
        fill="#fff7d4"
        opacity="0.36"
      />
    </svg>
  )
}

export function RuneSocketGlyph(): ReactElement {
  return (
    <span className="altar-rune-glyph" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
        <circle cx="11" cy="11" r="9.2" fill="#07080c" stroke="#b99047" strokeWidth="1.5" />
        <circle
          cx="11"
          cy="11"
          r="6.4"
          stroke="#4a3c24"
          strokeWidth="0.9"
          strokeDasharray="2.5 2"
        />
        <polygon
          points="11,4.6 15.2,11 11,17.4 6.8,11"
          fill="rgba(218,176,92,0.18)"
          stroke="#efd085"
          strokeWidth="1.1"
        />
        <circle cx="11" cy="11" r="1.6" fill="#fff0be" />
      </svg>
    </span>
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
      <path d="M12 3 5 6v6c0 4.6 3 7.8 7 9 4-1.2 7-4.4 7-9V6l-7-3Z" />
      {locked && <path d="m9.2 12 2 2 3.8-4" fill="none" stroke="#161006" strokeWidth="2.2" />}
    </svg>
  )
}

/** 破裂词缀永久金印（与可点击“想保住”护盾语义区分，传达游戏内不可移除属性） */
export function FractureSealIcon(): ReactElement {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="12,2.5 20.5,12 12,21.5 3.5,12" fill="rgba(236,196,114,0.18)" />
      <path d="M12 6.5 9.8 11.2h4.4L11.5 17.5" stroke="#fff0be" strokeWidth="1.8" />
    </svg>
  )
}
