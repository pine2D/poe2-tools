import type { Locale } from '../guide/sites'

const names: Record<string, [string, string]> = {
  'Ready Stance': ['就绪姿态', '準備姿態'],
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
  Spirit: ['精魂', '精魂'],
  Requires: ['需求', '需求'],
  'Mana Range': ['魔力消耗范围', '魔力消耗範圍'],
  Mana: ['魔力', '魔力'],
  'Cast Time': ['施放时间', '施放時間'],
  Reservation: ['保留', '保留'],
  Rings: ['戒指', '戒指'],
  Amulets: ['项链', '項鍊'],
  Belts: ['腰带', '腰帶'],
  Helmets: ['头盔', '頭盔'],
  'Body Armours': ['胸甲', '胸甲'],
  'Life Flasks': ['生命药剂', '生命藥劑'],
  'Mana Flasks': ['魔力药剂', '魔力藥劑'],
  'Custom Desecrated prefix': ['自定义亵渎前缀', '自訂褻瀆前綴'],
  'Custom Desecrated suffix': ['自定义亵渎后缀', '自訂褻瀆後綴'],
  'Martial Weapon': ['武术武器', '武術武器'],
  'Wand or Staff': ['法杖或长杖', '法杖或長杖'],
  Armour: ['护甲', '護甲'],
  Sceptre: ['权杖', '權杖'],
  Support: ['辅助', '輔助'],
  Trigger: ['触发', '觸發'],
  Minion: ['召唤生物', '召喚物'],
  Buff: ['增益', '增益'],
  Persistent: ['持续', '持續'],
  'Weapon Speed': ['武器速度', '武器速度'],
  'Minimum Range': ['最小范围', '最小範圍'],
  'Maximum Range': ['最大范围', '最大範圍'],
  Physical: ['物理', '物理'],
  Fire: ['火焰', '火焰'],
  Cold: ['冰霜', '冰冷'],
  Lightning: ['闪电', '閃電'],
  Chaos: ['混沌', '混沌'],
  'Physical Damage': ['物理伤害', '物理傷害'],
  'Critical Hit Chance': ['暴击率', '暴擊率'],
  'Attacks per Second': ['每秒攻击次数', '每秒攻擊次數'],
  'Two Hand Swords': ['双手剑', '雙手劍'],
  'Additional Effects From Quality': ['品质额外效果', '品質額外效果'],
  Attack: ['攻击', '攻擊'],
  Sword: ['剑', '劍'],
  Melee: ['近战', '近戰'],
  Strike: ['打击', '打擊'],
  AoE: ['范围', '範圍'],
  Sustained: ['持续', '持續'],
  Duration: ['持续时间', '持續時間'],
  Channelling: ['引导', '引導'],
  Wind: ['风', '風'],
  Str: ['力量', '力量'],
  Dex: ['敏捷', '敏捷'],
  Int: ['智慧', '智慧'],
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
  Weapon: ['武器', '武器'],
  Helmet: ['头盔', '頭盔'],
  'Body Armour': ['胸甲', '胸甲'],
  Gloves: ['手套', '手套'],
  Boots: ['鞋子', '鞋子'],
  Belt: ['腰带', '腰帶'],
  Ring: ['戒指', '戒指'],
  Amulet: ['项链', '項鍊'],
  Flasks: ['药剂', '藥劑'],
  Charms: ['护符', '護符'],
  Jewels: ['珠宝', '珠寶'],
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
    const mana = /^(\d+(?:\.\d+)?|\(\d+(?:\.\d+)?[-–]\d+(?:\.\d+)?\)) mana$/i.exec(s)
    if (mana) return `${mana[1]} 魔力`
    if (/^level | (?:str|dex|int)$/i.test(s)) {
      const requirements = key.split(/,\s*/).map((part) => {
        const level = /^level (\d+|\(\d+[-–]\d+\))$/.exec(part)
        if (level) return `${table.get('level')} ${level[1]}`
        const stat = /^(\d+|\(\d+[-–]\d+\)) (str|dex|int)$/.exec(part)
        if (stat?.[2]) return `${table.get(stat[2])} ${stat[1]}`
        return undefined
      })
      if (requirements.every(Boolean) && (requirements.length > 1 || !/^level \d+$/i.test(s)))
        return requirements.join('、')
    }
    if (key.startsWith('support · ')) {
      const parts = key
        .slice(10)
        .split(/,\s*/)
        .map((t) => table.get(t))
      if (parts.every(Boolean)) return `${table.get('support')} · ${parts.join('、')}`
    }
    if (s.includes(',')) {
      const tags = key.split(/,\s*/).map((t) => table.get(t))
      if (tags.every(Boolean)) return tags.join('、')
    }
    if (/^act \d+$/i.test(s)) return `第 ${s.slice(4)} 章`
    const numbered = /^(main hand set|weapon set|spirit|str|dex|int)\s*(\d+)$/i.exec(key)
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
