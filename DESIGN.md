---
name: PoE2 Tools · 锻铁展台（Obsidian Forge）
description: PoE2 Tools 全端设计规范（黄金组合 B+C+A+D）：暗黑玄武岩与做旧锻铁浮雕、PoE2 玩家肌肉记忆交互、扩展全表面零位图精工与 1A 白金芯图标
colors:
  abyss: "#040507"
  void: "#07080c"
  page: "#0a0b0f"
  surface: "#111319"
  panel: "#161921"
  raised: "#1e222c"
  hover: "#272c38"
  item: "#040406"
  iron-line: "#232732"
  iron-edge: "#353c4a"
  iron-bevel: "#586378"
  control-edge: "#828ca1"
  gold-dim: "#684d23"
  gold-edge: "#9e7738"
  gold-main: "#cc9e4f"
  gold-bright: "#efd085"
  gold-pale: "#fbf0cf"
  crimson-top: "#8f221b"
  crimson-bot: "#580f0c"
  crimson-hover-top: "#a62b22"
  crimson-hover-bot: "#6b1511"
  action-edge: "#e4bf6c"
  crimson-ink: "#fff6e0"
  ink-title: "#f8eed8"
  ink-body: "#e7decb"
  ink-muted: "#b8b2a6"
  ink-dim: "#979287"
  rarity-normal: "#e8e3d8"
  rarity-magic: "#8888ff"
  rarity-rare: "#f6e776"
  rarity-unique: "#e48b48"
  gem: "#49c9bd"
  passive: "#e6c667"
  mod: "#9698ff"
  ok: "#7cd48e"
  warn: "#f0b95b"
  miss: "#f28fb9"
  danger: "#f47e6e"
typography:
  headline:
    fontFamily: '"PoE2 Serif SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif'
    fontSize: "clamp(1.85rem, 3.4vw, 2.95rem)"
    fontWeight: 700
    lineHeight: 1.18
    letterSpacing: "0.04em"
  section-title:
    fontFamily: '"PoE2 Serif SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif'
    fontWeight: 700
  item-en:
    fontFamily: '"PoE2 Cinzel", "Cinzel", Georgia, serif'
    fontWeight: 400
  body:
    fontFamily: 'system-ui, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif'
    fontSize: "15px"
  control:
    fontFamily: 'system-ui, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif'
    fontSize: "14px"
    fontWeight: 600
  reading:
    fontSize: "17px"
    lineHeight: 1.85
  mono:
    fontFamily: 'ui-monospace, "Cascadia Mono", Consolas, monospace'
rounded:
  control: "0px"
  panel: "0px"
components:
  primary-button:
    backgroundColor: "{colors.crimson-top}"
    borderColor: "{colors.action-edge}"
    color: "{colors.crimson-ink}"
    rounded: "{rounded.control}"
  secondary-button:
    backgroundColor: "{colors.raised}"
    borderColor: "{colors.control-edge}"
    color: "{colors.ink-title}"
    rounded: "{rounded.control}"
  panel:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.iron-line}"
    rounded: "{rounded.panel}"
---

# PoE2 Tools 设计规范 · 锻铁展台（Obsidian Forge）

> 状态核对（2026-12-01）：本规范为已获用户封板确认的 **Phase 0 v4.5《锻铁展台》** 全端正式设计真源。当前分支 `feat/obsidian-forge-redesign` 已完成 Phase 1（M0–M6）本地生产迁移候选（网站 `0.14.0` / 扩展 `0.13.0`），尚未推送合并；当前已公开发行的线上基线仍为旧版冷蓝直角 v4（网站 `0.13.0` 与扩展 `0.12.1`，于 2026-11-27 随 `6912536` / `ext-v0.12.1` 部署发布），历史规范完整无损归档于 [v4 完整归档快照](docs/design-system-v4.md) 与 [改版前快照](docs/design-system-pre-v4.md)。实际公开发行状态以合入 `main` 后的 CI、官网下载页与 GitHub Release 为准。

## 规范来源、范围与同步边界

