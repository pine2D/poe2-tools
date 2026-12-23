// 搜索候选示意（l1demo__ 类）的示例数据：首页对照带右段与扩展介绍页“确认生效”共用，两页不各写一份。
// 示例逐字取自扩展的国服词缀表，由 l1Demo.test.ts 核对。
export const L1_DEMO_QUERY = '抗性'

export const L1_DEMO_CANDIDATES = [
  ['冰霜抗性 #%', '#% to Cold Resistance'],
  ['火焰抗性 #%', '#% to Fire Resistance'],
  ['闪电抗性 #%', '#% to Lightning Resistance'],
] as const satisfies readonly (readonly [zh: string, en: string])[]

// 示意里搜索框上方的标签：扩展生效时原站标签 “Search modifiers for this base” 显示的译名，
// 逐字取自 data/l10n/coe-beta/ui.zh-CN.json（l1Demo.test.ts 核对）；真站把标签浮在框内左上角，示意仍画在框上方
export const L1_DEMO_LABEL = '搜索此基底的词缀'

// 示意 figure 的图注说明（L1DemoCaption 的文案），两页同一句
export const L1_DEMO_CAPTION = '中文助手的搜索候选 · 自绘示意，不是 CoE 截图'
