// 母题「符文菱结」几何唯一源（spec §4.5）：自绘路径，四块平涂刻面，不用渐变。
// 只用可擦除语法，不导入任何模块：Node 直接加载，apps/site 经 exports 引用。

/** 平涂刻面：[填充色, SVG path d] */
export type Facet = readonly [fill: string, d: string]
export type MotifSymbolName = 'corner' | 'knot' | 'logo' | 'gem' | 'knot-full'

/** 核心底层：外菱 #120a04（半对角线 12.4）+ 四块斜面菱环刻面 + 内暗菱 #140b04（半对角线 6.6），不含宝石（mockup :554-559） */
export const CORE_FACETS: readonly Facet[] = [
  ['#120a04', 'M0-12.4 12.4 0 0 12.4-12.4 0Z'],
  ['#f3d8a2', 'M-11 0 0-11V-6.6L-6.6 0Z'],
  ['#c89a5c', 'M0-11 11 0H6.6L0-6.6Z'],
  ['#5e3c1b', 'M11 0 0 11V6.6L6.6 0Z'],
  ['#94673a', 'M0 11-11 0H-6.6L0 6.6Z'],
  ['#140b04', 'M0-6.6 6.6 0 0 6.6-6.6 0Z'],
]

/** 宝石菱形半对角线（viewBox 单位） */
export const GEM_HALF_DIAGONAL = 4.9
/** 宝石菱形轮廓（遮罩用） */
export const GEM_DIAMOND_PATH = 'M0-4.9 4.9 0 0 4.9-4.9 0Z'
/** 宝石四刻面路径，依次左上、右上、右下、左下（对应 --gem-1..4，mockup :560-563） */
export const GEM_FACET_PATHS = [
  'M0-4.9-4.9 0H0Z',
  'M0-4.9 4.9 0H0Z',
  'M4.9 0 0 4.9V0Z',
  'M-4.9 0 0 4.9V0Z',
] as const
/** 站点琥珀四刻面色，依次 --gem-1..4 */
export const SITE_AMBER = ['#fff0c8', '#e3a24a', '#7a3d0c', '#b36a22'] as const

/** 锻铁展台 1A 悬星白金芯四刻面色，依次 --gem-1..4；与 tokens.css 的 .pt-attr-ext 一致（motif.test.ts 断言） */
export const BRAND_PLATINUM = ['#fffce8', '#efd085', '#9c6c22', '#cf9d44'] as const

/** 1A · 悬星白金芯：黑曜金环底层刻面（viewBox -12.5 -12.5 25 25，纯平涂 path，无渐变 id 冲突） */
export const ORB_1A_RING_FACETS: readonly Facet[] = [
  ['#07080c', 'M0-12A12 12 0 1 0 0 12 12 12 0 1 0 0-12Z'],
  ['#fff4c8', 'M-10.6 0A10.6 10.6 0 0 1 0-10.6V-7.7A7.7 7.7 0 0 0-7.7 0Z'],
  ['#e5b858', 'M0-10.6A10.6 10.6 0 0 1 10.6 0H7.7A7.7 7.7 0 0 0 0-7.7Z'],
  ['#8b5d1c', 'M10.6 0A10.6 10.6 0 0 1 0 10.6V7.7A7.7 7.7 0 0 0 7.7 0Z'],
  ['#cfa044', 'M0 10.6A10.6 10.6 0 0 1-10.6 0H-7.7A7.7 7.7 0 0 0 0 7.7Z'],
  ['#362712', 'M0-7.7A7.7 7.7 0 1 0 0 7.7 7.7 7.7 0 1 0 0-7.7Z'],
  ['#0b0d13', 'M0-7.2A7.2 7.2 0 1 0 0 7.2 7.2 7.2 0 1 0 0-7.2Z'],
]

/** 1A · 悬星白金芯：四芒浮雕星与中心白金棱芯刻面（viewBox -12.5 -12.5 25 25） */
export const ORB_1A_STAR_FACETS: readonly Facet[] = [
  ['#fffbe8', 'M0-8.2V0L-3-3Z'],
  ['#fae096', 'M-8.2 0H0L-3-3Z'],
  ['#e4b556', 'M0-8.2 3-3 0 0Z'],
  ['#be8a32', 'M8.2 0 3-3 0 0Z'],
  ['#cfa044', 'M-8.2 0-3 3 0 0Z'],
  ['#9c6c22', 'M0 8.2-3 3 0 0Z'],
  ['#8f611c', 'M8.2 0H0L3 3Z'],
  ['#634011', 'M0 8.2 3 3 0 0Z'],
  ['#0e1017', 'M0-2.3 2.3 0 0 2.3-2.3 0Z'],
  ['#fff8de', 'M0-1.5 1.5 0 0 1.5-1.5 0Z'],
]

