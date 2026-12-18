function validSources(meta, locale) {
  return (
    meta?.tier === 'primary' &&
    meta.gameVersion === 'unknown' &&
    Array.isArray(meta.sources) &&
    meta.sources.every((s) => /^[0-9a-f]{64}$/.test(s?.sha256)) &&
    ['en', locale].every((lang) => meta.sources.some((s) => s.locale === lang))
  )
}

// 只接收本服和英文成对的官方快照。制作规则版本与这些名称无关。
export function staticNames(data, locale) {
  const { _meta: meta, entries } = data
  if (
    !validSources(meta, locale) ||
    meta.locale !== locale ||
    meta.sources.length !== 2 ||
    !Array.isArray(entries) ||
    !entries.length ||
    meta.count !== entries.length ||
    entries.some(
      (pair) =>
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        pair.some((v) => typeof v !== 'string' || !v.trim()) ||
        !/[\u3400-\u9fff]/.test(pair[1]),
    ) ||
    new Map(entries).size !== entries.length
  )
    throw Error(`${locale} 静态名称或来源不匹配`)
  return entries
}

export function legacyStaticNames(data, locale) {
  const names = data.entries?.[locale]
  if (
    !validSources(data._meta, locale) ||
    !names ||
    typeof names !== 'object' ||
    Array.isArray(names)
  )
    throw Error(`${locale} 历史名称来源不匹配`)
  const entries = Object.entries(names)
  if (
    !entries.length ||
    entries.some(([en, zh]) => !en.trim() || typeof zh !== 'string' || !/[\u3400-\u9fff]/.test(zh))
  )
    throw Error(`${locale} 历史名称缺少译文`)
  return entries
}

// 仅旧快照缺少分类，按当时的规则还原供审计。现行符文按官方分组，宝石不推导通名。
export function guideStaticName(en, runes) {
  return (
    (runes ? runes.has(en) : /\bRune\b/.test(en)) ||
    /^(?:.+['’]s )?Soul Core of |^Idol of |^[A-Za-z]+ Idol$|^Uncut (?:Skill|Spirit|Support) Gem \(Level \d+\)$/.test(
      en,
    )
  )
}

export function guideStaticNames(snapshot, locale) {
  const entries = staticNames(snapshot, locale)
  const names = new Map(entries)
  const runes = snapshot.runes
  if (
    !Array.isArray(runes) ||
    !runes.length ||
    new Set(runes).size !== runes.length ||
    runes.some((en) => !names.has(en))
  )
    throw Error(`${locale} 符文分组与静态名称不匹配`)
  const group = new Set(runes)
  return entries.filter(([en]) => guideStaticName(en, group))
}
