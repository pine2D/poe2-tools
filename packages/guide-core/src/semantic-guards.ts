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

// 只核对短指令开头明确带宾语的动作。同义说法保留，疑似漏译也不阻止阅读或触发补发。
const actions: readonly [RegExp, RegExp, string][] = [
  [
    /^(?:talk|speak) (?:to|with) /i,
    /交[谈談]|[对對][话話]|[谈談][话話]|[说說][话話]|聊|[询詢][问問]|[搭交][话話]|[谈談]一[谈談]/,
    '交谈',
  ],
  [/^pick up /i, /拾|[捡撿]|拿|[领領]取|取回|收集|取得|[获獲]得/, '拾取'],
  [
    /^(?:defeat|kill) (?!count\b|speed\b)/i,
    /[杀殺]|[击擊][败敗倒退破]|打[败敗倒死]|[战戰][胜勝]|消[灭滅]|[讨討]伐|[击擊]斃|解[决決]/,
    '击败',
  ],
  [/^return to /i, /回|返/, '返回'],
]

function missingAction(source: string, output: string) {
  const line = stripListPrefix(source.replace(/〚[+-]\d+〛/g, '')).trim()
  if (line.length > 160 || /[.!?;]\s+\S|\n/.test(line)) return
  for (const [command, translated, action] of actions) {
    const match = command.exec(line)
    if (match && /^(?:[A-Za-z]|〚)/.test(line.slice(match[0].length)) && !translated.test(output))
      return action
  }
}

// 阅读提示和交付核对共用同一组对象线索。出现插槽、符文等时，不能只看到装备就判成换装。
export function equipmentTopic(text: string) {
  if (/\b(?:sockets?|socketing|gems?|runes?|soul cores?)\b/i.test(text)) return '插槽镶嵌'
  if (/\bweapon sets?\b/i.test(text)) return '武器组配置'
  if (
    /\b(?:gear|equipment|weapons?|armou?r|helmets?|boots|gloves|rings?|amulets?|belts?|shields?)\b/i.test(
      text,
    )
  )
    return '更换装备'
  return ''
}

function conflictingAction(block: PreparedBlock, output: string) {
  const source = block.source.replace(/〚[+-]\d+〛/g, '')
  const topic = equipmentTopic(source) || block.topic
  // 只有明确译成另一种操作才提醒。混合指令、装备属性和仅仅未使用某个动词都不作判断。
  const equip = /\b(?:equip|swap in|switch to|put on|wear)\b/i.test(source)
  const slot = /\bslot in\b/i.test(source)
  const wear = /[换換]上|穿戴|穿上/.test(output)
  const socket = /[镶鑲]嵌|嵌入/.test(output)
  const assign = /(?:配置|分配|[绑綁]定).{0,10}武器[组組]/.test(output)
  if (topic === '插槽镶嵌') {
    if (
      !equip &&
      /\bsocket (?:an? |the |your )?(?:rune|gem|soul core)s?\b/i.test(source) &&
      wear &&
      !/[镶鑲嵌]|插入/.test(output)
    )
      return topic
    return
  }
  if (topic === '更换装备' && (equip || slot) && (socket || assign)) return topic
  if (topic === '武器组配置') {
    if (socket && (equip || slot || /\b(?:assign|bind|use|on)\b/i.test(source))) return topic
    if (!equip && /\b(?:assign|bind)\b/i.test(source) && wear && !assign) return topic
  }
}

/** 原文包含怪群/稀有怪密度短语，但译文丢失密度语义（常见于与“稀有度”混淆）。 */
export function hasMissingDensity(block: PreparedBlock, output: string): boolean {
  return DENSITY_PHRASE.test(block.protectedText) && !DENSITY_ZH.test(output)
}

/** 原文句首 Stage 疑似祈使动作（备好/准备某对象），但译文开头直接译成了名词“阶段”。 */
export function hasStageNounMistranslation(block: PreparedBlock, output: string): boolean {
  const srcMatch = stripListPrefix(block.source).match(STAGE_HEAD_EN)
  if (!srcMatch) return false
  const tail = (srcMatch[1] ?? '').replace(/^〚([^〚〛]+)〛/, '$1')
  if (STAGE_NOUN_TAIL.test(tail)) return false
  // 需明确接动词宾语（如 `5-mod ...`、`Overseer ...`），避免对标点或孤词误报。
  if (!/^(?:\d+-mod\b|[A-Za-z])/.test(tail)) return false
  return STAGE_HEAD_ZH.test(stripListPrefix(output))
}

/** 返回定向语义护栏发现的待核对提示；只标提示，不修改译文。 */
export function semanticGuardIssues(block: PreparedBlock, output: string): Issue[] {
  const issues: Issue[] = []
  const action = missingAction(block.source, output)
  if (action)
    issues.push({ kind: 'term-missing', detail: `可能漏译了“${action}”的动作，请核对原文` })
  const conflict = conflictingAction(block, output)
  if (conflict)
    issues.push({ kind: 'term-missing', detail: `原文涉及${conflict}，请核对译文中的操作` })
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