/** 1A · 悬星白金芯完整平涂刻面（页内 CSS data URI 与 CoE Shadow DOM 共用） */
export const ORB_1A_FACETS: readonly Facet[] = [...ORB_1A_RING_FACETS, ...ORB_1A_STAR_FACETS]

/** 16×16 扩展工具栏图标手工像素调色板（逐像素直出无损 RGBA PNG，避免 100% 缩放抗锯齿发糊） */
export const ORB_1A_PIXEL_PALETTE: Readonly<
  Record<string, readonly [r: number, g: number, b: number, a: number]>
> = {
  '.': [0, 0, 0, 0],
  K: [9, 10, 14, 255],
  D: [14, 16, 23, 255],
  B: [154, 104, 34, 255],
  G: [228, 178, 82, 255],
  H: [255, 241, 186, 255],
  W: [255, 252, 238, 255],
}

/** 1A · 悬星白金芯 16×16 逐像素矩阵（1px 黑曜外轮廓 + 淬火古金环 + 四芒星刃 + 白金星芯） */
export const ORB_1A_PIXEL_16: readonly string[] = [
  '....KKKKKKKK....',
  '..KKHHHHGGGGKK..',
  '.KHHGGDDDDGGBBK.',
  '.KHGDDDDDDDDGBK.',
  'KHGDDDDHHDDDDGBK',
  'KHGDDDDHGDDDDGBK',
  'KGGDDDHHGGDDDGBK',
  'KGGDHHWWWWGGDGBK',
  'KGGDGGWWWWBBDGBK',
  'KBGDDDGGBBDDDGBK',
  'KBGDDDDGBDDDDGBK',
  'KBGDDDDBBDDDDBBK',
  '.KBGDDDDDDDDBBK.',
  '.KBBGGDDDDGGBBK.',
  '..KKGGGGBBBBKK..',
  '....KKKKKKKK....',
]

/** 1A · 悬星白金芯 32px 高分屏矢量正文（favicon 与 32px 扩展图标唯一几何源，viewBox 0 0 32 32） */
export const ORB_1A_32_SVG_BODY =
  '<defs>' +
  '<linearGradient id="g32-ring" x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">' +
  '<stop offset="0%" stop-color="#fff4c8"/>' +
  '<stop offset="42%" stop-color="#e5b858"/>' +
  '<stop offset="100%" stop-color="#8b5d1c"/>' +
  '</linearGradient>' +
  '<linearGradient id="g32-tl" x1="8" y1="6" x2="16" y2="16" gradientUnits="userSpaceOnUse">' +
  '<stop offset="0%" stop-color="#ffffff"/>' +
  '<stop offset="100%" stop-color="#f3cd78"/>' +
  '</linearGradient>' +
  '</defs>' +
  '<circle cx="16" cy="16" r="15.2" fill="#07080c"/>' +
  '<circle cx="16" cy="16" r="13.4" fill="url(#g32-ring)"/>' +
  '<circle cx="16" cy="16" r="9.6" fill="#0b0d13"/>' +
  '<circle cx="16" cy="16" r="9.6" fill="none" stroke="#362712" stroke-width="1"/>' +
  '<polygon points="16,5.5 16,16 12.2,12.2" fill="url(#g32-tl)"/>' +
  '<polygon points="5.5,16 16,16 12.2,12.2" fill="#fae096"/>' +
  '<polygon points="16,5.5 19.8,12.2 16,16" fill="#e4b556"/>' +
  '<polygon points="26.5,16 19.8,12.2 16,16" fill="#be8a32"/>' +
  '<polygon points="5.5,16 12.2,19.8 16,16" fill="#cfa044"/>' +
  '<polygon points="16,26.5 12.2,19.8 16,16" fill="#9c6c22"/>' +
  '<polygon points="26.5,16 16,16 19.8,19.8" fill="#8f611c"/>' +
  '<polygon points="16,26.5 19.8,19.8 16,16" fill="#634011"/>' +
  '<polygon points="16,13 19,16 16,19 13,16" fill="#0e1017"/>' +
  '<polygon points="16,14 18,16 16,18 14,16" fill="#fff8de"/>'

