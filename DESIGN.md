---
name: PoE2 Tools · 锻铁展台（Obsidian Forge）
description: PoE2 Tools 全端设计规范（黄金组合 B+C+A+D）：暗黑玄武岩与做旧锻铁浮雕、PoE2 玩家肌肉记忆交互、扩展全表面零位图精工与 1A 白金芯图标
colors:
  abyss: "#050505"
  void: "#080807"
  page: "#0b0a0a"
  surface: "#121110"
  panel: "#181716"
  raised: "#22201e"
  hover: "#2b2825"
  item: "#050404"
  iron-line: "#2a2826"
  iron-edge: "#3e3b37"
  iron-bevel: "#635d54"
  control-edge: "#666159"
  bevel-top: "#8a8276"
  bevel-bot: "#262421"
  card-edge: "#302d29"
  card-top-edge: "#48433c"
  well-edge: "#2b2926"
  well-top-edge: "#171615"
  well-bot-edge: "#3d362c"
  gold-dim: "#684d23"
  gold-edge: "#9e7738"
  gold-main: "#cc9e4f"
  gold-bright: "#efd085"
  gold-pale: "#fbf0cf"
  crimson-top: "#aa2e25"
  crimson-bot: "#580f0c"
  crimson-hover-top: "#c2372c"
  crimson-hover-bot: "#6c1410"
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

> 状态核对（2026-12-03）：本规范为已获用户封板确认的 **Phase 0 v4.5《锻铁展台》** 全端正式设计真源。当前线上生产基线为已合入 `main`（PR #7，`10b8bc6`）并经生产 CI `47053696220` 发布的网站 `0.15.0` / 扩展 `0.13.1`（含全仓暖黑曜锻铁统一、官网纯 GPU 视觉演出、全站四级边框与等高按钮体系、构筑暖黑曜总览矩阵与扩展全表面零位图精工）；历史规范完整无损归档于 [v4 完整归档快照](docs/design-system-v4.md) 与 [改版前快照](docs/design-system-pre-v4.md)。

## 规范来源、范围与同步边界

- [PRODUCT.md](PRODUCT.md) 维护产品事实、能力与验收边界；本文为唯一正式视觉与交互规范；[文案规则](docs/ui-copy.md) 维护措辞；[AGENTS.md](AGENTS.md) 维护工程、字体、合规与发布约束。
- Phase 0 v4.5 实时交互原型与生成脚本本地保存在被忽略目录 `docs/superpowers/design/poe2-tools-v4/explorations/2026-11-30-obsidian-forge/`，不入库；本文把所有已确认规则沉淀进版本控制。
- Google Stitch 仅保存本文的单向派生 Design System 镜像（项目 `4166812352748156847` / 资产 `assets/16737616565798284336`），用于跨方向发散参考。受 Stitch 原生 Schema 枚举限制（无 `0px`、`system-ui` 与精确暗底映射），详见 [设计工作约定](docs/design-skills.md) 的近似边界说明：任何落地代码一律以本地根 `DESIGN.md` 为准，严禁反向从 Stitch 导出圆角、字体或底色。
- 覆盖范围：网站首页（黑曜装备检视与预兆透视台 + CoE 真实词典中文搜索）、构筑汉化（角色配装槽位盘 + 等级时间轴 + 全阶段总览表）、扩展介绍页、`/craft/` 轻量归档引导页，以及 Chrome 扩展全部表面（弹窗、统一设置中心、CoE 页内自有浮层、攻略阅读侧栏、浅/深宿主页划词气泡）。

## 一、核心设计哲学：黄金组合 `B + C + A + D`

