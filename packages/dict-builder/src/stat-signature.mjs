// 原始快照保留上游占位供审计。带中文前缀的占位也不能算作可用译文。
export function isStatPlaceholder(en, text) {
  const marker = /\bDNT\b|\bUNUSED\s+Placeholder\b/i
  return en === 'Has UNUSED' || marker.test(en) || marker.test(text)
}

// 英文有效而目标服只给了占位时，保留英文键供正文和划词识别「明确未译」。
// 译文中的占位符顺序不适用于英文原文。
export function guideStatEntries(entries) {
  return entries
    .filter(({ en, inputOnly }) => !inputOnly && !isStatPlaceholder(en, ''))
    .map((s) => (isStatPlaceholder(s.en, s.text) ? { id: s.id, en: s.en, text: s.en } : s))
}
