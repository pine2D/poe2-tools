// spec §4.3 对比度门禁用到的组件色值唯一出处（spec §5.5、§5.7、§5.8）。
// tokens.test.ts 与 component-css.test.ts 共用；不导入任何本地模块。

export const NAMEPLATE_VARIANTS = {
  base: {
    p: ['#31291d', '#211b14', '#16120d'],
    glow: ['#f2c456', 0.1] as const,
    edge: '#6e5634',
    name: '#efe6d2',
    name2: '#c8bc9f',
  },
  rare: {
    p: ['#4b3714', '#291e0a', '#140e06'],
    glow: ['#f2c456', 0.16] as const,
    edge: '#c89742',
    name: '#f6e776',
    name2: '#ddd3be',
  },
  magic: {
    p: ['#1e285c', '#12183b', '#090c1e'],
    glow: ['#8894ff', 0.16] as const,
    edge: '#6e79e0',
    name: '#c0c6ff',
    name2: '#cdd3f2',
  },
  unique: {
    p: ['#4c210c', '#2b1206', '#160903'],
    glow: ['#f28c44', 0.16] as const,
    edge: '#cf6f32',
    name: '#ffb073',
    name2: '#e8c1a4',
  },
  normal: {
    p: ['#2b2e36', '#181a20', '#0e1014'],
    glow: ['#e8e3d8', 0.12] as const,
    edge: '#7b859a',
    name: '#e8e3d8',
    name2: '#c2bcb0',
  },
  gem: {
    p: ['#261f17', '#1b1611', '#12100c'],
    glow: ['#49c9bd', 0.12] as const,
    edge: '#1ba29b',
    name: '#49c9bd',
    name2: '#9cd3cf',
  },
  collapsed: {
    p: ['#31291d', '#211b14', '#16120d'],
    glow: ['#f2c456', 0.1] as const,
    edge: '#6e5634',
    name: '#efe6d2',
    name2: '#c8bc9f',
  },
} as const

export const TAB_COLORS = {
  idleStops: ['#232733', '#151821'],
  selectedStops: ['#4b3616', '#24190a'],
  selectedText: '#fff6e0',
} as const

export const FORGE_COLORS = {
  text: '#fff6e0',
  midStops: [
    '#aa2e25',
    '#7f1914',
    '#580f0c',
    '#721712',
    '#c2372c',
    '#96201a',
    '#6c1410',
    '#871c16',
  ],
} as const