- [PRODUCT.md](PRODUCT.md) 维护产品事实、能力与验收边界；本文为唯一正式视觉与交互规范；[文案规则](docs/ui-copy.md) 维护措辞；[CLAUDE.md](CLAUDE.md) 维护工程、字体、合规与发布约束。
- Phase 0 v4.5 实时交互原型与生成脚本本地保存在被忽略目录 `docs/superpowers/design/poe2-tools-v4/explorations/2026-11-30-obsidian-forge/`，不入库；本文把所有已确认规则沉淀进版本控制。
- Google Stitch 仅保存本文的单向派生 Design System 镜像（项目 `4166812352748156847` / 资产 `assets/16737616565798284336`），用于跨方向发散参考。受 Stitch 原生 Schema 枚举限制（无 `0px`、`system-ui` 与精确暗底映射），详见 [设计工作约定](docs/design-skills.md) 的近似边界说明：任何落地代码一律以本地根 `DESIGN.md` 为准，严禁反向从 Stitch 导出圆角、字体或底色。
- 覆盖范围：网站首页（黑曜装备检视与预兆透视台 + CoE 真实词典中文搜索）、构筑汉化（角色配装槽位盘 + 等级时间轴 + 全阶段总览表）、扩展介绍页、`/craft/` 轻量归档引导页，以及 Chrome 扩展全部表面（弹窗、统一设置中心、CoE 页内自有浮层、攻略阅读侧栏、浅/深宿主页划词气泡）。

## 一、核心设计哲学：黄金组合 `B + C + A + D`

| 维度 | 核心定位 | 落地规则 |
| --- | --- | --- |
| **B · 三级视觉层级** | 拆套娃、定主次，一眼分清主角与工具 | **Tier 1 主角游戏器物**（装备圣物卡、角色配装槽位盘）：穿实感锤纹金属 9-slice 浮雕重框与稀有度受光顶冠；<br>**Tier 2 展台底盘**（首页外工作台）：退为哑光暗石底盘与顶部暖金微边，不套第二层铆钉重框；<br>**Tier 3 次级工具与阅读区**（导出栏、时间轴、Diff、搜索演示、CoE 浮层、扩展全表面）：净暗克制，优先用色调凹槽与左侧语义色条替代密布灰细框。 |
| **A · 锻铁嵌石与炉火顶光** | 告别冷蓝扁平网页盒子，建立 PoE2 游戏自然延伸的器物感 | 页面底盘为暗黑玄武岩纹理 + 顶部暖金/暗红炉火渐变顶光（`body::before` 固定层，不阻塞滚动画布）；标签采用嵌铜铭牌与渐隐铁线；但**装备正文词缀流、表格与长文阅读区坚持纯净深黑底板**，绝不铺设干扰读字的脏纹。 |
| **C · PoE2 玩家肌肉记忆** | 围绕真实刷图、做装、抄 BD 动线重构交互 | 首页合回 **PoE2 Alt 合一鉴装圣物卡**（中文类别/白字/总秒伤/符文孔/前后缀槽位/双值均伤条）+ **3D 通货槽与预兆开关**（混沌/崇高/剥离/神圣/破裂 + 前后缀预兆 + 不可操作前置拦截与破裂门槛提示 + 想保锁预警，零伪造权重）；构筑页还原 **I 键 10 格对称角色配装盘**（双手副手虚影 + 额外合法槽位扩展行 + 全阶段时间轴与总览表 + 同级换装快捷切签 + 真 Diff）；CoE 2–3 候选改为**横排平铺一击消歧并高亮差异词**；攻略侧栏提供**离线零 Key 游戏原版迷你提示卡**与**单击译名即复制**。 |
| **D · 跨端零位图精工与微触感** | 大屏有游戏厚重感，窄窗/扩展与手机轻薄锐利 | **扩展全部视觉表面（360px 弹窗、390px 侧栏、设置页、CoE Shadow DOM、浅/深划词气泡）坚持 100% 零位图**（仅 Chrome manifest 工具栏图标使用 4 张 PNG，界面内部品牌徽标统一用纯内联 SVG/CSS）；动效仅限纯 GPU `transform`/`opacity`（单向一次性 `@keyframes sheenPass`，零鼠标移出倒播，严格服从 `prefers-reduced-motion`）；390px 移动端隐藏外凸菱形铆钉与装饰顶冠，保证装备圣物卡高位进入首屏且零横向溢出。 |