| 维度 | 核心定位 | 落地规则 |
| --- | --- | --- |
| **B · 三级视觉层级** | 拆套娃、定主次，一眼分清主角与工具 | **Tier 1 主角游戏器物**（装备圣物卡、角色配装槽位盘）：穿实感锤纹金属 9-slice 浮雕重框与稀有度受光顶冠；<br>**Tier 2 展台底盘**（首页外工作台）：退为哑光暗石底盘与顶部暖金微边，不套第二层铆钉重框；<br>**Tier 3 次级工具与阅读区**（导出栏、时间轴、Diff、搜索演示、CoE 浮层、扩展全表面）：净暗克制，优先用色调凹槽与左侧语义色条替代密布灰细框。 |
| **A · 锻铁嵌石与炉火顶光** | 告别冷蓝扁平网页盒子，建立 PoE2 游戏自然延伸的器物感 | 页面底盘为暗黑玄武岩纹理 + 顶部暖金/暗红炉火渐变顶光（`body::before` 固定层，不阻塞滚动画布）；标签采用嵌铜铭牌与渐隐铁线；但**装备正文词缀流、表格与长文阅读区坚持纯净深黑底板**，绝不铺设干扰读字的脏纹。 |
| **C · PoE2 玩家肌肉记忆** | 围绕真实刷图、做装、抄 BD 动线重构交互 | 首页合回 **PoE2 Alt 合一鉴装圣物卡**（中文类别/白字/总秒伤/符文孔/前后缀槽位/双值均伤条）+ **3D 通货槽与预兆开关**（混沌/崇高/剥离/神圣/破裂 + 前后缀预兆 + 不可操作前置拦截与破裂门槛提示 + 想保锁预警，零伪造权重）；构筑页还原 **I 键 10 格对称角色配装盘**（双手副手虚影 + 额外合法槽位扩展行 + 全阶段时间轴与总览表 + 同级换装快捷切签 + 真 Diff）；CoE 2–3 候选改为**横排平铺一击消歧并高亮差异词**；攻略侧栏提供**离线零 Key 游戏原版迷你提示卡**与**单击译名即复制**。 |
| **D · 跨端零位图精工与双轨动效** | 网站具客户端锻炉仪式感，扩展与手机轻薄锐利 | **扩展全部视觉表面（360px 弹窗、390px 侧栏、设置页、CoE Shadow DOM、浅/深划词气泡）坚持 100% 零位图、零 Canvas 与零常驻循环**（仅 Chrome manifest 工具栏图标使用 4 张 PNG，界面内部品牌徽标统一用纯内联 SVG/CSS）；`packages/ui-theme` 共享底座仅限纯 GPU `transform`/`opacity` 微过渡与单向扫光；**官网独享沉浸 VFX 轨**（严格隔离于 `apps/site/src/shared/vfx/`，零污染扩展包）采用零 Canvas、零常驻 rAF 的顶部 320px 纯 CSS GPU 合成微尘、悬停按需单例 `translate3d` 火炬追光、静态炉火/稀有度内发光、通货落槌冲击与切阶段锻印仪式，严格遵守零空闲 JS 开销、0ms 数据瞬出、软件 GPU/390px/低配降级与 `prefers-reduced-motion`/`forced-colors` 退化红线。 |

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
| **暖黑曜石底盘（零偏蓝 `R ≥ B`）** | 深渊 / 凹槽 / 页底 / 展台 / 工具面板 / 抬起控件 / 悬停 / 纯黑物品底 | `#050505` / `#080807` / `#0b0a0a` / `#121110` / `#181716` / `#22201e` / `#2b2825` / `#050404` |
| **暖锻铁与古金** | 铁线 / 铁边 / 装饰铁斜切 / **暗铁斜切侧边 `--control-edge`** / **顶棱受光 `--bevel-top`** / **底棱暗影 `--bevel-bot`** / 卡片边 `--card-edge`/`--card-top-edge` / 凹槽边 `--well-edge`/`--well-top-edge`/`--well-bot-edge` / 暗金 / 金边 / 主古金 / 亮金 / 浅金高光 | `#2a2826` / `#3e3b37` / `#635d54` / **`#666159`** / **`#8a8276`** / **`#262421`** / `#302d29` / `#48433c` / `#2b2926` / `#171615` / `#3d362c` / `#684d23` / `#9e7738` / `#cc9e4f` / `#efd085` / `#fbf0cf` |
| **主操作（绯红锻金）** | 正常四段渐变（顶→中上→中下→底）/ 悬停四段渐变 / **主操作铸金斜切棱（顶/侧/底）** / 外边 `--action-edge` / 象牙白字 | `#aa2e25 → #7f1914 → #580f0c → #721712` / 悬停 `#c2372c → #96201a → #6c1410 → #871c16` / 铸金斜切 `#fbe3a2 / #cfa04b / #6a4919` / `--action-edge: #e4bf6c` / 字 `#fff6e0` |
| **文字阶梯** | 标题 / 正文 / 次要说明 / 弱化辅助（对全部暗底均 ≥ 4.5:1） | `#f8eed8` / `#e7decb` / `#b8b2a6` / `#979287` |
| **游戏原色** | 普通 / 魔法 / 稀有 / 传奇 / 宝石 / 天赋与升华 / 词缀蓝 | `#e8e3d8` / `#8888ff` / `#f6e776` / `#e48b48` / `#49c9bd` / `#e6c667` / `#9698ff` |
| **词缀来源印记** | 破裂锁定 / 工艺 / 亵渎 | `#ecc472` / `#7cc4ff` / `#6ce09e` |
| **状态语义** | 安全就绪 / 预警 / 待核对玫红 / 风险危险 | `#7cd48e` / `#f0b95b` / `#f28fb9` / `#f47e6e` |
| **宿主页划词浮窗（浅/深自适应）** | 32px 迷你 `1A` 触发浮标 + `8px` 轻圆角自适应译文浮窗（融入第三方宿主页、触屏自动 44px） | 浅页底 `#ffffff → #faf8f3` / 触发边 `#8a6a34` / 反馈字 `#14532d` 于 `#e6f5ec`；深页底 `#1d1c1b → #171615` / 触发边 `#9e7738` / 反馈字 `#7cd48e` |

### 3.2 对比度、暗铁立体辨识度与无障碍硬门禁（暖中性零偏蓝统一）

- **正文与按钮文字硬门禁**：全部正文与交互文字对所在底色与四段渐变全部色标 **严格 ≥ 4.5:1**（`#fff6e0` 对绯红正常顶 `#aa2e25` 为 `6.24:1`、对悬停顶 `#c2372c` 为 `5.03:1`；`#fbf0cf` 对鎏金钮顶 `#59401a` 为 `8.50:1`；`#f8eed8` 对暖锻铁钮顶 `#322f2b` 为 `11.55:1`、对按钮全部渐变色标 ≥ `9.72:1`；全部暗底文字色对 12 级暖黑曜暗面最低 `4.73:1`；全部 12 级黑曜暗面与锻铁中性色满足零冷蓝偏约束 `R ≥ B`；CoE `--ext-ink` 对 8 种实测 CoE 底色均 ≥ 4.5:1）。
- **暖黑曜锻铁立体边界策略（严禁冷蓝钢灰底色与 1px 亮灰细框）**：
  - 全站与扩展共享 `packages/ui-theme/src/tokens.css` 语义令牌：静止态次要按钮、下拉触发器与输入井采用暖锻铁侧边（`--control-edge: #666159`，对暗底 ≥ `3.07:1`）配**上沿受光亮棱**（`--bevel-top: #8a8276`，对暗底 ≥ `3.86:1`）、下沿压暗底影（`--bevel-bot: #262421`）、暖炭四段金属折光渐变（`--btn-iron-1..4: #322f2b → #23211e → #181715 → #1f1d1b`）与黑缝外投影，靠物理纵深自然浮出暖黑曜石底盘。
  - **交互高亮与焦点硬门禁**：主操作铸金边（`--action-edge: #e4bf6c`）、悬停/选中态暖金边（`--hover-edge: #c89a48` / `--hover-bevel-top: #f3d58c` / `--gold: #cc9e4f` / `--gold-bright: #efd085`）与键盘焦点环（`:focus-visible` 亮金 `2px solid #efd085`，`outline-offset: 2px–3px`，不被父容器裁切）对全部 12 级暗底均保持 **≥ 3:1（焦点环 ≥ 9.20:1）**。
- 状态与稀有度绝不只靠颜色区分，必须同时提供文字标签、图标形状或左侧语义色条；`@media (forced-colors: active)` 一律清除阴影与渐变，保留清晰 `ButtonText` / `CanvasText` / `Highlight` 边界。

## 四、材质、实感 9-slice 边框与零位图降级边界

