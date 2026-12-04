import type { PreparedBlock } from './prepare'
import type { Issue } from './types'

// 明确指代怪群/地图密度的英文短语（在已剥离代码/引号/网址的 protectedText 中检测）。
const DENSITY_PHRASE = /\b(?:rare|monster|mob|pack|enemy|enemies|map|area|league)[-\s]+density\b/i
const DENSITY_ZH = /密度|密集|稀疏|怪群数量|怪物数量|density/i

// 句首 Stage 后接纯编号、罗马数字或常见阶段名词搭配时属于“阶段”标题，不视作祈使动词。
// 注意：编号后紧跟连字符复合词（如 `Stage 5-mod`）属于祈使宾语，不视作“第 5 阶段”。
const STAGE_NOUN_TAIL =
  /^(?:(?:\d+|i{1,3}|iv|v|vi{0,3}|ix|x)(?:$|[\s:：,.)—–])|(?:one|two|three|four|five|six|seven|eight|nine|ten|overview|guide|summary|notes?|breakdown|progression|transition|comparison|checklist|tab|panel|selector|name|title|label|header|section|list|order|goal|setup|plan|gear|tree|skills?|links?|info|details?|requirements?|budget|boss(?:es)?|fight|phase)\b)/i

const LIST_PREFIX = /^(?:[-•·*]\s+|\d+[.)]\s+)/
const STAGE_HEAD_EN = /^Stage[ \t]+(.+)/i
const STAGE_HEAD_ZH = /^(?:第\s*\d*\s*)?阶段(?!性)/

function stripListPrefix(text: string): string {
  return text.trimStart().replace(LIST_PREFIX, '')
}

/** 原文包含怪群/稀有怪密度短语，但译文丢失密度语义（常见于与“稀有度”混淆）。 */
export function hasMissingDensity(block: PreparedBlock, output: string): boolean {
  return DENSITY_PHRASE.test(block.protectedText) && !DENSITY_ZH.test(output)
}

/** 原文句首 Stage 疑似祈使动作（备好/准备某对象），但译文开头直接译成了名词“阶段”。 */
export function hasStageNounMistranslation(block: PreparedBlock, output: string): boolean {
  const srcMatch = stripListPrefix(block.source).match(STAGE_HEAD_EN)
  if (!srcMatch) return false
  const tail = srcMatch[1] ?? ''
  if (STAGE_NOUN_TAIL.test(tail)) return false
  // 需明确接动词宾语（如 `5-mod ...`、`Overseer ...`），避免对标点或孤词误报。
  if (!/^(?:\d+-mod\b|[A-Za-z])/.test(tail)) return false
  return STAGE_HEAD_ZH.test(stripListPrefix(output))
}

/** 返回定向语义护栏发现的待核对提示；只标提示，不修改译文。 */
export function semanticGuardIssues(block: PreparedBlock, output: string): Issue[] {
  const issues: Issue[] = []
  if (hasMissingDensity(block, output)) {
    issues.push({
      kind: 'term-missing',
      detail: '原文含 density（密度）表达，请核对译文是否与“稀有度”混淆。',
    })
  }
  if (hasStageNounMistranslation(block, output)) {
    issues.push({
      kind: 'term-missing',
      detail: '原文句首 Stage 疑似祈使动作（准备/备好），请核对译文是否误译为“阶段”。',
    })
  }
  return issues
}
