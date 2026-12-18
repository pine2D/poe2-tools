import type { Locale } from '../guide/sites'

// Mobalytics 展示的是实际效果，交易站筛选词有时只有概率版，两者不可互换。
const lines = new Map<string, [string, string]>([
  [
    'whirl forward and perform two slashing strikes. hitting a parried target consumes the debuff to cause an explosion of gore that inflicts bleeding, and expending a frenzy charge to use this skill causes the explosion from every target hit. holding down the skill places you in ready stance, or blood stance if it consumed parried or expended a frenzy charge',
    [
      '向前旋身，挥剑打击两次。击中被招架的目标时，消耗该减益状态并引发血肉爆炸，施加流血。若消耗狂怒球使用此技能，每个被击中的目标都会引发爆炸。按住技能进入就绪姿态。若消耗了被招架状态或狂怒球，则改为进入血之姿态。',
      '向前旋轉並揮劍打擊兩次。擊中受招架的目標時，消耗該減益並引發血肉爆炸，造成流血。若消耗狂怒球施放此技能，每個擊中的目標都會引爆。按住技能可進入準備姿態。若消耗了受招架狀態或狂怒球，則改為進入血腥姿態。',
    ],
  ],
  [
    "perform a warcry, intimidating nearby enemies and empowering subsequent melee attacks to trigger a damaging shockwave on hit. this skill's cooldown can be bypassed by expending an endurance charge",
    [
      '发出战吼，威吓附近的敌人，并强化后续的近战攻击，使其在击中时触发冲击波造成伤害。消耗一个耐力球可以跳过此技能的冷却时间。',
      '發出戰吼威嚇附近敵人，並賦能接下來的近戰攻擊，使其擊中時觸發衝擊波造成傷害。可消耗一顆耐力球跳過此技能的冷卻時間。',
    ],
  ],
  [
    'blocking, attack, sword, melee, aoe, physical, duration, channelling',
    [
      '格挡、攻击、剑类、近战、效果区域、物理、持续时间、吟唱',
      '格擋、攻擊、劍、近戰、範圍效果、物理、持續時間、引導',
    ],
  ],
  [
    'ready your sword to parry the next hit you would take, blocking the hit and retaliating with a quick sweep that leaves enemies off balance, causing them to take massively increased attack damage for a short duration. parrying causes you to accumulate heavy stun buildup. you cannot evade a hit you could parry, but evasion instead grants an equal chance to avoid this heavy stun buildup',
    [
      '举剑招架下一次击中，格挡该次击中并以快速横扫反击，使敌人失衡，短时间内受到的攻击伤害大幅提高。招架会积累重度晕眩值。可招架的击中无法闪避，但闪避几率会转为同等几率避免此次重度晕眩积蓄。',
      '舉劍招架下一次擊中，格擋該次擊中並迅速橫掃反擊，使敵人失去平衡，短時間內受到的攻擊傷害大幅增加。招架會累積重度暈眩值。可招架的擊中無法閃避，但有等同閃避機率的機率避免這次重度暈眩累積。',
    ],
  ],
  [
    'performs an additional main hand hit while dual wielding',
    ['双持时主手额外击中一次', '雙持時主手額外擊中一次'],
  ],
  [
    'causes a shockwave when attacking from ready stance',
    ['在就绪姿态下攻击时产生冲击波', '以準備姿態攻擊時產生衝擊波'],
  ],
  [
    "killing an enemy resets this skill's cooldown if it has no uses available and you are not in stealth",
    [
      '当此技能没有可用次数且你未处于潜行状态时，击败敌人会重置此技能的冷却时间',
      '此技能的可用次數耗盡且你未處於潛行狀態時，擊殺敵人會重置此技能的冷卻時間',
    ],
  ],
  [
    'intimidate enemies in your presence on kill',
    ['击败敌人时威吓在场的敌人', '擊殺時威嚇處於你存在範圍中的敵人'],
  ],
  [
    "modifiers to attack speed also affect this skill's cost",
    ['攻击速度的修饰效果也影响该技能的消耗', '攻擊速度的詞綴也會影響此技能的消耗'],
  ],
  ['cannot be knocked back while channelling', ['持续吟唱时不会被击退', '引導時無法被擊退']],
  ['cannot be stunned while channelling', ['持续吟唱时不会被晕眩', '引導時無法被暈眩']],
  [
    'wind skills which can be boosted by elemental ground surfaces count as being boosted by shocked ground',
    [
      '可被元素地面效果加持的风系技能视作被感电地面加持',
      '可被元素地面強化的疾風技能視為受到感電地面強化',
    ],
  ],
  ['knocks back enemies', ['击退敌人', '擊退敵人']],
  ['cannot apply parried', ['无法施加被招架状态', '無法施加招架狀態']],
  ['inflicts parried on hit', ['击中时施加被招架状态', '擊中時施加招架狀態']],
  [
    'grants a frenzy charge on parried consumption',
    ['消耗被招架状态时获得一个狂怒球', '消耗招架狀態時獲得一顆狂怒球'],
  ],
  [
    'supported skills have twice as many cooldown uses',
    ['被辅助技能的冷却使用次数翻倍', '被輔助技能的冷卻使用次數加倍'],
  ],
  [
    'enemies with blood loss you kill explode',
    ['你击败的失血敌人会爆炸', '你擊殺的失血敵人會爆炸'],
  ],
  ["can't be evaded", ['无法被闪避', '無法被閃避']],
  ['cannot be evaded', ['无法被闪避', '無法被閃避']],
  [
    'supported skills trigger blood nova on attack hit',
    ['被辅助技能的攻击击中时触发鲜血新星', '被輔助技能的攻擊擊中時觸發鮮血新星'],
  ],
  [
    'life leeched by supported skills is not removed at full life',
    ['满血时不会移除被辅助技能的生命偷取效果', '生命全滿時不會移除被輔助技能的生命偷取效果'],
  ],
  [
    'trigger living lightning on dealing lightning damage with supported skill',
    ['被辅助技能造成闪电伤害时触发活体闪电', '被輔助技能造成閃電傷害時觸發活體閃電'],
  ],
  ['converts all evasion rating to armour', ['将所有闪避值转化为护甲', '將所有閃避值轉換為護甲值']],
  ['gain an additional weapon set', ['额外获得一套武器', '額外獲得一組武器']],
])
// 仅替换完整句式，数值、范围和小数沿用原文。
const templates: [RegExp, string, string][] = [
  [
    /^supported skills spend (\d+) rage if possible to deal (\d+)% more damage$/i,
    '怒火足够时，被辅助技能消耗 $1 点怒火，伤害总增 $2%',
    '若盛怒足夠，被輔助技能消耗 $1 點盛怒，造成 $2% 更多傷害',
  ],
  [
    /^supported skills have (\d+)% chance to gain the benefits of this support without spending additional rage$/i,
    '被辅助技能有 $1% 的几率无需额外消耗怒火就能获得此辅助的效果',
    '被輔助技能有 $1% 機率不必額外消耗盛怒就能獲得此輔助的效果',
  ],
  [
    /^supported skills deal (\d+)% more damage per second spent channelling, up to (\d+)%$/i,
    '被辅助技能每持续吟唱一秒，伤害总增 $1%，最多总增 $2%',
    '被輔助技能每引導一秒，造成 $1% 更多傷害，最多 $2%',
  ],
  [
    /^supported skills deal (\d+)% more attack damage to enemies within (\d+(?:\.\d+)?) metres? of you, scaling down to no bonus at (\d+(?:\.\d+)?) metres? or further$/i,
    '被辅助技能对你周围 $2 米内的敌人造成的攻击伤害总增 $1%。加成随距离递减，达到 $3 米时降至零',
    '被輔助技能對你周圍 $2 公尺內的敵人造成 $1% 更多攻擊傷害。加成隨距離遞減，達 $3 公尺時降至零',
  ],
  [
    /^after moving at least (\d+(?:\.\d+)?) metres? during a single use of a supported skill, the rest of that use deals (\d+)% more damage$/i,
    '单次使用被辅助技能期间移动至少 $1 米后，此次使用的后续伤害总增 $2%',
    '單次使用被輔助技能期間移動至少 $1 公尺後，該次使用接下來造成 $2% 更多傷害',
  ],
  [
    /^supported skills gain medved's felling if able to pay the cost of (\d+)% of maximum life per (\d+) rage$/i,
    '每 $2 点怒火需消耗 $1% 的最大生命。若能支付该消耗，被辅助技能获得梅德维德的砍伐',
    '每 $2 點盛怒需消耗 $1% 最大生命。若能支付此消耗，被輔助技能獲得梅德偉的殞落',
  ],
  [
    /^fully breaking armour with supported skills causes affected targets to permanently take (\d+)% increased physical damage, up to (\d+)%$/i,
    '被辅助技能完全粉碎护甲时，目标受到的物理伤害永久提高 $1%，最多提高 $2%',
    '被輔助技能造成完全護甲破壞時，目標承受的物理傷害永久增加 $1%，最多增加 $2%',
  ],
  [
    /^supported skills break (\d+)% more armour$/i,
    '被辅助技能的护甲粉碎量总增 $1%',
    '被輔助技能破壞 $1% 更多護甲',
  ],
  [
    /^hits from sand disks created by supported skills break (\d+) armour$/i,
    '被辅助技能产生的沙盘击中时粉碎 $1 点护甲',
    '被輔助技能創造的沙盤擊中時破壞 $1 點護甲',
  ],
  [
    /^consuming parried with a supported skill causes your next strike or slam to be ancestrally boosted, no more than once every (\d+(?:\.\d+)?) seconds?$/i,
    '被辅助技能消耗被招架状态后，你的下一次打击或猛击获得先祖加持，每 $1 秒最多触发一次',
    '被輔助技能消耗受招架後，你的下一次打擊或重擊受到先祖強化，每 $1 秒最多觸發一次',
  ],
  [
    /^supported skills are ancestrally boosted once every (\d+(?:\.\d+)?) seconds?$/i,
    '被辅助技能每 $1 秒获得一次先祖加持',
    '被輔助技能每 $1 秒受到一次先祖強化',
  ],
  [
    /^(\d+(?:\.\d+)?)% of maximum life recovered on kill while a supported skill is active$/i,
    '被辅助技能激活时，击败敌人回复 $1% 的生命上限',
    '被輔助技能啟用期間，擊殺敵人時恢復 $1% 最大生命',
  ],
  [/^hits inflict (\d+) wind blades?$/i, '击中时施加 $1 层疾风刃', '擊中時施加 $1 層疾風刀刃'],
  [
    /^(\d+)% less movement speed penalty while using supported skills$/i,
    '使用被辅助技能时，移动速度惩罚总降 $1%',
    '使用被輔助技能時，有 $1% 更少移動速度懲罰',
  ],
  [
    /^(\d+)% increased attack speed with swords per enemy killed recently, up to a maximum of (\d+)%$/i,
    '近期每击败一名敌人，剑类攻击速度提高 $1%，最多提高 $2%',
    '近期每擊殺一名敵人，持劍攻擊速度增加 $1%，最多增加 $2%',
  ],
  [
    /^sword skills have (\d+)% increased area of effect per enemy killed recently, up to a maximum of (\d+)%$/i,
    '近期每击败一名敌人，剑类技能的效果区域扩大 $1%，最多扩大 $2%',
    '近期每擊殺一名敵人，劍技能的範圍效果增加 $1%，最多增加 $2%',
  ],
  [
    /^(\d+)% increased critical hit chance with one handed melee weapons$/i,
    '使用单手近战武器时暴击率提高 $1%',
    '使用單手近戰武器時暴擊機率增加 $1%',
  ],
  [
    /^(\d+)% increased area of effect while wielding a two handed melee weapon$/i,
    '持握双手近战武器时效果区域扩大 $1%',
    '持用雙手近戰武器時範圍效果增加 $1%',
  ],
  [
    /^(\d+)% chance to avoid being stunned while channelling$/i,
    '持续吟唱时有 $1% 的几率避免晕眩',
    '引導時有 $1% 機率避免暈眩',
  ],
  [
    /^(\d+)% increased evasion rating if you have hit an enemy recently$/i,
    '若你近期击中过敌人，闪避值提高 $1%',
    '若你近期擊中過敵人，閃避值增加 $1%',
  ],
  [
    /^(\d+)% increased damage with hits against enemies that are on low life$/i,
    '对低血敌人的击中伤害提高 $1%',
    '對處於貧血狀態的敵人，擊中傷害增加 $1%',
  ],
  [
    /^(\d+)% increased damage if you've killed recently$/i,
    '若你近期击败过敌人，伤害提高 $1%',
    '若你近期擊殺過敵人，傷害增加 $1%',
  ],
  [
    /^select (\d+) free weapon mastery for each weapon set$/i,
    '每套武器可免费选择 $1 项武器专精',
    '每組武器可免費選擇 $1 項武器專精',
  ],
  [
    /^martial weapons have (\d+)% reduced attribute requirements$/i,
    '武术武器的属性需求降低 $1%',
    '武術武器的能力值需求減少 $1%',
  ],
  [
    /^(\d+|\(\d+[-–—]\d+\))% increased stun threshold while channelling$/i,
    '持续吟唱时晕眩阈值提高 $1%',
    '引導時暈眩門檻增加 $1%',
  ],
  [
    /^empowers one attack per (\d+) enemy power in range, counting up to (\d+) power$/i,
    '范围内敌人每有 $1 点强度，强化一次攻击，最多计算 $2 点强度',
    '範圍內敵人每有 $1 點強度，賦能一次攻擊，最多計算 $2 點強度',
  ],
  [/^warcry radius is (\d+(?:\.\d+)?) metres?$/i, '战吼半径为 $1 米', '戰吼半徑為 $1 公尺'],
  [/^intimidates enemies for (\d+(?:\.\d+)?) seconds?$/i, '威吓敌人 $1 秒', '威嚇敵人 $1 秒'],
  [
    /^empowered attacks trigger a shockwave on up to the first (\d+) enemies hit$/i,
    '强化攻击对最先击中的至多 $1 个敌人触发冲击波',
    '賦能攻擊對最先擊中的至多 $1 名敵人觸發衝擊波',
  ],
  [
    /^hits and blinds targets within (\d+(?:\.\d+)?) metre radius$/i,
    '击中并致盲半径 $1 米内的目标',
    '擊中並致盲半徑 $1 公尺內的目標',
  ],
  [
    /^blinds unique monsters within (\d+(?:\.\d+)?) metre radius$/i,
    '致盲半径 $1 米内的传奇怪物',
    '致盲半徑 $1 公尺內的傳奇怪物',
  ],
  [
    /^shades have (\d+|\(\d+[-–—]\d+\)) maximum life$/i,
    '幽影的生命上限为 $1',
    '幽影的生命上限為 $1',
  ],
  [
    /^ignite surrounding enemies if overkill damage is at least (\d+)% of enemy's maximum life$/i,
    '若溢出伤害达到敌人生命上限的 $1% 或以上，点燃周围敌人',
    '若溢出傷害達到敵人生命上限的 $1% 以上，點燃周圍敵人',
  ],
  [
    /^ignites as though dealing \+(\d+|\(\d+[-–—]\d+\))% of overkill damage as unscalable fire damage$/i,
    '计算点燃时，视为造成相当于溢出伤害 +$1% 的火焰伤害，该火焰伤害无法被修饰',
    '計算點燃時，視為造成等同溢出傷害 +$1% 的火焰傷害，此火焰傷害無法被調整',
  ],
  [/^([+-]?(?:\(\d+[-–—]\d+\)|\d+)) to all attributes$/i, '$1 全属性', '$1 點全部能力值'],
  [/^has (\(\d+[-–—]\d+\)|\d+) charm slots?$/i, '具有 $1 个咒符栏', '擁有 $1 個護符欄位'],
  [
    /^elemental cyclones gain (\d+)% of damage as damage of the corresponding type$/i,
    '元素旋风获得相当于伤害 $1% 的对应类型伤害',
    '元素旋風獲得等同傷害 $1% 的對應類型傷害',
  ],
  [
    /^\+(\d+(?:\.\d+)?) metres? to melee strike range$/i,
    '近战打击范围 +$1 米',
    '近戰打擊範圍 +$1 公尺',
  ],
  [
    /^shockwave radius is (\([\d.]+-[\d.]+\)|[\d.]+) metres?$/i,
    '震波半径为 $1 米',
    '震波半徑為 $1 公尺',
  ],
  [
    /^grants (\(\d+[-–—]\d+\)|\d+) frenzy charges on parried consumption$/i,
    '消耗被招架状态时获得 $1 个狂怒球',
    '消耗招架狀態時獲得 $1 顆狂怒球',
  ],
  [
    /^converts (\d+)% of physical damage to lightning damage$/i,
    '将 $1% 的物理伤害转化为闪电伤害',
    '將 $1% 的物理傷害轉換為閃電傷害',
  ],
  [/^chains \+(\(\d+[-–—]\d+\)|\d+) times$/i, '连锁次数 +$1', '連鎖次數 +$1'],
  [
    /^can block damage from enemies within (\d+(?:\.\d+)?) metres?$/i,
    '可格挡来自 $1 米内敌人的伤害',
    '可格擋來自 $1 公尺內敵人的傷害',
  ],
  [
    /^can block projectile damage from enemies within (\d+(?:\.\d+)?) metres?$/i,
    '可格挡来自 $1 米内敌人的投射物伤害',
    '可格擋來自 $1 公尺內敵人的投射物傷害',
  ],
  [
    /^lose (\d+(?:\.\d+)?)% of maximum life per rage per second while not losing rage$/i,
    '未失去怒火时，每点怒火每秒使你失去 $1% 的最大生命',
    '未失去盛怒時，每點盛怒每秒使你失去 $1% 最大生命',
  ],
  [
    /^regenerate (\d+(?:\.\d+)?)% of maximum life per second while a supported skill is active$/i,
    '被辅助技能激活时，每秒再生 $1% 的最大生命',
    '被輔助技能啟用時，每秒再生 $1% 最大生命',
  ],
  [
    /^(\d+) to (\d+) added physical damage per (\d+) armour or evasion rating on shield$/i,
    '盾牌上每有 $3 点护甲或闪避值，附加 $1 到 $2 点物理伤害',
    '盾牌上每有 $3 點護甲或閃避值，附加 $1 至 $2 點物理傷害',
  ],
  [
    /^blood and sand enhancements last (\d+(?:\.\d+)?) seconds?$/i,
    '血与沙强化持续 $1 秒',
    '血腥和沙戮強化持續 $1 秒',
  ],
  [
    /^sends out disks every (\d+(?:\.\d+)?) seconds?$/i,
    '每 $1 秒发射一次沙盘',
    '每 $1 秒發射一次沙盤',
  ],
  [
    /^(\d+(?:\.\d+)?|\(\d+[-–—]\d+\))% less attack speed while dual wielding$/i,
    '双持时攻击速度总降 $1%',
    '雙持時有 $1% 更少攻擊速度',
  ],
  [
    /^elemental cyclones gain (\d+)% of damage as extra damage of the corresponding type$/i,
    '元素旋风获得相当于伤害 $1% 的对应类型额外伤害',
    '元素旋風獲得等同傷害 $1% 的對應類型額外傷害',
  ],
  [
    /^(\d+|\(\d+[-–—]\d+\))% reduced movement speed penalty while moving$/i,
    '移动时的移动速度惩罚降低 $1%',
    '移動時的移動速度懲罰減少 $1%',
  ],
  [
    /^(\d+|\(\d+[-–—]\d+\))% reduced movement speed penalty while channelling$/i,
    '持续吟唱时的移动速度惩罚降低 $1%',
    '引導時的移動速度懲罰減少 $1%',
  ],
]
const effects = new Map<string, [string, string]>([
  ['cold and fire damage', ['冰霜和火焰伤害', '冰冷和火焰傷害']],
  ['elemental attack damage', ['元素攻击伤害', '元素攻擊傷害']],
  ['elemental damage', ['元素伤害', '元素傷害']],
  ['area of effect', ['效果区域', '範圍效果']],
  ['area damage', ['范围伤害', '範圍傷害']],
  ['attack area damage', ['攻击范围伤害', '攻擊範圍傷害']],
  ['attack damage while moving', ['移动时的攻击伤害', '移動時的攻擊傷害']],
  ['damage with two handed weapons', ['双手武器伤害', '雙手武器傷害']],
  ['attack speed', ['攻击速度', '攻擊速度']],
  ['cooldown recovery rate', ['冷却回复速度', '冷卻恢復速度']],
  ['melee physical damage', ['近战物理伤害', '近戰物理傷害']],
  ['stun buildup', ['晕眩积蓄', '暈眩累積']],
  ['knockback distance', ['击退距离', '擊退距離']],
  ['chance to shock', ['感电几率', '感電機率']],
  ['damage while dual wielding', ['双持时伤害', '雙持時傷害']],
  ['magnitude of bleeding inflicted', ['施加的流血幅度', '施加的流血幅度']],
  ['magnitude of bleeding you inflict', ['你施加的流血幅度', '你施加的流血幅度']],
  ['magnitude of shock inflicted', ['施加的感电幅度', '施加的感電幅度']],
  ['rage effect', ['怒火效果', '盛怒效果']],
])
const modifiers = new Map<string, [string, string]>([
  ['more', ['总增', '更多']],
  ['less', ['总降', '更少']],
  ['increased', ['提高', '增加']],
  ['reduced', ['降低', '減少']],
])
function effectLine(s: string, tw: boolean) {
  const m =
    /^(?:(supported skills (?:deal|have)|grants|buff grants) )?(\d+(?:\.\d+)?|\(\d+(?:\.\d+)?[-–—]\d+(?:\.\d+)?\))% (more|less|increased|reduced) (.+)$/.exec(
      s,
    )
  if (!m) return
  const [, subject, value, kind, stat] = m
  const effect = effects.get(stat ?? '')?.[tw ? 1 : 0]
  const modifier = modifiers.get(kind ?? '')?.[tw ? 1 : 0]
  if (!effect || !modifier) return
  const supported = subject?.startsWith('supported')
  const buff = subject === 'buff grants'
  if (!tw)
    return `${supported ? '被辅助技能的' : buff ? '增益使' : ''}${effect}${modifier} ${value}%`
  const prefix = supported ? '被輔助技能' : buff ? '增益效果' : ''
  if (kind === 'more' || kind === 'less') {
    const verb = buff
      ? '提供'
      : subject === 'supported skills deal'
        ? '造成'
        : supported
          ? '有'
          : ''
    return `${prefix}${verb} ${value}% ${modifier}${effect}`.trim()
  }
  return `${prefix}${modifier} ${value}% ${effect}`
}
export function gameDetail(text: string, locale: Locale) {
  const tw = locale === 'zh-TW'
  const clean = text.replace(/\s+/g, ' ').replace(/’/g, "'").replace(/\.$/, '').trim()
  const line = lines.get(clean.toLowerCase())
  if (line) return line[tw ? 1 : 0]
  for (const [pattern, cn, taiwan] of templates)
    if (pattern.test(clean)) return clean.replace(pattern, tw ? taiwan : cn)
  return effectLine(clean.toLowerCase(), tw)
}