## 二、品牌图标规范（已正式锁定：`1A · 悬星白金芯`）

正式采用方案 1 变体 **`1A · 悬星白金芯`**（黑曜金环 · 通货星印：古金外环 + 1px 纯暗曜石呼吸槽 + 白金十字星芯），淘汰旧版青色菱形宝石图标。

- **多倍分轨生成（杜绝 16px 发糊）**：
  - `16×16`（100% 标准屏工具栏）：纯整数像素网格逐像素雕刻，严禁半像素抗锯齿多层渐变叠加；
  - `32×32`（150%–200% 高分屏工具栏）：独立高分精修版；
  - `48×48` 与 `128×128`（扩展管理页、页头徽标与详情展示）：完整金属斜切浮雕硬币。
- **全端同源与合规校验**：
  - 网站 `apps/site/public/favicon.svg` 与 `packages/ui-theme/src/motif.ts` 同步采用 `1A 白金芯` 几何骨架；
  - 扩展 `apps/poe2-extension/public/icons/icon-{16,32,48,128}.png` 专供浏览器 manifest 图标位，由仓库确定性脚本独立生成，4 个文件须逐字节校验 PNG IHDR 宽高并将 SHA-256 登记至 `docs/data-sources.md`「素材白名单（第 3 类）」。扩展 HTML/CSS 界面内部（含弹窗标题栏）不通过 `<img src>` 或 CSS `url()` 引用 PNG 位图，统一使用内联 SVG/CSS 绘制品牌徽标，确保完全满足 `apps/poe2-extension/scripts/check.mjs` 的资源约束。

## 三、色彩、对比度与层次令牌

### 3.1 核心色板

| 分组 | 语义用途 | 目标色值 |
| --- | --- | --- |
| **黑曜石底盘** | 深渊 / 页底 / 展台 / 工具面板 / 抬起控件 / 悬停 / 纯黑物品底 | `#040507` / `#0a0b0f` / `#111319` / `#161921` / `#1e222c` / `#272c38` / `#040406` |
| **锻铁与古金** | 铁线 / 铁边 / 装饰铁斜切 / **交互控件边 `--control-edge`** / 暗金 / 金边 / 主古金 / 亮金 / 浅金高光 | `#232732` / `#353c4a` / `#586378`（仅装饰斜切） / **`#828ca1`** / `#684d23` / `#9e7738` / `#cc9e4f` / `#efd085` / `#fbf0cf` |
| **主操作（绯红锻金）** | 正常顶→底 / 悬停顶→底 / **主操作外边 `--action-edge`** / 象牙白字 | `#8f221b` → `#580f0c` / 悬停 `#a62b22` → `#6b1511` / 外边 **`#e4bf6c`**（顶棱装饰高光 `#fbe3a2`） / 字 `#fff6e0` |
| **文字阶梯** | 标题 / 正文 / 次要说明 / 弱化辅助（对全部暗底均 ≥ 4.5:1） | `#f8eed8` / `#e7decb` / `#b8b2a6` / `#979287` |
| **游戏原色** | 普通 / 魔法 / 稀有 / 传奇 / 宝石 / 天赋与升华 / 词缀蓝 | `#e8e3d8` / `#8888ff` / `#f6e776` / `#e48b48` / `#49c9bd` / `#e6c667` / `#9698ff` |
| **词缀来源印记** | 破裂锁定 / 工艺 / 亵渎 | `#ecc472` / `#7cc4ff` / `#6ce09e` |
| **状态语义** | 安全就绪 / 预警 / 待核对玫红 / 风险危险 | `#7cd48e` / `#f0b95b` / `#f28fb9` / `#f47e6e` |
| **浅色宿主页气泡** | 羊皮暖白底 / 古金细框 / 绯红主钮 / 深绿复制反馈 | 底 `#faf6ec → #f1e9d8` / 框边 `#826128`（按下 `#6e4d1b`） / 钮 `#8f221b → #580f0c`（亮金边 `#e4bf6c`） / 反馈字 `#14532d` 于 `#dff4e5`（7.9:1） |

