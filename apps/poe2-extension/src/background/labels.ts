import type { Locale } from '../guide/sites'

const names: Record<string, [string, string]> = {
  'Build Overview': ['构筑概览', '流派概覽'],
  'Build Variants': ['构筑变体', '流派變體'],
  'Quest Rewards': ['任务奖励', '任務獎勵'],
  'How it Plays': ['玩法', '玩法'],
  'Q & A': ['常见问题', '常見問題'],
  'Collapse Priority': ['收起优先级', '收合優先順序'],
  'Expand Skills': ['展开技能', '展開技能'],
  'Show Rewards': ['显示奖励', '顯示獎勵'],
  'Hide Rewards': ['隐藏奖励', '隱藏獎勵'],
  Choices: ['可选奖励', '可選獎勵'],
  'Skill Points': ['技能点', '技能點數'],
  'Passive Skill Points': ['天赋点', '天賦點數'],
  'Track Build': ['跟踪构筑', '追蹤流派'],
  'Download Build File': ['下载构筑文件', '下載流派檔案'],
  'Loot Filter': ['物品过滤器', '物品篩選器'],
  'Copy Loot Filter Code': ['复制过滤器代码', '複製篩選器代碼'],
  'Download Loot Filter Config': ['下载过滤器配置', '下載篩選器設定檔'],
  'This Link': ['此链接', '此連結'],
  'Back to top': ['返回顶部', '回到頂端'],
  'Copy Code': ['复制代码', '複製代碼'],
  'Build Planner': ['构筑规划器', '流派規劃器'],
  Trade: ['交易', '交易'],
  'Find on PoE2 Trade': ['在 PoE2 交易站查找', '在 PoE2 交易市集搜尋'],
  New: ['新', '新'],
  Level: ['等级', '等級'],
  Character: ['角色', '角色'],
  'Expand Priority': ['展开优先级', '展開優先順序'],
  'Collapse Skills': ['收起技能', '收合技能'],
  'Focus Mode': ['专注模式', '專注模式'],
  Follow: ['关注', '追蹤'],
  Overview: ['概览', '概覽'],
  'Build Guide': ['构筑攻略', '流派攻略'],
  Builds: ['构筑', '流派'],
  Guides: ['攻略', '攻略'],
  Home: ['首页', '首頁'],
  Search: ['搜索', '搜尋'],
  'Log In': ['登录', '登入'],
  'Sign In': ['登录', '登入'],
  'Sign Up': ['注册', '註冊'],
  'Table of Contents': ['目录', '目錄'],
  Contents: ['目录', '目錄'],
  Equipment: ['装备', '裝備'],
  Gear: ['装备', '裝備'],
  'Skill Gems': ['技能宝石', '技能寶石'],
  'Skill Gem': ['技能宝石', '技能寶石'],
  Skills: ['技能', '技能'],
  Gems: ['宝石', '寶石'],
  'Passive Tree': ['天赋树', '天賦樹'],
  'Passive Skill Tree': ['天赋树', '天賦樹'],
  Ascendancy: ['升华', '昇華'],
  Leveling: ['练级', '練等'],
  Endgame: ['终局', '終局'],
  'Early Endgame': ['终局前期', '終局前期'],
  'My Character': ['我的角色', '我的角色'],
  Gameplay: ['玩法', '玩法'],
  'How to Play': ['玩法', '玩法'],
  'How it Works': ['机制说明', '機制說明'],
  'Video Guide': ['视频攻略', '影片攻略'],
  Changelog: ['更新记录', '更新紀錄'],
  'Change Log': ['更新记录', '更新紀錄'],
  'Pros and Cons': ['优缺点', '優缺點'],
  'Strengths and Weaknesses': ['优缺点', '優缺點'],
  Strengths: ['优势', '優勢'],
  Weaknesses: ['劣势', '劣勢'],
  'Main Hand Set': ['主手武器组', '主手武器組'],
  'Weapon Set': ['武器组', '武器組'],
  'Weapon Set 1': ['武器组 1', '武器組 1'],
  'Weapon Set 2': ['武器组 2', '武器組 2'],
  Attributes: ['属性', '屬性'],
  Requirements: ['需求', '需求'],
  Stats: ['属性', '屬性'],
  Notes: ['备注', '備註'],
  Copy: ['复制', '複製'],
  Share: ['分享', '分享'],
  Save: ['保存', '儲存'],
  'Show More': ['展开', '展開'],
  'Show Less': ['收起', '收合'],
  'Expand All': ['全部展开', '全部展開'],
  'Collapse All': ['全部收起', '全部收合'],
  Next: ['下一页', '下一頁'],
  Previous: ['上一页', '上一頁'],
  Act: ['章节', '章節'],
  FAQ: ['常见问题', '常見問題'],
  Campaign: ['剧情', '劇情'],
  'Support Gems': ['辅助宝石', '輔助寶石'],
  'Support Gem Capacity': ['辅助宝石容量', '輔助寶石容量'],
  'Spirit Budget': ['精魂预算', '精魂預算'],
  Resources: ['资源', '資源'],
  Filters: ['筛选', '篩選'],
  Close: ['关闭', '關閉'],
  Updated: ['更新于', '更新於'],
}
export function labels(locale: Locale) {
  const index = locale === 'zh-TW' ? 1 : 0
  const table = new Map(
    Object.entries(names).map(([key, pair]) => [key.toLowerCase(), pair[index]]),
  )
  return (s: string) => {
    const key = s.toLowerCase()
    const exact = table.get(key)
    if (exact) return exact
    if (s.endsWith(':')) {
      const label = table.get(key.slice(0, -1).trim())
      if (label) return `${label}：`
    }
    if (/^act \d+$/i.test(s)) return `第 ${s.slice(4)} 章`
    const numbered = /^(main hand set|weapon set)\s*(\d+)$/i.exec(key)
    if (numbered?.[1]) return `${table.get(numbered[1])} ${numbered[2]}`
    if (/^(?:lvl\.?|level)\s*[\d– -]+$/i.test(s))
      return s.replace(/^[a-z.]+\s*/i, '') + (index ? ' 級' : ' 级')
    return undefined
  }
}