- **网站专属实感素材（原创 MIT，不进入扩展包）**：
  - 5 套 `240×240` 实感锤纹金属 9-slice PNG（约 20–21 KB/张）：`weathered-iron-frame.png`（角色配装盘做旧氧化锻铁框）、`forged-iron-frame.png`（普通）与 `rarity-{rare,magic,unique}-frame.png`（稀有/魔法/传奇装备圣物卡）；由自研脚本基于原创锻铁纹理 + 顶左炉火斜角法线光照 + 平滑垂直包浆 + 柔光圆顶铆钉生成，严禁矢量漫画粗黑描边。
  - 3 张精磨背景纹理：`basalt-stone.jpg`（页底玄武岩，仅挂 `body::before` 固定层）、`forged-iron.jpg`（顶栏与主角板面底纹）、`paperdoll-altar.jpg`（角色配装盘哥特石雕祭坛底图）。
  - **合规登记要求（M1/M2）**：上述 8 张网站素材与 4 张扩展图标（共 12 项第 3 类素材）须逐个在 `docs/data-sources.md` 登记原始生成出处（原创自生、非 GGG/腾讯/CoE IP）、仓库相对路径与 64 位 SHA-256，并同步更新 `packages/ui-theme/src/compliance.test.ts` 的预期键集，继续执行仓库/产物白名单与扩展产物隔离检查。
- **扩展视觉表面零位图铁律**：
  - 扩展界面文件（`popup.html`/`popup.css`、`guide.html`/`guide.css`、`sites.html`/`sites.css`、`l1.css` 及 `selection/bubble.ts`）严禁通过 `<img src>`、CSS `url(...)` 或内联 `data:image` 位图引入任何图片纹理（`l1.css` 继续遵守 `l1.test.ts` 零 `url()` 约束，本地字体走既有 FontFace 路径；`popup/guide/sites` 仅允许 `assets/*.woff2` 字体引用），仅靠纯 CSS 线性渐变、顶亮底暗斜切与嵌铜微边还原同血脉质感。

### 4.5 可执行组件材质与控件配方（Executable Surface Recipes · 绑定 `v45-*.png`）

以下精确 CSS 配方直接取自封板原型 `docs/superpowers/design/poe2-tools-v4/explorations/2026-11-30-obsidian-forge/styles/{obsidian-forge,v3-sculpted-relief,v4-reliquary}.css`，所有生产组件实现与改造必须照此落地，**严禁简配为纯色平涂 + 1px 细线框**：