### 3.2 对比度与状态表达硬门禁

- **正文对比度**：全部正文与交互文字对所在底色 **≥ 4.5:1**（`#fff6e0` 对 `#8f221b` 为 `8.09:1`、对悬停 `#a62b22` > `6.5:1`；全部 12 组暗底文字色对 6 级暗底含 `#272c38` 均 ≥ 4.5:1；CoE `--ext-ink` 对 8 种实测 CoE 底色均 ≥ 4.5:1）。
- **交互边界对比度**：所有交互控件边界与焦点环对所在底色 **≥ 3:1**——主按钮外边 `--action-edge: #e4bf6c` 对正常红顶 `#8f221b` 为 `4.96:1`、对悬停红顶 `#a62b22` 为 `4.00:1`、对 `#272c38` 为 `7.96:1`；普通控件边 `--control-edge: #828ca1` 对全部 7 级暗底最低 `4.13:1`。装饰铁边 `#586378` / `#353c4a` / `#232732` 只作内侧斜切或纯分隔线，不承担交互边界角色。
- 状态与稀有度绝不只靠颜色区分，必须同时提供文字标签、图标形状或左侧语义色条；键盘焦点（`:focus-visible`）保持清晰亮金高对比外环且不可被父容器裁切。

## 四、材质、实感 9-slice 边框与零位图降级边界

- **网站专属实感素材（原创 MIT，不进入扩展包）**：
  - 5 套 `240×240` 实感锤纹金属 9-slice PNG（约 20–21 KB/张）：`weathered-iron-frame.png`（角色配装盘做旧氧化锻铁框）、`forged-iron-frame.png`（普通）与 `rarity-{rare,magic,unique}-frame.png`（稀有/魔法/传奇装备圣物卡）；由自研脚本基于原创锻铁纹理 + 顶左炉火斜角法线光照 + 平滑垂直包浆 + 柔光圆顶铆钉生成，严禁矢量漫画粗黑描边。
  - 3 张精磨背景纹理：`basalt-stone.jpg`（页底玄武岩，仅挂 `body::before` 固定层）、`forged-iron.jpg`（顶栏与主角板面底纹）、`paperdoll-altar.jpg`（角色配装盘哥特石雕祭坛底图）。
  - **合规登记要求（M1/M2）**：上述 8 张网站素材与 4 张扩展图标（共 12 项第 3 类素材）须逐个在 `docs/data-sources.md` 登记原始生成出处（原创自生、非 GGG/腾讯/CoE IP）、仓库相对路径与 64 位 SHA-256，并同步更新 `packages/ui-theme/src/compliance.test.ts` 的预期键集，继续执行仓库/产物白名单与扩展产物隔离检查。
- **扩展视觉表面零位图铁律**：
  - 扩展界面文件（`popup.html`/`popup.css`、`guide.html`/`guide.css`、`sites.html`/`sites.css`、`l1.css` 及 `selection/bubble.ts`）严禁通过 `<img src>`、CSS `url(...)` 或内联 `data:image` 位图引入任何图片纹理（`l1.css` 继续遵守 `l1.test.ts` 零 `url()` 约束，本地字体走既有 FontFace 路径；`popup/guide/sites` 仅允许 `assets/*.woff2` 字体引用），仅靠纯 CSS 线性渐变、顶亮底暗斜切与嵌铜微边还原同血脉质感。

## 五、字体、字号阶梯与可读性

