// PoE2 I 键角色配装槽位盘暗刻浮雕剪影（纯 inline SVG，使用 currentColor + 受光微层，零外部位图）。
import type { ReactElement } from 'react'

export type SlotArea =
  | 'weapon'
  | 'helmet'
  | 'amulet'
  | 'offhand'
  | 'ring1'
  | 'body'
  | 'ring2'
  | 'gloves'
  | 'belt'
  | 'boots'
  | 'flask'
  | 'charm'
  | 'generic'

export function SlotSilhouette({ area }: { area: SlotArea }): ReactElement {
  switch (area) {
    case 'weapon':
      return (
        <svg viewBox="0 0 48 96" fill="none" aria-hidden="true">
          <path d="M25,8 L31,19 L27,27 L27,89 L23,89 L23,27 L19,19 Z" fill="#000" opacity="0.5" />
          <path
            d="M24,6 L30,18 L26,26 L26,88 L22,88 L22,26 L18,18 Z"
            fill="currentColor"
            opacity="0.3"
          />
          <path d="M24,6 L24,88 L22,88 L22,26 L18,18 Z" fill="#fff" opacity="0.16" />
          <circle
            cx="24"
            cy="17"
            r="7.5"
            fill="currentColor"
            opacity="0.16"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeOpacity="0.5"
          />
          <circle cx="22.5" cy="15.5" r="2.5" fill="#fff" opacity="0.28" />
          <path
            d="M15,28 L33,28"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            opacity="0.46"
          />
        </svg>
      )
    case 'helmet':
      return (
        <svg viewBox="0 0 56 48" fill="none" aria-hidden="true">
          <path
            d="M15,36 C15,18 21,10 29,10 C37,10 43,18 43,36 L37,42 L29,37 L21,42 Z"
            fill="#000"
            opacity="0.48"
          />
          <path
            d="M14,34 C14,16 20,8 28,8 C36,8 42,16 42,34 L36,40 L28,35 L20,40 Z"
            fill="currentColor"
            opacity="0.28"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeOpacity="0.46"
          />
          <path d="M14,34 C14,16 20,8 28,8 L28,35 L20,40 Z" fill="#fff" opacity="0.12" />
          <path d="M28,10 L28,34 M19,24 L37,24" stroke="#000" strokeWidth="1.8" opacity="0.42" />
        </svg>
      )
    case 'amulet':
      return (
        <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <path
            d="M14,10 C14,22 20,26 24,26 C28,26 34,22 34,10"
            stroke="currentColor"
            strokeWidth="2.2"
            opacity="0.38"
          />
          <polygon
            points="24,22 32,32 24,42 16,32"
            fill="currentColor"
            opacity="0.3"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeOpacity="0.5"
          />
          <polygon points="24,22 24,42 16,32" fill="#fff" opacity="0.18" />
        </svg>
      )
    case 'offhand':
      return (
        <svg viewBox="0 0 48 96" fill="none" aria-hidden="true">
          <path
            d="M11,24 L25,16 L39,24 L37,58 C36,70 30,79 25,84 C20,79 14,70 13,58 Z"
            fill="#000"
            opacity="0.45"
          />
          <path
            d="M10,22 L24,14 L38,22 L36,56 C35,68 29,77 24,82 C19,77 13,68 12,56 Z"
            fill="currentColor"
            opacity="0.26"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeOpacity="0.46"
          />
          <path d="M10,22 L24,14 L24,82 C19,77 13,68 12,56 Z" fill="#fff" opacity="0.13" />
          <polygon
            points="24,30 30,44 24,58 18,44"
            stroke="currentColor"
            strokeWidth="1.5"
            opacity="0.42"
          />
        </svg>
      )
    case 'body':
      return (
        <svg viewBox="0 0 64 84" fill="none" aria-hidden="true">
          <path
            d="M17,12 L26,16 L33,20 L40,16 L49,12 L57,24 L49,32 L49,76 L33,80 L17,76 L17,32 L9,24 Z"
            fill="#000"
            opacity="0.5"
          />
          <path
            d="M16,10 L25,14 L32,18 L39,14 L48,10 L56,22 L48,30 L48,74 L32,78 L16,74 L16,30 L8,22 Z"
            fill="currentColor"
            opacity="0.3"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeOpacity="0.5"
          />
          <path d="M16,10 L25,14 L32,18 L32,78 L16,74 L16,30 L8,22 Z" fill="#fff" opacity="0.14" />
          <path d="M32,18 L32,76 M18,42 L46,42" stroke="#000" strokeWidth="1.8" opacity="0.36" />
        </svg>
      )
    case 'ring1':
    case 'ring2':
      return (
        <svg viewBox="0 0 44 44" fill="none" aria-hidden="true">
          <circle cx="23" cy="25" r="11" stroke="#000" strokeWidth="3.6" opacity="0.45" />
          <circle cx="22" cy="24" r="11" stroke="currentColor" strokeWidth="3.2" opacity="0.44" />
          <polygon points="22,7 28,13 22,19 16,13" fill="currentColor" opacity="0.48" />
          <polygon points="22,7 22,19 16,13" fill="#fff" opacity="0.28" />
        </svg>
      )
    case 'gloves':
      return (
        <svg viewBox="0 0 48 64" fill="none" aria-hidden="true">
          <path
            d="M16,14 L20,14 L20,30 L24,12 L28,12 L28,30 L32,16 L36,16 L36,42 L32,54 L16,54 L12,40 L12,26 L16,26 Z"
            fill="currentColor"
            opacity="0.26"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeOpacity="0.44"
          />
          <path
            d="M16,14 L20,14 L20,30 L24,12 L24,54 L16,54 L12,40 L12,26 L16,26 Z"
            fill="#fff"
            opacity="0.12"
          />
        </svg>
      )
    case 'belt':
      return (
        <svg viewBox="0 0 72 34" fill="none" aria-hidden="true">
          <path
            d="M5,11 L26,11 L26,25 L5,25 C3.5,25 3,23.5 3,22 L3,14 C3,12.5 3.5,11 5,11 Z M46,11 L67,11 C68.5,11 69,12.5 69,14 L69,22 C69,23.5 68.5,25 67,25 L46,25 Z"
            fill="#000"
            opacity="0.45"
          />
          <path
            d="M6,10 L27,10 L27,24 L6,24 C4.5,24 4,22.5 4,21 L4,13 C4,11.5 4.5,10 6,10 Z M45,10 L66,10 C67.5,10 68,11.5 68,13 L68,21 C68,22.5 67.5,24 66,24 L45,24 Z"
            fill="currentColor"
            opacity="0.24"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeOpacity="0.48"
          />
          <path
            d="M11,17 H22 M50,17 H61"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeDasharray="2 3"
            opacity="0.52"
          />
          <circle cx="15" cy="17" r="1.4" fill="#fff" opacity="0.28" />
          <circle cx="57" cy="17" r="1.4" fill="#fff" opacity="0.28" />
          <polygon points="36,4 47,9 47,25 36,30 25,25 25,9" fill="#000" opacity="0.52" />
          <polygon
            points="36,5 46,9.5 46,24.5 36,29 26,24.5 26,9.5"
            fill="currentColor"
            opacity="0.34"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeOpacity="0.62"
          />
          <polygon points="36,5 36,29 26,24.5 26,9.5" fill="#fff" opacity="0.16" />
          <polygon
            points="36,10 41.5,17 36,24 30.5,17"
            fill="#06070a"
            fillOpacity="0.65"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeOpacity="0.6"
          />
          <line x1="31" y1="17" x2="41" y2="17" stroke="#fff" strokeWidth="1.4" opacity="0.42" />
        </svg>
      )
    case 'boots':
      return (
        <svg viewBox="0 0 48 64" fill="none" aria-hidden="true">
          <path
            d="M16,10 L30,10 L30,40 L40,46 L40,54 L14,54 L14,42 Z"
            fill="currentColor"
            opacity="0.26"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeOpacity="0.44"
          />
          <path d="M16,10 L23,10 L23,54 L14,54 L14,42 Z" fill="#fff" opacity="0.12" />
        </svg>
      )
    case 'flask':
      return (
        <svg viewBox="0 0 44 56" fill="none" aria-hidden="true">
          <rect x="17" y="6" width="10" height="8" rx="1.5" fill="currentColor" opacity="0.38" />
          <path
            d="M16,14 L28,14 L34,26 L34,46 C34,49 31,51 28,51 L16,51 C13,51 10,49 10,46 L10,26 Z"
            fill="currentColor"
            opacity="0.26"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeOpacity="0.46"
          />
          <path
            d="M16,14 L22,14 L22,51 L16,51 C13,51 10,49 10,46 L10,26 Z"
            fill="#fff"
            opacity="0.13"
          />
        </svg>
      )
    case 'charm':
      return (
        <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <polygon
            points="24,6 38,16 34,36 24,42 14,36 10,16"
            fill="currentColor"
            opacity="0.26"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeOpacity="0.48"
          />
          <polygon points="24,6 24,42 14,36 10,16" fill="#fff" opacity="0.14" />
          <circle cx="24" cy="23" r="5" stroke="currentColor" strokeWidth="1.6" opacity="0.5" />
        </svg>
      )
    case 'generic':
      return (
        <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <polygon
            points="24,8 40,24 24,40 8,24"
            fill="currentColor"
            opacity="0.26"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeOpacity="0.48"
          />
          <polygon points="24,8 24,40 8,24" fill="#fff" opacity="0.14" />
        </svg>
      )
  }
}

export function areaForInventoryId(inventoryId: string): SlotArea {
  switch (inventoryId) {
    case 'Weapon1':
    case 'Weapon2':
      return 'weapon'
    case 'Offhand1':
    case 'Offhand2':
      return 'offhand'
    case 'Helm1':
      return 'helmet'
    case 'Amulet1':
      return 'amulet'
    case 'BodyArmour1':
      return 'body'
    case 'Ring1':
      return 'ring1'
    case 'Ring2':
      return 'ring2'
    case 'Gloves1':
      return 'gloves'
    case 'Belt1':
      return 'belt'
    case 'Boots1':
      return 'boots'
    case 'Flask1':
      return 'flask'
    case 'Charm1':
      return 'charm'
    default:
      return 'generic'
  }
}