| 组件原语 | 生产类 | 精确可执行配方（零位图纯 CSS，网站与扩展均可复用） | 基准图锚点 |
|---|---|---|---|
| **锻铁立体普通钮** | `.pt-btn` / `.pt-trigger` | `border: 2px solid var(--control-edge); border-top-color: var(--bevel-top); border-bottom-color: var(--bevel-bot); background-image: linear-gradient(180deg, var(--btn-iron-1) 0%, var(--btn-iron-2) 49%, var(--btn-iron-3) 52%, var(--btn-iron-4) 100%);`（`#322f2b → #23211e → #181715 → #1f1d1b`，单行与 `.pt-forge-btn` 严格等高 `46px`）；悬停切暖金斜切（`--hover-edge` / `--hover-bevel-top` / `--hover-bevel-bot`）与暖金微光；按下 `transform: translateY(1.5px) scale(0.985)`。 | `v45-01b-home-full.png` |
| **绯红铸金主操作钮** | `.pt-btn--primary` / `.pt-forge-btn` | `border: 2px solid #cfa04b; border-top-color: #fbe3a2; border-bottom-color: #6a4919; background-image: linear-gradient(180deg, #aa2e25 0%, #7f1914 48%, #580f0c 52%, #721712 100%); box-shadow: inset 0 1px 0 rgba(255,232,174,0.36), inset 0 -3px 7px rgba(28,3,2,0.85), 0 0 0 1px #140c07, 0 0 0 2px rgba(154,112,46,0.52), 0 8px 22px rgba(0,0,0,0.74);` 网站仪式大钮（`.pt-forge-btn`）单行严格 `46px`（与同排 `.pt-btn` 随字号同速缩放齐平），桌面端带左右外凸 `8×8` 45° 菱形铸金铆钉（`≤720px` 隐藏），悬停单向一次性 `ptSheenPass` GPU 扫光。 | `v45-01b-home-full.png`、`v45-03-build-paperdoll.png` |
| **鎏金重点次操作钮** | `.pt-btn--gold` | `border: 2px solid #c59643; border-top-color: #f6dc96; border-bottom-color: #5b3e15; background-image: linear-gradient(180deg, #59401a 0%, #3a2910 49%, #261b0a 52%, #36250f 100%); color: #fbf0cf; box-shadow: inset 0 1px 0 rgba(255,242,198,0.36), inset 0 -2px 5px rgba(0,0,0,0.78), 0 0 0 1.5px #120c06, 0 6px 16px rgba(0,0,0,0.65);` 用于「一键带进 CoE」「查看扩展全表面」等次主 CTA。 | `v45-01b-home-full.png` |
| **Tier 2 暗石展台底盘** | `.pt-altar` / `.pt-frame` | `border: 1px solid var(--card-edge); border-top: 2px solid rgba(196,154,82,0.42); background-color: var(--bg); background-image: radial-gradient(ellipse 75% 42% at 50% 0%, rgba(212,156,62,0.09), transparent 66%), linear-gradient(180deg, rgba(20,18,17,0.92), rgba(12,11,10,0.96)); box-shadow: inset 0 1px 0 rgba(248,220,152,0.18), 0 24px 56px rgba(0,0,0,0.78);` | `v45-01b-home-full.png`、`v45-03-build-paperdoll.png` |
| **Tier 2.5 独立凸面锻铁卡片** | `.pt-forge-card` / `.pt-forge-card--featured` / `.pt-panel--card` | 四边闭合 `1px solid var(--card-edge); border-top-color: var(--card-top-edge);`（`#302d29` / `#48433c`）+ 顶棱微高光（`inset 0 1px 0 rgba(255,244,214,0.08)`）与轻投影，用于直接落在页底或大展台内的功能/步骤/说明卡；重点功能卡加 `--featured`（`border-top: 2px solid rgba(208,164,84,0.58)` + 顶部微暖光），**严禁把凹槽类 `.pt-forge-well` 铺作独立卡片，严禁在凹槽上硬叠顶金边造成四边光源冲突**。 | `/extension/`、`/craft/` |
| **Tier 3 嵌内深凿凹槽 / 输入井 / 分段槽** | `.pt-forge-well` / `.pt-panel--inset` / `.pt-seg` / `.pt-textarea` | **仅限嵌在展台或卡片内部的小凹坑与参数开关**（粘贴井、拖放区、Diff 槽、简繁/下载范围分段开关）：四边闭合对称 `border: 1px solid var(--well-edge); border-top-color: var(--well-top-edge); border-bottom-color: var(--well-bot-edge);`（`#2b2926` / `#171615` / `#3d362c`）+ 深黑内阴影（`inset 0 4px 16px rgba(0,0,0,0.88)`）+ 极淡底沿微光（`0 1px 0 rgba(226,186,114,0.08)`），左右对称不缺边；分段选中态为鎏金立体块（`linear-gradient(180deg, #4b3616, #24190a)` + `inset 0 1px 0 rgba(251,240,207,0.3)` + `color: #fbf0cf`）。页面主工作区视图切换（如 `/build/` 顶排切签）使用 `.pt-tabs-row` / `.pt-tabs` / `.pt-tab` 与参数开关形成清晰层次。 | `v45-01b-home-full.png`、`v45-03-build-paperdoll.png` |
| **嵌铜立体铭牌** | `.pt-chip` / `.pt-inlaid-badge` | `border-radius: 0; border: 1px solid #3c3730; border-top-color: rgba(212,174,102,0.45); border-bottom-color: #14120f; background: linear-gradient(180deg, var(--raised), var(--bg)); box-shadow: inset 0 1px 0 rgba(255,238,196,0.12), 0 2px 4px rgba(0,0,0,0.65);` T1 鎏金变体：`border-color: #b88a3b; border-top-color: #fae19a; background: linear-gradient(180deg, var(--tab-start), var(--tab-end)); color: #fff2c6;` | `v45-01b-home-full.png` |
| **装备头牌受光渐变与金属双翼** | `.altar-plate` / `.paperdoll__plate` | 稀有金底 `radial-gradient(ellipse 70% 90% at 50% 0%, rgba(242,196,86,0.26), transparent 72%), linear-gradient(180deg, #543e16 0%, #2c200b 58%, #140e06 100%)`；魔法蓝底 `#24306e → #131a42 → #090c1e`；传奇橙底 `#682e12 → #371809 → #180a04`；左右两侧配实体金属受光双翼 SVG + 2px 铜金底棱 + 标题金光投影。 | `v45-01b-home-full.png`、`v45-03-build-paperdoll.png` |
| **48px 深凿圆形 3D 通货石槽** | `.altar-orbs` / `.altar-orb__socket` | 整排通货置于深凿凹槽 `.orb-grid` 内；每枚通货为 `48×48` `border-radius: 50%` 深凿圆石槽（`radial-gradient(circle, var(--bg-2) 0%, var(--abyss) 80%)` + `inset 0 4px 12px rgba(0,0,0,0.96)`），内嵌 38px 体积光影通货图标，选中态燃暖金外环与内光晕；**禁止退化为 5 个扁平方格按钮**。 | `v45-01b-home-full.png` |
| **去套盒纯黑游戏词缀流 + 渐隐菱钉分隔** | `.altar-affix` / `.pt-divider` | 词缀行默认透明底 + 极微 `rgba(255,255,255,0.045)` 底线透出 `#050404` 纯黑圣物底板；仅当被当前通货命中时点亮红/金/蓝立体警报带（`1.5px` 亮边 + 左侧 `4px` 实色条 + 水平淡出渐变）；分隔线带居中 `7×7` 旋转铜金菱钉。 | `v45-01b-home-full.png` |
| **扩展零位图三区精工边界** | 扩展 Zone B（`popup` / `guide` / `sites`）与 Zone C（`l1.css` / `bubble.ts`） | 严禁把官网 46px 重工 2px 斜面大钮原样搬进 360px 弹窗或第三方网页。Zone B 扩展桌面面板保持暖黑曜金血脉、克制 `2px` 微角、1px 细边框与桌面紧凑阶梯（按钮 `34px` / 图标 `28px` / 开关行 `34–38px` / 输入框 `36px`，触屏 `@media (pointer: coarse)` 升 `44px`），迷你术语卡去“边框套边框”改整行轻点 + 右侧纯平复制图标；Zone C 客居浮层按宿主分治——任意网页划词用 `32×32px` 迷你 `1A` 浮标 + `8px` 轻圆角自适应浮窗，CoE 暗色工作台浮层用 `4px` 微角暗金细框、`34px` 候选行、`outline-offset: -2px` 内缩聚焦环与 `6px` 轻巧左下语言提示条。 | `ext-popup-web-360.png`、`ext-guide-390.png`、`ext-coe-900.png`、`ext-selection-light-640.png` |

- **自动化防穿帮门禁**：每次批交付须运行 `node scripts/visual-fidelity-audit.mjs`，按三区语境（Zone A 官网全屏重工门禁 / Zone B 桌面工具面板主按钮门禁 / Zone C 客居浮层主 CTA 门禁）验证 0 裸 `<select>`、0 桌面窄 `<textarea>`（`<260px`）、0 同行 flex 基线错位（`>4px`）、0 应立体按钮纯平退化、0 水平溢出、0 ARIA 断链、0 聚焦环双重/裁切（含首页复合框、配装盘沿用槽与 CoE 滚动候选列表），并输出实机截图交用户目视拍板。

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