- 继续使用仓库自托管、SIL OFL 1.1 许可的 **Noto Serif SC / TC（700）** 与 **Cinzel（400）**，不引入 Fontin 或任何外链字体；数据数值与词缀区间统一启用 `font-variant-numeric: tabular-nums`。
- 正文、控件、候选列表与攻略长文使用系统无衬线；衬线仅用于大标语、章节标题、装备/传奇名称与固定标签，不铺满长段落。
- 生产字号统一走 `packages/ui-theme/src/tokens.css` 的 `--fs-*`（`rem`）与 `--sp-*`（`px`）尺寸阶梯；工具栏弹窗固定根字号 `16px`，CoE `l1.css` 在 `:host` 保持等值 `px`。目标首页主标语桌面端为 `clamp(1.85rem, 3.4vw, 2.95rem)`（行高 `1.18`），720px 及以下窄屏为 `1.65rem`；阅读侧栏译文保持 **≥ 17px / 1.85**，划词结果保持 **≥ 16px / 1.85**。
- 四套独立中文衬线分片验收规则（区分**三项字节预算**与**一项单一子集摘要核验**）：
  - 网站首屏分片：`serif-sc-0 + cinzel ≤ 122,880 B`（`build-fonts.mjs`）；
  - 侧栏/设置/站点固定标签子集：`serif-sc-guide.woff2 ≤ 98,304 B`（`scripts/guide-text.txt`）；
  - CoE 注入 L1 子集：`serif-sc-l1.woff2 ≤ 131,072 B`；
  - 弹窗子集：`serif-sc-popup.woff2`（`scripts/popup-text.txt`）按单一子集覆盖率与 `coverage.json` SHA-256 核验，不另造人工字节上限。

## 六、四表面核心组件与交互契约

### 6.1 首页：黑曜装备检视与预兆透视台 + CoE 中文搜索
- **首屏精收与 2 栏锻铁展台**：左翼（`6.4fr`）为 PoE2 Alt 合一鉴装圣物卡（顶部中文类别与稀有度铭牌、强化白字、自动换算总秒伤、符文孔、前后缀槽位、渐隐铁线、词缀流与双值均伤进度条）；右翼（`5.6fr`）为 3D 通货槽（混沌/崇高/剥离/神圣/破裂）+ 动态预兆开关（混沌/剥离显示 `仅移除前缀/后缀`，崇高显示 `仅新增前缀/后缀`，神圣/破裂等高灰退占位）+ 无套娃暗石读数槽 + 一键带进 CoE 移交区。
- **零摩擦输入与严格解析分流**：默认隐藏空原文粘贴框，全页任意处直接 `Ctrl+V` 自动识别装备文本或 `.build` 文件（绝不劫持处于焦点中的输入框/文本域粘贴）。检测 `.build` 时必须调用 `@poe2-tools/build-core` 的真实 `parseBuildFile` 校验并按 `docs/build-format.md` 核对必填字符串字段 `name`（不把 `{}` 或普通配置 JSON 误判为构筑），正确承接**合法无装备槽构筑**，拒绝残缺/损坏 JSON 并给出清晰提示，严禁用 `"inventory_slots"` 字段子串做脆弱判断。
- **三态分离的确定性规则边界（严禁对不可执行操作算假概率）**：
  1. **可检视（Inspectable）**：所有可解析装备（含已腐化、已复制、传奇、未完整映射词缀）均可正常展示中英对照、面板数值、DPS 与区间进度条；
  2. **可用当前通货（Currency-Operable）**：严格先核验游戏操作前置条件——**已腐化（Corrupted）**、已复制（Mirrored）、未鉴定或稀有度/词缀数不满足条件（如破裂石需稀有且未破裂且 ≥4 显式词缀）的装备，必须按游戏规则直接标示该通货**不可用**并给出原因，绝不对不可执行操作展示量化命中/重洗风险百分比；满足前置条件时仅输出确定性规则与风险比，**绝不伪造词缀池概率权重**；
  3. **可移交 CoE（CoE-Exportable）**：待核对消歧完成后经 `createCoeUrl` 解锁直通 CoE，并明确保留原站真实接受边界说明。