/** 1A · 悬星白金芯 128px 金属浮雕矢量正文（48px 与 128px 扩展图标唯一几何源，viewBox 0 0 128 128） */
export const ORB_1A_128_SVG_BODY =
  '<defs>' +
  '<radialGradient id="o-bg" cx="50%" cy="42%" r="54%">' +
  '<stop offset="0%" stop-color="#20232e"/>' +
  '<stop offset="68%" stop-color="#0e1017"/>' +
  '<stop offset="100%" stop-color="#06070a"/>' +
  '</radialGradient>' +
  '<linearGradient id="o-gold-outer" x1="18" y1="10" x2="110" y2="118" gradientUnits="userSpaceOnUse">' +
  '<stop offset="0%" stop-color="#fff2c6"/>' +
  '<stop offset="28%" stop-color="#ecc26b"/>' +
  '<stop offset="64%" stop-color="#b58335"/>' +
  '<stop offset="100%" stop-color="#5e3e14"/>' +
  '</linearGradient>' +
  '<linearGradient id="o-gold-inner" x1="106" y1="22" x2="24" y2="108" gradientUnits="userSpaceOnUse">' +
  '<stop offset="0%" stop-color="#694718"/>' +
  '<stop offset="45%" stop-color="#cfa04b"/>' +
  '<stop offset="100%" stop-color="#fae4a2"/>' +
  '</linearGradient>' +
  '<linearGradient id="o-facet-tl" x1="36" y1="24" x2="64" y2="64" gradientUnits="userSpaceOnUse">' +
  '<stop offset="0%" stop-color="#fff9e2"/>' +
  '<stop offset="100%" stop-color="#efc874"/>' +
  '</linearGradient>' +
  '<linearGradient id="o-facet-tr" x1="64" y1="24" x2="104" y2="64" gradientUnits="userSpaceOnUse">' +
  '<stop offset="0%" stop-color="#e5b85c"/>' +
  '<stop offset="100%" stop-color="#a8772a"/>' +
  '</linearGradient>' +
  '<linearGradient id="o-facet-bl" x1="24" y1="64" x2="64" y2="104" gradientUnits="userSpaceOnUse">' +
  '<stop offset="0%" stop-color="#cf9d44"/>' +
  '<stop offset="100%" stop-color="#8c5f1e"/>' +
  '</linearGradient>' +
  '<linearGradient id="o-facet-br" x1="64" y1="64" x2="104" y2="104" gradientUnits="userSpaceOnUse">' +
  '<stop offset="0%" stop-color="#9a6b24"/>' +
  '<stop offset="100%" stop-color="#53360f"/>' +
  '</linearGradient>' +
  '</defs>' +
  '<circle cx="64" cy="64" r="60" fill="#07080c"/>' +
  '<circle cx="64" cy="64" r="55" fill="url(#o-gold-outer)"/>' +
  '<circle cx="64" cy="64" r="46" fill="#17120c"/>' +
  '<g fill="#f6da92" opacity="0.88">' +
  '<polygon points="64,10 67,18 61,18"/>' +
  '<polygon points="64,118 67,110 61,110"/>' +
  '<polygon points="10,64 18,61 18,67"/>' +
  '<polygon points="118,64 110,61 110,67"/>' +
  '<circle cx="29" cy="29" r="2.6"/>' +
  '<circle cx="99" cy="29" r="2.6"/>' +
  '<circle cx="29" cy="99" r="2.6"/>' +
  '<circle cx="99" cy="99" r="2.6"/>' +
  '</g>' +
  '<circle cx="64" cy="64" r="43" fill="url(#o-gold-inner)"/>' +
  '<circle cx="64" cy="64" r="38" fill="url(#o-bg)"/>' +
  '<circle cx="64" cy="64" r="31" fill="none" stroke="#8a652d" stroke-width="1.2" opacity="0.7"/>' +
  '<polygon points="64,37 72,56 91,64 72,72 64,91 56,72 37,64 56,56" fill="#2c2214" stroke="#856028" stroke-width="1.2" transform="rotate(45 64 64)"/>' +
  '<polygon points="64,19 64,64 49,49" fill="url(#o-facet-tl)"/>' +
  '<polygon points="19,64 64,64 49,49" fill="#f7da8d"/>' +
  '<polygon points="64,19 79,49 64,64" fill="url(#o-facet-tr)"/>' +
  '<polygon points="109,64 79,49 64,64" fill="#c9973e"/>' +
  '<polygon points="19,64 49,79 64,64" fill="url(#o-facet-bl)"/>' +
  '<polygon points="64,109 49,79 64,64" fill="#a87628"/>' +
  '<polygon points="109,64 64,64 79,79" fill="url(#o-facet-br)"/>' +
  '<polygon points="64,109 79,79 64,64" fill="#6b4616"/>' +
  '<polygon points="64,53 75,64 64,75 53,64" fill="#151318" stroke="#f5d586" stroke-width="2"/>' +
  '<polygon points="64,57 71,64 64,71 57,64" fill="#fff3c8"/>'