### 6.1 首页：居中仪式 Hero + 黑曜装备检视与预兆透视台 + CoE 中文搜索（对齐 `v45-01b-home-full.png`）
- **居中仪式顶冠与 2 栏锻铁展台**：顶部采用居中仪式标语（`少查译名，多研究构筑与做装。`）+ 绯红菱钉主钮（安装 Chrome 中文助手）与锻铁立体次钮（进入构筑角色配装盘）+ 精炼三点信任说明；其下进入全宽 Tier 2 黑曜展台——左翼（`6.4fr`）为 PoE2 Alt 合一鉴装圣物卡（稀有度受光渐变头牌与实体金属双翼、嵌铜铭牌、强化白字、无框左金条总秒伤铭牌、符文孔、旋转菱形前后缀槽点、渐隐菱钉分隔线、去套盒纯黑词缀流与双值均伤条）；右翼（`5.6fr`）为深凿 48px 圆形 3D 通货石槽（混沌/崇高/剥离/神圣/破裂）+ 物理凹槽预兆开关 + 沉静暗石读数槽 + 鎏金锻铁宽钮一键带进 CoE。
- **零摩擦输入与严格解析分流**：默认隐藏空原文粘贴框，全页任意处直接 `Ctrl+V` 自动识别装备文本或 `.build` 文件（绝不劫持处于焦点中的输入框/文本域粘贴）。检测 `.build` 时必须调用 `@poe2-tools/build-core` 的真实 `parseBuildFile` 校验并按 `docs/build-format.md` 核对必填字符串字段 `name`（不把 `{}` 或普通配置 JSON 误判为构筑），正确承接**合法无装备槽构筑**，拒绝残缺/损坏 JSON 并给出清晰提示，严禁用 `"inventory_slots"` 字段子串做脆弱判断。
- **三态分离的确定性规则边界（严禁对不可执行操作算假概率）**：
  1. **可检视（Inspectable）**：所有可解析装备（含已腐化、已复制、传奇、未完整映射词缀）均可正常展示中英对照、面板数值、DPS 与区间进度条；
  2. **可用当前通货（Currency-Operable）**：严格先核验游戏操作前置条件——**已腐化（Corrupted）**、已复制（Mirrored）、未鉴定或稀有度/词缀数不满足条件（如破裂石需稀有且未破裂且 ≥4 显式词缀）的装备，必须按游戏规则直接标示该通货**不可用**并给出原因，绝不对不可执行操作展示量化命中/重洗风险百分比；满足前置条件时仅输出确定性规则与风险比，**绝不伪造词缀池概率权重**；
  3. **可移交 CoE（CoE-Exportable）**：待核对消歧完成后经 `createCoeUrl` 解锁直通 CoE，并明确保留原站真实接受边界说明。
- **下方精炼体验带**：展台下方只保留精炼的真实词典 CoE 双语中文搜索体验带（左侧说明 + 鎏金按钮，右侧深凿黑曜实时搜索槽，支持方向键与 `Enter` 回填预览），移除旧版 v4 冗余双长区与扁平 `.mini-board`。
- **`/craft/` 退场安排**：主导航精简为 `构筑汉化` + `中文助手`，移除顶栏与首页的「装备工坊」主入口；`/craft/` 保留为锻铁风格轻量归档引导页（引导前往首页黑曜检视台与 CoE，保留既有 `data/craft/catalog.json`、`pnpm craft:check` 与历史回归测试）。

### 6.2 构筑汉化：一体化锻铁交付顶栏 + 默认直出 I 键角色配装盘（对齐 `v45-03-build-paperdoll.png`）
- **顶部一体化紧凑锻铁交付栏（杜绝丑 `<select>`、窄抽屉与错位基线）**：导入 `.build` 后顶部收为一整块 Tier 2 锻铁交付条，整合构筑名称与词缀命中/待核对统计、简繁分段开关、**下载范围分段开关（当前构筑 / 当前文件 / 全部构筑，禁用裸原生 `<select>`）**、绯红菱钉主下载按钮、「追加 / 粘贴 `.build`」锻铁按钮（点击展开**整宽**深凿拖放与粘贴抽屉，桌面端 `<textarea>` 宽度严格 `≥ 480px`），以及严密垂直居中的「导出选项 / 下载后怎么使用 / 查看实际导出内容」辅助行；继续遵守文件分组、不可解析文件后置不导出、只改写 `additional_text`/`description` 原样保留游戏身份字段与标记语法，以及“尚未在游戏内实测加载”诚实提示。
- **下方三切签一体化视图（默认直出「角色配装槽位盘」）**：
  - 导入有效 `.build` 后**默认直接展示「角色配装槽位盘」**，顶排锻铁切签可一键无损切换至「全阶段全局总览表」或「文件清单与逐项核对」（不可解析文件或零可解析构筑自动落在文件清单显示错误卡）。
  - **主盘与扩展槽全覆盖**：左侧主盘保持做旧氧化锻铁 9-slice 框与 PoE2 I 键 10 格核心装备布局（支持双手武器副手虚影 `双手共占`、沿用槽 `0.82` 柔暗、本级换装熔金高亮、选中柔和内暖金晕光）；凡当前 `.build` 实际包含 **`Weapon2`、`Flask1`、`Charm1`** 等合法槽位，在下方扩展槽区动态渲染，支持选中检视、红绿 Diff 与顶部 `待核对 N 条` 一键跳槽直达；技能连法与天赋洗点保留独立入口。
  - **动态全阶段时间轴与右侧圣物检视**：时间轴节点与全阶段总览表按实际导入阶段数动态生成；右侧呈现与首页同血脉的稀有度受光头牌 + 实体金属双翼装备卡、同级换装快捷切签与左侧语义色条红绿真 Diff（标题层级严格 `h2 → h3 → h4`，不跳级）。

### 6.3 Chrome 扩展全表面与三区语境分层（Three-Zone Context Architecture · 零位图纯 CSS）

从第一性原理出发，不同宿主环境与输入设备决定控件重量与尺寸，**严禁将官网全屏舞台的重工斜面与手机窄屏的 `44px` 触控规则无差别套用到桌面扩展面板与第三方客居浮层**：

- **Zone A · 自有全屏舞台（官网 `/`、`/build/`、`/extension/`、`/craft/`）**：独占整屏视口，承载完整《锻铁展台》仪式材质（`0px` 直角、2px 锻铁斜切、绯红菱钉主钮、9-slice 锤纹金属框），移动端与 `@media (pointer: coarse)` 触控设备保 `44px` 触控区。
- **Zone B · 扩展自有桌面工具面板（`popup` 360px、`guide` 侧栏与设置页 390px、`sites` 站点页）**：运行于桌面键鼠浏览器窄窗，保留暖黑曜金品牌血脉与零位图纯 CSS 铁律，但收口为桌面工具紧凑阶梯——统一 `2px` 利落微角、1px 细边框与极克制顶高光（去 2px 厚斜面与重外投影）；主/次按钮 `34px`、图标钮 `28×28px`、开关行 `34–38px`、行内操作 `30px`、输入框 `36px`；**仅在 `@media (pointer: coarse)`（真实触控设备）自动升回 `44px`**。
  - **自适应弹窗（360px）**：按当前页类型（CoE / 攻略页 / 普通页）收放内容，使用紧凑 20×20 方形青铜开关（`role="switch"`）、真实快照状态判断与面向玩家的隐私边界脚注。
  - **统一设置中心（侧栏设置与 `sites.html`）**：顺滑贯通「服务与 Key」和「自动划词站点」，设置页「测试连接 / 保存服务并返回 / 返回」并排同行不竖堆；完整继承服务/限额草稿保护、显式行内删除确认（默认焦点在取消、`Escape` 回到触发控件）与异步不抢焦点契约。
  - **攻略阅读侧栏（390px）**：补齐顶级 `<h1>` 地标，精简顶栏与分段控制条高度释放正文阅读面积；顶部 `待核对 N 段 ↓` 收为 28px 轻巧玫红标签；点击彩色术语弹出**离线零 Key 迷你术语卡**（顶部 2px 类别色条 + 柔和顶部微光 + 轻描边分类标，**取消“边框套边框”**——译名整行作为无框轻点区，右侧配极简纯平复制图标，绝不暴露 `.json` 文件名）；短句数字疑点上下对读高亮差异，长段旁挂批注并支持展开原文。
