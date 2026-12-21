// 只核对两侧都标出的阶数。繁中译名允许阶数紧跟汉字。
export function gemRankMismatch(en, text) {
  const rank = / (I|II|III|IV|V)$/.exec(en.trim())?.[1]
  const translated = /[\s\u3400-\u9fff]([IV]+)$/.exec(text.trim())?.[1]
  return Boolean(rank && translated && rank !== translated)
}