/** 宝石四刻面：GEM_FACET_PATHS 依次配上 colors 的前四个颜色 */
export function gemFacets(colors: readonly string[]): Facet[] {
  return GEM_FACET_PATHS.map((d, i): Facet => [colors[i] ?? '#000', d])
}

/** 臂：s 单段收尖（分隔线、名称牌扣），xs 短收尖（logo），m 叶瓣 + 收尖（角饰）（mockup :566-583） */
export const ARMS: {
  readonly s: readonly Facet[]
  readonly xs: readonly Facet[]
  readonly m: readonly Facet[]
} = {
  s: [
    ['#120a04', 'M9.5-2.6 31.6 0 9.5 2.6Z'],
    ['#e6c083', 'M10.5-1.7 30 0H10.5Z'],
    ['#7a5530', 'M10.5 1.7 30 0H10.5Z'],
  ],
  xs: [
    ['#120a04', 'M9.5-2.8 23.6 0 9.5 2.8Z'],
    ['#e6c083', 'M10.5-1.9 22.2 0H10.5Z'],
    ['#7a5530', 'M10.5 1.9 22.2 0H10.5Z'],
  ],
  m: [
    ['#120a04', 'M9.4 0Q15.8-6.6 22.4 0 15.8 6.6 9.4 0Z'],
    ['#120a04', 'M21-2.3 34.6 0 21 2.3Z'],
    ['#ecca90', 'M10.8 0Q15.8-5 21 0Z'],
    ['#7f582e', 'M10.8 0Q15.8 5 21 0Z'],
    ['#dcb477', 'M22-1.35 33.2 0H22Z'],
    ['#6c4a27', 'M22 1.35 33.2 0H22Z'],
  ],
}

/** 全形臂在 m 之上追加的刻痕与铆钉（mockup :585-590） */
export const ARM_L_EXTRA: {
  readonly notch: string
  readonly rivet: {
    readonly cx: number
    readonly cy: number
    readonly outerR: number
    readonly innerR: number
  }
  readonly rivetStops: readonly (readonly [offset: number, color: string])[]
} = {
  notch: 'M15.8-2.4V2.4',
  rivet: { cx: 22, cy: 0, outerR: 2.1, innerR: 1.4 },
  rivetStops: [
    [0, '#fff2cc'],
    [0.45, '#c8955a'],
    [1, '#3f2710'],
  ],
}

export interface MotifSymbol {
  /** viewBox 字符串 */
  readonly viewBox: string
  /** 使用哪组臂；'l' 为 m + ARM_L_EXTRA；null 为只有核心 */
  readonly arms: 's' | 'xs' | 'm' | 'l' | null
  /** pair：右臂 + scale(-1 1) 镜像；corner：右臂 + rotate(90) scale(1 -1)；core：无臂 */
  readonly layout: 'pair' | 'corner' | 'core'
  /** 宝石中心在渲染盒内的相对坐标（0–1），用于 --pt-motif-<符号>-gem-x/-y */
  readonly gemCenter: readonly [x: number, y: number]
}

// 宝石中心固定在原点：相对坐标 = -minX / width、-minY / height
function symbol(
  viewBox: string,
  arms: MotifSymbol['arms'],
  layout: MotifSymbol['layout'],
): MotifSymbol {
  const [minX = 0, minY = 0, width = 1, height = 1] = viewBox.split(' ').map(Number)
  return { viewBox, arms, layout, gemCenter: [-minX / width, -minY / height] }
}

export const SYMBOLS: Readonly<Record<MotifSymbolName, MotifSymbol>> = {
  corner: symbol('-12.5 -12.5 47.5 47.5', 'm', 'corner'),
  knot: symbol('-32 -12.5 64 25', 's', 'pair'),
  logo: symbol('-24 -12.5 48 25', 'xs', 'pair'),
  gem: symbol('-12.5 -12.5 25 25', null, 'core'),
  'knot-full': symbol('-35.5 -12.5 71 25', 'l', 'pair'),
}

/** favicon：1A · 悬星白金芯 32×32 高分屏矢量视框 */
export const FAVICON = { viewBox: '0 0 32 32' } as const