- **Zone C · 第三方宿主页客居浮层（`selection/bubble.ts`、CoE `l1.css`、页内译文 `extract/inline.ts`）**：遵循最小侵入、不抢宿主视觉层级、零外部位图与零宿主变量依赖：
  - **浅/深任意网页划词气泡（`selection/bubble.ts`）**：划选英文后仅在选区旁弹出 `32×32px` 迷你 `1A` 矢量悬星浮标（零文字砖、无关闭钮，点空白或 `Esc` 即退）；点击展开自适应宽（`260–380px`）`8px` 柔和圆角浮窗，随宿主页明暗自动切换柔和白/暗石底色，顶栏配 `28×28px` 纯平图标钮（触控 `pointer: coarse` 升 `44px`），先本地词典零 Key 即时列出命中国服术语芯片（单击即复制），下方提供轻巧绯红按钮按需触发 AI 整句翻译。
  - **CoE 暗色工作台浮层（`packages/ui-theme/src/l1.css`）**：保留 Shadow DOM 隔离、候选按钮留在文档中供 ARIA 引用、“PoE2 中文助手 · 非官方”署名与原站 Proceed 最终确认；贴合 CoE 暗色做装界面，统一收为 `4px` 克制微角与 1px `--control-edge` 利落细框（去重斜面），搜索下拉桌面行高 `34px`（触屏 `@media (pointer: coarse)` 升 `44px`），滚动候选聚焦环用 **`outline-offset: -2px`** 内缩根治滚动容器裁切；左下角语言提示条收成 `6px` 紧凑轻横幅 + `28px` 纯平关闭钮。
  - **页内原文旁译文（`extract/inline.ts`）**：`font/color: inherit` + 1px 左侧细线，完全顺应原站排版。
  - 侧栏与划词气泡内的单击复制均等待剪贴板写入成功后再显示成功提示，写入被宿主拒绝时保留清晰可选中文本并提示手动复制。

### 6.4 扩展工具栏迁移清册（Phase 3.2，第 1 批）

以本地 `docs/superpowers/design/poe2-tools-v4/explorations/2026-12-19-popup/fifth-revised/shots/` 为目标。替代 6.3 的旧弹窗布局。当前包不含攻略侧栏。原型中的演示导航、服务名、计数和示例不进入产品。

| 入口 | 本批可操作状态与基准 | 保留及后续分批范围 |
| --- | --- | --- |
| 工具栏首次打开、重新打开 | 选服、保存重试、当前服、设置、非官方署名，见 `first.png` | 升级保留已有设置。完整声明、版本及检查更新移到设置 |
| 五站攻略弹窗 | 本地、缺服务、待译、确认、接收、暂停、原文、停止、补译、失败定位、重译、追加用量、未连接，见 `missing.png`、`confirm.png`、`paused.png`、`mixed.png`、`quota.png` | 与原页共用进度和授权，不能确认旧范围。原页浮球、定位面板、选区卡片的外观另批验收 |
| 普通、受限页 | 本页划词开关、持久规则入口、不可操作提示，见 `compare-web.png` | 持久授权仍在站点管理明确授予。上级目录和撤权恢复随设置中心迁移 |
| Craft of Exile | 按页隔离，沿用当前状态、双开关、错误与刷新 | 独立显示三态与搜索、装备转换必须同批验证，英文显示不能充当停用助手 |
| 设置页 | 接通现有服务、攻略与划词入口。语言、并发用分段选择，见 `general.png`、`limits.png` | 服务编辑、草稿与返回、站点、清理和关于的整页改版另批验收。网站首页、构筑、工坊、扩展介绍本批不改布局 |

弹窗自然高度上限 600px，宽 360px。外框 `1px solid #826944`，顶边 `#e1bd77`，底盘 `linear-gradient(120deg,#201d19,#161412 62%)`。标题栏 `linear-gradient(180deg,#332e25,#201e1b 65%,#1d1a17)`，24px 星标、16px 衬线标题。正文横向留白 18px，站名 20px。主按钮 `linear-gradient(#a63226,#8d2119 32%,#67130f 86%,#751e16)`，边框 `#dcb376`，内影 `inset 0 1px #ffd59646,inset 0 -1px #27030255`。次按钮 `linear-gradient(#37332c,#26231f)`，边框 `#736247`。分段选中为 `linear-gradient(#493b28,#302619)`，边框 `#a27c47`。确认区域在操作原处展开。保留 4.5∶1 文字对比度、亮金键盘焦点、拒绝时保持原设置、返回焦点、减弱动态效果和 44px 触控目标。旧固定 600px 高度、同屏分组及页脚排布不再约束新版。

### 6.5 设置中心迁移清册（Phase 3.2，第 2 批）

基准沿用 6.4 的第五版修订稿。以设置内容区为准，移除模拟浏览器、演示按钮和示例数据。

| 路由及基准截图 | 功能与无障碍约束 |
| --- | --- |
| 默认、#general、#trigger · general、narrow-general、realm-tasks | 游戏服、悬浮球、划词触发。未结束的攻略可逐篇回去处理。Alt 悬停回查与划词卡同批落地 |
| #service、#guide · service、service-ready、service-locked、return-draft、multi、limits、narrow-service | 三个来源纵向排列，保存与启用分开。密码不回填，发送前核对目标，取消测试、草稿保护、返回来源、已保存与使用中、授权与用量均有独立状态 |
| #native、#sites、#add · sites | 五站本地汉化、自动发送、原有划词规则和申请入口。目录权限及撤权恢复的细化交互留给划词批次 |
| #data · data、data-expanded、pending-data | 缓存占用、上限、按站点或全部清除、另行确认彻底删除。保留显示偏好及浏览器权限 |
| #about · about | 实际版本、更新、帮助、反馈、完整隐私和非官方声明 |

