import {
  checkTranslation,
  findVerbatim,
  type Issue,
  type PreparedBlock,
  sentenceInitial,
  translatedTerms,
} from '@poe2-tools/guide-core'

// 只提升本段原形、单一宝石译名、句首且在当前技能栏出现的单词。长专名仍交给原匹配器。
export function confirmSkills(block: PreparedBlock, skills: readonly string[] = []) {
  const { source, terms } = block
  if (!skills.length) return terms
  const confirmed = terms.map((t) =>
    t.status === 'hint' &&
    t.kind === 'gem' &&
    skills.includes(t.en) &&
    source.slice(t.start, t.end) === t.en &&
    sentenceInitial(source, t.start) &&
    !/^\s+(?:[A-Z]|(?:of|the|and)\s+[A-Z])/.test(source.slice(t.end))
      ? { ...t, status: 'confirmed' as const }
      : t,
  )
  return confirmed.some((t, i) => t !== terms[i]) ? confirmed : terms
}

// 整个英文名称一起核对。链接、代码、行内控件和较长的未知专名不能拆开替换。
const namePattern =
  /〚[^〚〛]+〛|(?:[\w-]+\.)+[a-zA-Z]{2,}(?:[/?#][^\s，。；、]*)?|(?:(?<=[\u3400-\u9fff]) +)?(?<![\w@#/'’-])[A-Z][\w'’-]*(?:[ \t]+(?:(?:of|the|and|at|to|in|for)\s+)?[A-Z][\w'’-]*)*(?![\w/'’-])(?: +(?=[\u3400-\u9fff]))?/g

// 仅提示较长的多句原文。短指令、缩写、链接和自然合句不单凭句号数量判断。
function possibleOmission(source: string, text: string) {
  const plain = (s: string) => s.replace(/〚[^〚〛]+〛|https?:\/\/\S+|`[^`]*`/g, ' ')
  const english = plain(source)
  const sentences = english.split(/[.!?]+\s+(?=[A-Z])/)
  if (sentences.length < 3) return false
  const words = (s: string) => s.match(/[a-z]+(?:['’-][a-z]+)*/gi)?.length ?? 0
  const count = words(english)
  if (count < 16 || words(sentences.at(-1) ?? '') < 6) return false
  const translated = plain(text)
  const length = translated.match(/[\u3400-\u9fffA-Za-z]/g)?.length ?? 0
  return (
    length > 0 &&
    length <= count * 1.35 &&
    translated.split(/[。！？!?；;]+|\.(?:\s+|$)/).filter((s) => /[\u3400-\u9fffA-Za-z]/.test(s))
      .length < sentences.length
  )
}

// 缓存已还原占位符。只整理能对应到本段词条的空格，不改写检索式、代码或链接。
function localTypography(block: PreparedBlock, text: string) {
  const names = block.restoreTokens?.filter(
    (s, i) => s !== block.tokens[i] && !/[〚〛]/.test(s) && /[\u3400-\u9fff]/.test(s),
  )
  if (!names?.length) return text
  const protectedRanges = findVerbatim(text)
  for (const token of new Set(block.restoreTokens ?? block.tokens)) {
    if (!/[\u3400-\u9fff]/.test(token)) continue
    for (let i = text.indexOf(token); i >= 0; i = text.indexOf(token, i + token.length))
      protectedRanges.push([i, i + token.length])
  }
  return text.replace(/(?<=[\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g, (match, at: number) => {
    if (protectedRanges.some(([a, b]) => a <= at && at < b)) return match
    return names.some((s) => text.endsWith(s, at) || text.startsWith(s, at + match.length))
      ? ''
      : match
  })
}

// 每次交付都从模型原始结果复核，缓存不固化本地修正。缺少依据只提示，不自动重试。
export function reviewTerms(block: PreparedBlock, text: string, checked?: Issue[]) {
  const raw = text
  const { source, terms } = block
  const names = new Map<string, string>()
  const scoped = new Set<string>()
  for (const t of terms) {
    if (source.slice(t.start, t.end) !== t.en) continue
    const className =
      t.kind === 'class' &&
      (t.status === 'confirmed' ||
        (t.status === 'hint' &&
          terms.some(
            (g) =>
              g.kind === 'gem' &&
              g.status === 'confirmed' &&
              g.start > t.end &&
              /^\s+$/.test(source.slice(t.end, g.start)),
          )))
    const skill =
      t.kind === 'gem' &&
      (t.status === 'confirmed' ||
        (t.status === 'hint' &&
          /^Supports?:\s*$/i.test(source.slice(0, t.start)) &&
          /^\s*[-–—]/.test(source.slice(t.end))))
    const scopedName = t.status === 'confirmed' && t.entryId.startsWith('ref:')
    if (scopedName) scoped.add(t.en)
    if (!className && !scopedName && t.kind !== 'gem' && t.status !== 'candidates') continue
    const replacement = className || skill || scopedName ? t.zh : ''
    // 同一段内有不同含义时无法从译文恢复对应关系。
    names.set(t.en, names.has(t.en) && names.get(t.en) !== replacement ? '' : replacement)
  }
  let unresolved: string | undefined
  if (names.size) {
    const protectedRanges = findVerbatim(text)
    text = text.replace(namePattern, (match, start: number) => {
      const name = match.trim()
      if (
        !names.has(name) ||
        protectedRanges.some(([a, b]) => start < b && a < start + match.length)
      )
        return match
      const zh = names.get(name)
      // 仅收紧本地纠正简称时夹在两段汉字之间的空格。
      if (zh) return scoped.has(name) ? zh : match.replace(name, () => zh)
      unresolved ??= name
      return match
    })
    // 译成了其他中文或被省略时也要能核对，不能靠猜测改写中文句子。
    for (const [name, zh] of names) if (zh && !text.includes(zh)) unresolved ??= name
  }
  text = localTypography(block, text)
  const pairs = translatedTerms(text, terms).map((t) => [t.zh, t.en])
  // 技能栏后到或本地已修正了英文名时，以实际显示的文字为准。修饰词的简中规则不适用于双服。
  const issues =
    raw === text && checked
      ? checked
      : checkTranslation(block, text, { missing: [], duplicated: [] }, 'stop')
  const details = issues
    .filter((i) => i.kind !== 'modifier')
    .map((i) => (i.kind === 'url-added' ? '译文多出链接' : i.detail))
  if (possibleOmission(source, text)) details.push('可能漏译，请核对原文')
  const review = details.join('；')
  return {
    text,
    ...(pairs.length ? { terms: pairs } : {}),
    ...(unresolved ? { unresolved } : {}),
    ...(review ? { review } : {}),
  }
}