// 仅匹配攻略站的独立控件，避免把作者正文里的普通词当作操作。
const mob: Record<string, [string, string]> = {
  Starter: ['开荒', '拓荒'],
  'End Game': ['终局', '終局'],
  'Speed Leveling': ['快速练级', '快速練等'],
  Verified: ['已验证', '已驗證'],
  By: ['作者', '作者'],
  'Updated on': ['更新于', '更新於'],
  Track: ['跟踪', '追蹤'],
  video: ['视频', '影片'],
  'Equipment Priority': ['装备优先级', '裝備優先順序'],
  'Notable Priority': ['核心天赋优先级', '核心天賦優先順序'],
  'Gem Priority': ['宝石优先级', '寶石優先順序'],
  main: ['主要', '主要'],
  'Character Upgrades': ['角色提升', '角色強化'],
  All: ['全部', '全部'],
  'Not Specified': ['未指定', '未指定'],
  'Check which quests you’ve completed on your character': [
    '勾选此角色已完成的任务',
    '勾選此角色已完成的任務',
  ],
  'Build Planner Export': ['导出构筑规划', '匯出流派規劃'],
  'Export all build variants directly to your game.': [
    '将所有构筑变体导出到游戏。',
    '將所有流派變體匯出至遊戲。',
  ],
  'Path of Building Code': ['PoB 代码', 'PoB 代碼'],
  'Featured Builds': ['精选构筑', '精選流派'],
  'Become a Creator': ['成为创作者', '成為創作者'],
  'Join Creator Program': ['加入创作者计划', '加入創作者計畫'],
  'Want to earn rewards by sharing your builds with your community?': [
    '想通过分享构筑获得奖励吗？',
    '想透過分享流派獲得獎勵嗎？',
  ],
}
export function mobLabel(text: string, locale: Locale) {
  const tw = locale === 'zh-TW'
  if (Object.hasOwn(mob, text)) return mob[text]?.[tw ? 1 : 0]
  const set = /^set (\d+)$/i.exec(text)
  if (set) return `第 ${set[1]} ${tw ? '組' : '组'}`
  const choices = /^(\d+) choices?$/.exec(text)
  if (choices) return `${choices[1]} ${tw ? '個選項' : '个选项'}`
  return undefined
}
