// 跨页面共享的纯内联矢量锻铁雕塑饰件（零位图，对齐 Phase 0 v4.5 原型 app-ornaments.js）：
// - ItemPlateWing：40×58 实体金属受光浮雕稀有度双翼（首页圣物卡 + 构筑配装盘检视卡共用）
// - SlabTopCrest：132×28 做旧锻铁顶部破框扣件（角色配装盘主角展台顶部）
import { type ReactElement, useId } from 'react'

export type WingRarity = 'rare' | 'magic' | 'unique' | 'normal' | 'base' | 'gem' | 'passive'

interface WingPalette {
  hi: string
  mid: string
  dark: string
  gem: string
  rim: string
}

const WING_PALETTES: Record<WingRarity, WingPalette> = {
  rare: { hi: '#fff1b8', mid: '#c89742', dark: '#543912', gem: '#ffe77a', rim: '#160f05' },
  base: { hi: '#fff1b8', mid: '#c89742', dark: '#543912', gem: '#efd085', rim: '#160f05' },
  passive: { hi: '#fff1b8', mid: '#c89742', dark: '#543912', gem: '#e6c667', rim: '#160f05' },
  magic: { hi: '#d6dcff', mid: '#6e79e0', dark: '#242b66', gem: '#9da5ff', rim: '#0a0d24' },
  unique: { hi: '#ffd4a6', mid: '#cf6f32', dark: '#54250b', gem: '#ff9d57', rim: '#1a0a03' },
  gem: { hi: '#bdf7f0', mid: '#3fa99e', dark: '#13403d', gem: '#49c9bd', rim: '#061918' },
  normal: { hi: '#e3dfd6', mid: '#8b8a87', dark: '#36383e', gem: '#d1cec6', rim: '#0d0e12' },
}

export function ItemPlateWing({
  rarity,
  side,
}: {
  rarity: WingRarity
  side: 'left' | 'right'
}): ReactElement {
  const p = WING_PALETTES[rarity]
  const cls =
    side === 'left'
      ? 'pt-nameplate__wing pt-nameplate__wing--l'
      : 'pt-nameplate__wing pt-nameplate__wing--r'
  return (
    <span className={cls} aria-hidden="true">
      <svg viewBox="0 0 40 58" fill="none" aria-hidden="true">
        <path
          d="M38,4 L18,9 L4,29 L18,49 L38,54 L30,42 L18,29 L30,16 Z"
          fill={p.dark}
          stroke={p.rim}
          strokeWidth="1.8"
        />
        <path d="M36,6 L19,11 L8,29 L19,29 L29,16 Z" fill={p.mid} />
        <path d="M36,6 L19,11 L11,24 L21,21 Z" fill={p.hi} opacity="0.88" />
        <path d="M8,29 L19,47 L36,52 L29,42 L19,29 Z" fill={p.dark} />
        <polygon points="16,29 24,20 32,29 24,38" fill={p.rim} stroke={p.mid} strokeWidth="1.4" />
        <polygon points="19,29 24,23 29,29 24,35" fill={p.gem} />
        <polygon points="24,23 29,29 24,29" fill={p.hi} opacity="0.9" />
        <circle cx="7" cy="29" r="3" fill={p.hi} stroke={p.rim} strokeWidth="1.2" />
      </svg>
    </span>
  )
}

export function SlabTopCrest({ className }: { className?: string }): ReactElement {
  const uid = useId()
  const ironId = `${uid}-crest-iron`
  const rubyId = `${uid}-crest-ruby`
  return (
    <span className={className ? `pt-slab-crest ${className}` : 'pt-slab-crest'} aria-hidden="true">
      <svg viewBox="0 0 132 28" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={ironId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e3c07c" />
            <stop offset="32%" stopColor="#6d5d46" />
            <stop offset="72%" stopColor="#2c2f38" />
            <stop offset="100%" stopColor="#101218" />
          </linearGradient>
          <radialGradient id={rubyId} cx="35%" cy="30%" r="65%">
            <stop offset="0%" stopColor="#ff9988" />
            <stop offset="45%" stopColor="#ad251d" />
            <stop offset="100%" stopColor="#350706" />
          </radialGradient>
        </defs>
        <path
          d="M4,19 L36,13 L52,5 L66,1.5 L80,5 L96,13 L128,19 L96,22 L66,26.5 L36,22 Z"
          fill={`url(#${ironId})`}
          stroke="#060709"
          strokeWidth="1.8"
        />
        <path
          d="M22,18 L48,13 L66,6 L84,13 L110,18 L84,20 L66,23 L48,20 Z"
          fill="#14151c"
          stroke="#c8a25f"
          strokeOpacity="0.58"
          strokeWidth="0.9"
        />
        <polygon
          points="66,6.5 74.5,14.5 66,22.5 57.5,14.5"
          fill={`url(#${rubyId})`}
          stroke="#e7c378"
          strokeWidth="1.2"
        />
        <circle cx="38" cy="17" r="2.2" fill="#d8b56d" />
        <circle cx="94" cy="17" r="2.2" fill="#d8b56d" />
      </svg>
    </span>
  )
}