替换旧横向导航、各面板单独边框与旧表单列宽。最大宽 1010px，左列 220px，右页顶线 1px #b89358，底色 linear-gradient(113deg,#211e1a,#191714 52%,#171513)，投影 0 12px 42px #05050450。25px 标题下为 8px 旋转 45° 的金菱与渐变细线。选中服务 linear-gradient(106deg,#403323,#2c241b)，边框 #a5814c。字段 100px + 15px + 自适应输入，760px 以下横排导航，550px 以下单列。按钮沿用 6.4。保留当前页标识、键盘焦点、就地确认及取消后的焦点，禁用理由和可处理的攻略紧贴操作。

### 6.6 攻略原页迁移清册（Phase 3.2，第 3 批）

第五版修订稿的 `orb-confirm.png`、`quota-hint.png`、`compare-scope.png`、`compare-stageCold.png` 和 `compare-retryScope.png` 对应五个攻略站点共同使用的阅读器。

| 表面 | 必须保留的行为 |
| --- | --- |
| 单击星标、悬停工具条、键盘、触屏、临时隐藏、左右拖动 | 首次可启动。已有正文译文时只切换显示。任务中暂停或继续。显示原文时停发，恢复中文不自动发。单独的展开入口供触控和键盘使用 |
| 首段、进度、慢响应、收尾 | 只数正文。停止后收完已发请求，不再补发。暂停和上限不能清空进度。设置页可回到同一篇处理 |
| 原位确认、剩余、新增、重译、额度 | 与工具栏共用同一段落范围和费用估算，换篇、换服务或段落变更后旧确认无效。重译保留旧译文并单独确认 |
| 失败、保留英文、逐段定位、详情 | 只在同一服务下对实际已发的失败段免重复确认。保留原文、下一处和按需核对。隐藏时从工具栏可找回 |

保留封闭 Shadow DOM、可信点击、滚动定位、Esc、焦点、触控 44px 和减弱动态。旧进度圆环和常驻文字按钮由 34px 金色星标、下方 12px 计数签替代。计数签底色 #211b13，1px #7c603c 边框。横向工具条间距 6px，底色 linear-gradient(#2b241d,#171513)，1px #89704a 边框，投影 0 6px 22px #0006。确认层 linear-gradient(132deg,#2e271e,#1c1814 72%)，6px 圆角，窄窗换行并限制在视口内。

### 6.7 划词、回查与站点权限清册（Phase 3.2，第 4 批）

以第五版修订稿的 `cards.png`、`compare-lookup.png`、`whole-site.png`、`compare-rules.png` 和 `narrow-sites.png` 为对照。工具栏、常规和原页共用划词方式。

| 表面 | 行为与无障碍契约 |
| --- | --- |
| 浮标、选中即查本地、Alt + T、按住 Alt 悬停 | 悬停默认关闭，只在已有译文上回查，松手或失焦收起临时卡。输入框不取文。查词、回查和已有缓存不调用模型 |
| 双向词条、原文段落、选文、未收录名、结果 | 专名可复制与展开原段。未知名称保留英文，主动解释。句子可翻译，回查不猜词。无服务可去配置并回到选文，确认绑定当前收件方和选文，结果可取消、重试。页面或原文失效清理 |
| 卡片层叠、固定、移动和关闭 | 拖动及键盘移动、Esc、独立取消、焦点、视口缩放、触控和最多六张。新浮标可达，固定卡让位后仍可操作 |
| 其他网页划词、本页临时、路径选择、规则开关、撤权与移除 | 网址去掉查询和片段。Chrome 申请主机权限，扩展按目录边界和开关执行。上级覆盖只禁用子控件，关闭后恢复子项原偏好。同域恢复授权只开启本次所选。最后一条移除才撤权。临时选择不随无关规则变化 |

