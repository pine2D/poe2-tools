export const sites = {
  mobalytics: ['Mobalytics', /^https:\/\/(?:www\.)?mobalytics\.gg\/poe-2\/builds\/[^/?#]+\/?$/],
  maxroll: [
    'Maxroll',
    /^https:\/\/maxroll\.gg\/poe2\/(?:build-guides|resources|guides)\/[^/]+\/?$/,
  ],
  poe2: [
    'poe2.com',
    /^https:\/\/(?:www\.)?poe2\.com\/(?:juice-box|news|guides|builds|articles)\/[^/]+\/?$/,
  ],
  vault: ['PoE Vault', /^https:\/\/(?:www\.)?poe-vault\.com\/poe2\/(?:guides|builds)\/.+/],
  domistae: ['Domistae', /^https:\/\/domistae\.github\.io\/poe2-leveling\/(?:[\w-]+\.html)?$/],
} as const
export type Site = keyof typeof sites
export type ReaderScope =
  | 'npc'
  | 'quest'
  | 'passive'
  | 'ascendancy'
  | 'tooltip'
  | 'equipment'
  | 'support'
  | 'gem-title'
  | 'passive-title'
  | ''
export function guideSite(url: string): Site | null {
  try {
    const u = new URL(url)
    return (
      (Object.keys(sites) as Site[]).find((k) => sites[k][1].test(u.origin + u.pathname)) ?? null
    )
  } catch {
    return null
  }
}
export type Locale = 'zh-CN' | 'zh-TW'
export const localeOf = (v: unknown): Locale => (v === 'zh-TW' ? v : 'zh-CN')