- **下方体验带**：接入真实词典的 CoE 双语中文搜索演示（支持方向键与 `Enter` 回填预览）。
- **`/craft/` 退场安排**：主导航精简为 `构筑汉化` + `中文助手`，移除顶栏与首页的「装备工坊」主入口；`/craft/` 保留为轻量归档引导页（引导前往首页黑曜检视台与 CoE，保留既有 `data/craft/catalog.json`、`pnpm craft:check` 与历史回归测试）。

### 6.2 构筑汉化：构筑 A 交付底线 + I 键角色配装盘
- **保留构筑 A 交付与历史交互契约**：导入后默认顶部一屏交付摘要、词缀命中与待核对数量、两服切换（国服简体/台服繁体独立词典）、显式下载范围（当前构筑/当前文件/全部构筑）与下载主按钮；保留文件按构筑分组与不可解析文件后置不导出规则；严格只改写 `additional_text` 与 `description`，原样保留全部游戏身份字段与标记语法；保持游戏内加载待真机验收声明。
- **默认 I 键角色配装槽位盘 + 全阶段时间轴与扩展槽覆盖**：
  - **主盘与扩展槽全覆盖**：左侧主盘保持 PoE2 I 键 10 格核心装备布局（支持双手武器副手虚影 `双手共占`、沿用槽 `0.82` 柔暗、本级换装熔金高亮）；凡当前 `.build` 实际包含 **`Weapon2`（第二套武器）、`Flask1`（药剂）、`Charm1`（魔符）** 等 `docs/build-format.md` 定义的合法槽位，必须在配装盘下方的扩展槽区动态渲染，与主盘一样支持选中检视、红绿 Diff 与顶部 `待核对 N 条` 一键跳槽直达；技能连法与天赋洗点保留独立入口。
  - **动态全阶段时间轴与总览表**：时间轴节点与「全阶段全局总览表」均按实际导入阶段数动态生成（不写死 3 阶段；宽屏默认先展露核心列，超过 3 阶段或窄屏支持横向滚动与完整核对），确保任意阶段、任意槽位的疑点均可达。
  - **同级快捷切换与真 Diff**：右侧呈现选中槽位的锤纹稀有度装备卡、本阶段换装快捷切签与左侧语义色条红绿真 Diff；支持在「角色配装槽位盘（默认）」与「全局阶段总览表」间无损互切，兼容多文件系列与单文件 `level_interval`。

### 6.3 Chrome 扩展全表面（零位图精工）
- **自适应弹窗（360px）**：按当前页类型（CoE / 攻略页 / 普通页）收放内容，保留方形复选框开关（`role="switch"`）、真实快照状态判断（不由配色推断）与面向玩家的隐私边界脚注（不泄露任何开发实现词条）。
- **统一设置中心**：顺滑贯通「服务与 Key」和「自动划词站点」，完整继承既有的服务/限额草稿保护、显式行内删除确认（默认焦点在取消、`Escape` 回到触发控件）与异步不抢焦点契约。
- **CoE 页内自有浮层**：保留 Shadow DOM 隔离、候选按钮留在文档中供 ARIA 引用、“PoE2 中文助手 · 非官方”署名、长文本行号滚入视野与原站 Proceed 最终确认；2–3 个候选取消下拉框，改为**横排平铺一击按钮并用高亮底标出英文差异词**。
- **攻略阅读侧栏（390px）**：保留原文旁/仅侧栏对照与范围选择契约；顶部 `待核对 N 段 ↓` 可一键直达首条疑点并提示；点击彩色术语弹出**离线零 Key 游戏原版迷你提示卡**（按宝石/传奇/天赋/词缀配色，单击译名即复制，绝不暴露 `.json` 文件名）；数字/次数疑点按句长区分——短句默认上下对读并高亮差异关键词，长段旁挂批注并支持手动展开/收起原文。
- **浅/深宿主页划词气泡与可靠复制反馈**：采用微切角暗金细框延续同血脉视觉，保留独立关闭、取消、置顶、键盘移动与视口约束；侧栏与气泡内的单击译名复制均遵循 `bubble.ts` 的可靠写入模式——**等待剪贴板写入成功后再显示成功提示**，写入被宿主拒绝时保留清晰可选中文本并提示手动复制，绝不假报成功。