浮标用 32px 圆形金星。短词卡宽 258px，展开与长文 368px，两侧各留 12px，触控目标至少 44px。卡面用 linear-gradient(113deg,#27221b,#161412)，1px #796445 边框，固定时 #d1a864，圆角 8px，阴影 0 4px 9px #08070652 和 0 12px 32px #05040487。顶栏放手柄、选词、固定和关闭。设置的域名分组沿用纸面、开关和原位确认。旧的常驻说明、全宽列表与亮色卡片随这批替换。

### 6.8 Craft of Exile 显示与本地工具清册（Phase 3.2，第 5 批）

以第五版修订稿的 `smith.png`、`coe-search.png`、`compare-coe.png` 为对照。本节替代 6.4 中暂留的双开关和常驻生效说明。沿用 6.4 的弹窗外框、标题栏和站点设置入口。

| 表面 | 行为与无障碍契约 |
| --- | --- |
| PoE2 英文原站、中文 / 中英对照 / 英文 | 三段单选，键盘焦点可见，读屏报选中态。只改当前页，其他已打开标签页保留原样。最近一次成功选择用于新开和刷新，旧中英对照偏好沿用 |
| 基底与词缀搜索、装备文本转换、导入提示和行定位 | 三种显示均保留原站输入和中文工具，可继续点击原站结果。切显示不拆搜索及转换控件。使用现有 L1 客居浮层、复制与撤回，说明放在关于。按游戏服取词，不用简中覆盖台服 |
| 未连接、载入、词典失败、设置失败、识别不全、PoE1、非英文和缺搜索框 | 只提示当前障碍与操作。状态区保留礼貌播报，区分重试读取、重新连接与手动刷新，避免意外丢失输入。缺搜索框仍可切显示，不代改原站游戏或语言 |
| 站点设置、助手总开关和已关闭时的弹窗 | 管理页总开关影响所有 CoE 页面。关闭恢复原站并停用工具，保留用户填写的内容和显示偏好。弹窗可重新启用，保存失败可重试 |

界面显示三段等宽，底盘 `#151412`，选中 `linear-gradient(#493b28,#302619)`、边框 `#a27c47`，按键焦点亮金，触屏最小 44px。正常时不铺状态卡，异常文字与恢复操作相邻。原型装备样例只用于验证，不在原站叠加演示工具。

### 6.9 与扩展同步的下载说明

仅更新 `/extension/` 已有的静态示意、安装步骤、适用范围、权限与排错说明。示意按 6.8 和本地扩展 `real-cn.png` 排列标题栏、站点行与三段显示，沿用网站现有金属框、文字和间距令牌。保留示意图标题、无交互语义、下载入口、窄屏换行、键盘顺序和原有章节锚点。验收桌面与窄屏，不显示虚构的连接状态。

## 七、已否决方向清单（防后续设计回弹）

以下方案已经用户明确否决，后续任何迭代或外部设计工具不得重新引入：
1. **旧版冷蓝钢蓝扁平化体系（v4）**：不再使用钢蓝 `#0f304d` 主按钮、全屏 1px 细灰框平铺与无浮雕的冷蓝工具箱视觉；
2. **2026-11-29 废弃路线**：严禁复用或参考「装备和它的手记」胸甲静态插画、羊皮手账翻页主屏或把真实操作挤进窄弹窗的方案；
3. **已淘汰图标**：严禁使用青色菱形宝石、混沌石六色人脸、通用开书、单字「译」印或带模糊半像素渐变的 16px 图标；
4. **越界与违规做法**：严禁在扩展视觉表面塞入位图纹理、严禁伪造游戏做装词缀权重或对不可操作装备算假风险、严禁描摹或热链 GGG / 腾讯 / CoE 专有素材、严禁把内部工程/CSS 术语写进面向玩家的文案。

## 八、动效、无障碍与生产实现边界

- **双轨动效与 VFX 工程边界**：
  - **共享底座与 Chrome 扩展轨（`packages/ui-theme`、`apps/poe2-extension`）**：仅允许纯 GPU `transform`/`opacity` 过渡与单向一次性扫光（`ptSheenPass` / `ptForgeSheen`），严禁 Canvas、位图、常驻循环粒子、鼠标移出倒播或逐帧动画 `box-shadow`；任何共享组件动效均须受 `reduced-motion` 自动化单测保护。
  - **官网沉浸 VFX 轨（`apps/site/src/shared/vfx/`，零引入扩展包）**：采用零 2D Canvas、零常驻 rAF 循环架构——挂载于 `body` 首位 `z-index: 0`、收口于顶部 320px 炉火带的静态顶部微光与 10 枚纯 CSS `translate3d/opacity` GPU 合成微尘（`visibilitychange` 后台与软件渲染器立即卸载停帧）、悬停按需单例 `translate3d` 火炬追光（静置零 GPU 层、0 Paint/0 Layout，仅扫主面板与槽位，禁扫细碎嵌套框）、静态稀有度内发光、以及按需一次性交互动效（通货落槌冲击波/微震/词缀扫光、Roll 条 `scaleX` 灌注、I 键入盘错峰落位与切阶段锻印仪式）；严禁全屏 Canvas 循环、全屏无限呼吸层、逐帧改 `radial-gradient` 中心、`box-shadow` 或 `grid-template-rows` 触发布局抖动，数据更新保持 0ms 瞬出且动效随时可打断。
  - **退化与无障碍硬底线**：`≤720px`、`(hover: none)`、`hardwareConcurrency ≤ 4` 或 `saveData` 自动关闭顶带微尘与光标追光、震颤减半；软件渲染 GPU（经文档级单次 WebGL 探针判定并立即 `loseContext()` 释放，无法判定保守静态）自动卸载常驻微尘；`@media (prefers-reduced-motion: reduce)` 下卸载全部微尘、禁用全部 CSS 动画/过渡（保留表达数值长度的 `scaleX` 静态结果），**全部脚本 `scrollIntoView` 强制降级为 `behavior: 'instant'`**；`@media (forced-colors: active)` 隐藏全部 `.vfx-*` 叠层与装饰伪元素，保留清晰系统边框与选中态。
- **输入方式与触控边界（严格区分桌面窄窗与手机触屏）**：网站移动窄屏及所有 `@media (pointer: coarse)` 触控设备下的独立交互控件保证至少 `44px` 点击区；桌面键鼠扩展窄面板（`popup` / `guide` / `sites`）与客居浮层（`bubble.ts` / CoE `l1.css`）遵循桌面紧凑阶梯，禁止用 `@media (max-width: 600px)` 强套 `44px`，改由 `@media (pointer: coarse)` 精准接管触控设备；嵌在连续正文行内的术语词条遵循 WCAG 2.5.8 行内例外，保持自然行高且不得纵向重叠遮挡相邻行文字；网站 720px 及以下隐藏主按钮外凸菱形铆钉、紧凑折叠顶栏与副导航，保证零横向溢出。
- **生产令牌与打包纪律**：`packages/ui-theme/src/tokens.css` 是唯一生产令牌源；任何扩展产物变化均须按 [发版步骤](docs/chrome-extension/development.md#发版步骤) 同步版本、`CHANGELOG.md` 与 `release.json`（已发布版本如 `0.12.1` 不得原地改包）；文案严格遵循 [文案规则](docs/ui-copy.md) 并全部以真实词典核对译名。

## 当前首页字号基线（锻铁展台 M3 已对齐目标）

以下三行描述**当前代码**已实现的首页字号，供 `apps/site/src/testing/home-type-doc.test.ts` 校验。

| 位置 | 字体 | 当前字号 | 字距 |
| --- | --- | --- | --- |
| 首页 hero 标题 | 衬线 700 | `clamp(1.85rem, 3.4vw, 2.95rem)`（`--fs-hero`；默认 16px 根字号下 29.6–47.2px） | .04em |
| 首页 hero 标题（≤720px） | 衬线 700 | `1.65rem`（`--fs-hero-sm`；默认 16px 根字号下 26.4px） | .04em |
| 首页场景标题 | 衬线 700 | `clamp(1.45rem, 2.5vw, 1.95rem)`（`--fs-section`；默认 16px 根字号下 23.2–31.2px） | .06em |

其余历史视觉与交互记录见 [v4 完整归档快照](docs/design-system-v4.md) 与 [改版前快照](docs/design-system-pre-v4.md)。查当前生产行为以源码、测试和版本验收记录为准；查新一轮设计目标以本文为准。