## 七、已否决方向清单（防后续设计回弹）

以下方案已经用户明确否决，后续任何迭代或外部设计工具不得重新引入：
1. **旧版冷蓝钢蓝扁平化体系（v4）**：不再使用钢蓝 `#0f304d` 主按钮、全屏 1px 细灰框平铺与无浮雕的冷蓝工具箱视觉；
2. **2026-11-29 废弃路线**：严禁复用或参考「装备和它的手记」胸甲静态插画、羊皮手账翻页主屏或把真实操作挤进窄弹窗的方案；
3. **已淘汰图标**：严禁使用青色菱形宝石、混沌石六色人脸、通用开书、单字「译」印或带模糊半像素渐变的 16px 图标；
4. **越界与违规做法**：严禁在扩展视觉表面塞入位图纹理、严禁伪造游戏做装词缀权重或对不可操作装备算假风险、严禁描摹或热链 GGG / 腾讯 / CoE 专有素材、严禁把内部工程/CSS 术语写进面向玩家的文案。

## 八、动效、无障碍与生产实现边界

- **动效节制**：仅允许纯 GPU `transform`/`opacity` 过渡与单向一次性扫光（`sheenPass` / `forgeSweep`），禁用鼠标移出倒播、逐帧改变 `box-shadow` 的脉冲动画、常驻循环粒子或视差（疑点跳转提示须改用独立伪元素的 `opacity` 淡入淡出）。`@media (prefers-reduced-motion: reduce)` 下不仅禁用全部 CSS 动画/过渡，**脚本发起的 `scrollIntoView` 也必须降级为 `behavior: 'instant'`**；`@media (forced-colors: active)` 隐藏装饰伪元素并保留边框与选中态。
- **窄屏触控**：600px 及以下全部独立交互控件至少 44px 点击区；嵌在连续正文行内的术语词条遵循 WCAG 2.5.8 行内例外，保持自然行高且不得纵向重叠遮挡相邻行文字，展开后的迷你术语卡内复制/关闭按钮维持 ≥ 44px 点击区；720px 及以下隐藏主按钮外凸菱形铆钉、紧凑折叠顶栏与副导航，保证零横向溢出。
- **生产令牌与打包纪律**：`packages/ui-theme/src/tokens.css` 是唯一生产令牌源；任何扩展产物变化均须按 [发版步骤](docs/chrome-extension/development.md#发版步骤) 同步版本、`CHANGELOG.md` 与 `release.json`（已发布版本如 `0.12.1` 不得原地改包）；文案严格遵循 [文案规则](docs/ui-copy.md) 并全部以真实词典核对译名。

## 当前首页字号基线（锻铁展台 M3 已对齐目标）

以下三行描述**当前代码**已实现的首页字号，供 `apps/site/src/testing/home-type-doc.test.ts` 校验。

| 位置 | 字体 | 当前字号 | 字距 |
| --- | --- | --- | --- |
| 首页 hero 标题 | 衬线 700 | `clamp(1.85rem, 3.4vw, 2.95rem)`（`--fs-hero`；默认 16px 根字号下 29.6–47.2px） | .04em |
| 首页 hero 标题（≤720px） | 衬线 700 | `1.65rem`（`--fs-hero-sm`；默认 16px 根字号下 26.4px） | .04em |
| 首页场景标题 | 衬线 700 | `clamp(1.875rem, 3.4vw, 2.625rem)`（`--fs-section`；默认 16px 根字号下 30–42px） | .06em |

其余历史视觉与交互记录见 [v4 完整归档快照](docs/design-system-v4.md) 与 [改版前快照](docs/design-system-pre-v4.md)。查当前生产行为以源码、测试和版本验收记录为准；查新一轮设计目标以本文为准。
