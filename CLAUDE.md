# PoE2 Tools 开发指南

## 项目定位

### 当前优先级（2026-12-03）

当前主线为 Chrome 扩展：在 `beta.craftofexile.com` 新版 PoE2 英文界面映射国服简体术语，支持中文搜索与高级装备文本转换；另提供攻略范围预览、离线零 Key 术语对照卡、原文旁／侧栏对照及主动划词翻译。整段翻译由用户自备 Key（默认 DeepSeek，支持 OpenAI 兼容接口），扩展不内置 Key。

`main`（PR #6，合并提交 `17dbe67`）已合入《锻铁展台》Phase 1（网站 `0.14.0` / 扩展 `0.13.0`）。当前分支 `feat/obsidian-forge-fidelity` 为网站 `0.15.0` 与扩展 `0.13.1` 收口候选（待 PR CI 完整放行与合入 `main`）：完成全仓暖黑曜锻铁零偏蓝色盘与 4 张站点纹理图统一、官网独占纯 GPU 客户端级 VFX 引擎与退化门禁、全站四级边框与弹性等高按钮体系、构筑「全阶段总览表」暖黑曜锻铁矩阵重塑、以及扩展全表面精工与侧栏术语卡锚定修复。扩展通过网站与 GitHub Release 分发开发预览，未上架 Chrome 应用商店。实际发行以合入 `main` 后的对应提交 CI、网站下载和 GitHub Release 为准，见 `docs/chrome-extension/release-readiness.md`。整段语义质量仍未通过，离线预案见 `docs/chrome-extension/quality-reassessment-2026-11-14.md`。

网站 `0.15.0` 候选在 `0.14.0` 首页装备检视台、构筑 I 键 10 槽配装盘与 `/craft/` 轻量化归档基础上，进一步落地暖黑曜锻铁全站统合、客户端级纯 GPU VFX 演出与构筑全阶段总览矩阵（保留既有 `data/craft/catalog.json`、`pnpm craft:check` 与历史回归测试）。独立简体中文做装网站／自研完整制作模拟器计划仍然搁置；不自动推进权重、品质、特殊制作或路线研究，此决定不等于原目标完成。

面向用户的入口为根 `README.md`、`docs/chrome-extension/README.md` 与 `docs/chrome-extension/install.md`；构建、发版和验收索引放在 `docs/development.md`、`docs/chrome-extension/development.md`。不要把新用户 README 写成施工日志。具体已测／未测范围见 `docs/chrome-extension/compatibility.md`，未经实际浏览器验收不得扩大兼容性声明。

poe2-tools 是《流放之路 2》（Path of Exile 2，PoE2）辅助工具集：pnpm monorepo，TypeScript 单语言，
纯静态前端 + 构建期脚本，不部署服务端。

第一个工具 `build-l10n`：汉化游戏官方 Build Planner 的 `.build` 文件（JSON，规范见
`docs/build-format.md`）。翻译对象是攻略作者写在 `additional_text` / `description` 里的备注文本
（惯例为"基底名 + 编号词缀行"），输出一份可直接放进 BuildPlanner 目录的中文 `.build`，并在浏览器里
提供中英对照预览。目标语言是简体中文（zh-CN，国服术语）与繁体中文（zh-TW，台服术语）两套独立译名
体系，不做繁简机器互转。

Path of Building（PoB）的 XML / 分享码不是首版输入；相关调研结论保留在本地
`docs/superpowers/research/`，日后作为扩展再立项。

当前状态：`packages/build-core`、`packages/dict-builder` 与 `apps/site`（分支代码版本 0.15.0）已实现；`data/dict/` 已有 zh-CN / zh-TW 的
词缀、天赋、宝石、物品基底与传奇、升华、职业、槽位词典（宝石与物品名来自 poe2db 列表页，gray）。游戏内加载输出文件的真机验收待做。
更新本段时只写事实，不把"计划"写成"已完成"。

## 当前代码与验收

- 分支 `feat/obsidian-forge-fidelity`（本地候选网站 `0.15.0` / 扩展 `0.13.1`，基于已合入 `main` 的 PR #6 `17dbe67`）完成全仓暖黑曜锻铁统一、官网纯 GPU VFX 引擎、构筑总览矩阵重塑与多轮分屏 Codex／五角色盲审收敛；本机活跃门禁 `verify:active` 等效校验全绿（7 包 `tsc` 0 错、`biome check --error-on-warnings` 1538 文件 0 错 0 警、`test:active` 199 文件通过 / 1 文件既有跳过、2292 项通过 / 2 项既有跳过、扩展 `0.13.1` 打包与发布闸门、网站构建与资源白名单、词典与制作目录校验全过），24 面 Chromium 严格视觉审计全部 12 项告警归零；含归档旧工坊在内的完整 `pnpm verify` 放行以 PR 与合并提交的远端 CI 为准。详见 `docs/chrome-extension/release-readiness.md`。

- `main`（PR #6，`17dbe67`）已合入《锻铁展台》Phase 1（网站 `0.14.0` / 扩展 `0.13.0`）；原 `feat/obsidian-forge-redesign` 分支的 `pnpm verify:active` 198 文件／2270 项通过记录保留在 `docs/chrome-extension/release-readiness.md`。

- 网站 0.13.0 的收藏比较按两份完整存档独立核对，使用保存时的步骤评估目标和材料。领域与交互回归已列入 `pnpm test:active`。

- 网站 0.12.0 与扩展 0.12.0 统一共同暗色层次、控件角色、扩展适用范围和阅读处理状态，网站入口与构筑 A 的真实流程衔接，并精简全产品用户可见文案、修正过期入口提示；没有改变产品权限、请求边界、游戏规则或构筑导出。`pnpm verify:active` 2119 项通过／2 项既有跳过；本地完整 `pnpm verify` 6455 项通过、3 项冻结工坊高并发超时（原阈值单独复跑 13 项通过）、2 项既有跳过。真实界面与三阶段 AGY 裁定见 `docs/validation-2026-11-15-system-design.md`，最终产物摘要见 `docs/chrome-extension/release-readiness.md`。实际发行状态以对应提交 CI、网站下载和 GitHub Release 为准。
- 已发布网站 0.11.0 实现已选定的构筑 A 单页交付：默认处理结果与下载，按需核对、主动进入阶段比较；实现与 40 项真实浏览器检查见 `docs/validation-2026-11-15-build-delivery-a.md`。
- 已发布扩展 0.11.1 修复 CoE 长装备文本点击行号后选区未滚入输入框视野的问题；真实 CoE 的 12 组宽窄窗、空行、折行和键盘证据见 `docs/chrome-extension/validation-2026-11-15-line-location.md`。`release.json` 核对当前产物，旧版本必须使用对应 tag 的固定记录。
- 0.11.0／0.11.1 公开基线统一收口的 `pnpm verify:active` 通过（2098 项通过、2 项既有跳过）。此前本地完整 `pnpm verify` 仍记失败：6434 项通过、3 项旧工坊测试超时、2 项既有跳过；三个失败文件单独复跑 29 项通过。单独复跑与历史 CI 均不能代替本次合并／发布提交的完整 CI，入口与边界见 `docs/validation-2026-11-15-release-closeout.md`。

### 既有发布与验收历史

- v4 界面迁移已于 2026-10-23 通过 PR #2 以合并提交 `93763c5` 合入 main；main CI 运行 39960241092 的 verify、deploy / pages、release-extension 全部成功。`feat/v4-ui-migration` 已合并并删除（本地与远端），后续工作沿主工作区开展。
- `feat/translation-bridge` 的 CoE 修复、攻略提取／对照、阅读工作区、自动划词与 0.10.1 UI 整改已通过 PR #1 合入 main（`4608705`）。后续统一使用主工作区，三个旧 worktree 与对应已合并分支已清理；未入库资料已归档在忽略目录 `docs/superpowers/worktree-archive/2026-10-22-merge-main/`。
- 扩展 0.11.0 已发布，其产物记录保留在 `ext-v0.11.0` tag；已发布版本（含 0.10.1）不能替换 ZIP 内容，后续改包须升版本。发布与工程证据见 `docs/chrome-extension/release-readiness.md`；v4 各批验收见 `docs/chrome-extension/validation-2026-10-23-v4-*.md` 与 `docs/validation-2026-10-23-v4-site.md`，复盘与第二轮用户裁定见 `docs/validation-2026-10-23-v4-ui-retrospective.md`；0.10.1 的交互记录见 `docs/chrome-extension/validation-2026-10-22-sidebar-compact.md` 与 `validation-2026-10-22-scope-selection.md`。
- 2026-10-23 的完整 `pnpm verify` 以当时 CI 为准：PR CI 与 main CI 均通过。本地完整门禁的超时经诊断为宿主 CPU 吞吐波动（`docs/validation-2026-10-23-v4-integration.md`），本地结果不作放行依据。
- 0.5.0、0.6.0 真实服务质量周期已因语义错误停止；封存、重复和最终付费浏览器未执行。后续阅读与 UI 验收使用本机合成响应，不能替代语义验收；不自动重开旧周期或复用剩余额度。失败证据见 `docs/chrome-extension/validation-2026-10-20-bridge.md`。
- 0.7.0 范围与原位对照、0.8.0 阅读工作区等历史契约及验收保留在 `docs/chrome-extension/`，当时“本地候选”“未发布”只描述对应时间点。Windows 日常 Chrome 完整流程、真实中文输入法及读屏仍有未验收项；任意真实装备导入未验收（只验证自造样本）。
- 根目录 `HANDOFF.md` 是本地会话交接底稿，不入库；以文件内日期核对时效，不把历史方案当成当前实现或授权。

## v4 设计与工具边界（2026-10-23）

- v4 设计已由用户确认；共享颜色、通用按钮、方形开关、真实弹窗、阅读侧栏、翻译设置、站点管理与 CoE 自有浮层已随扩展 0.11.0 发布；网站首页、构筑工作区与扩展介绍页已随网站 0.10.0 部署。根 `PRODUCT.md` 维护产品事实，`DESIGN.md` 维护已确认目标并单列现有生产基线，`docs/ui-copy.md` 维护文案规则；旧视觉规范保留在 `docs/design-system-pre-v4.md`，不再作为新设计依据。
- 设计主工作目录为 `docs/superpowers/design/poe2-tools-v4/`（原 OpenDesign 已于 2026-11-28 退役卸载，本地原型文件完整保留在此目录）。该目录与根 `HANDOFF.md` 只在本地保留，不入库；不自动删除，也不另起活动副本。
- 原型直接在此目录编辑并用静态 HTTP 服务预览；全新版式发散可按需配合 Stitch + `DESIGN.md`，impeccable 用于按已确认规范检查和精修。文件优先级、技能安装层级与同步规则见 `docs/design-skills.md`。不并发修改同一设计，不因工具的通用偏好推翻已确认方向，不自动重建已删除的 impeccable 侧车。
- 原型 token 只作目标参考，生产令牌仍统一在 `packages/ui-theme`；不直接把原型 `:root` 样式注入产品或 CoE。原型测试与真实产品验收分别记录。
- v4 生产迁移已随 PR #2 合入 main 并发布（扩展 0.11.0、网站 0.10.0）；开发分支 `feat/v4-ui-migration` 已删除，后续在主工作区进行。

## 扩展工程收敛（2026-09-26）

遵循 `docs/chrome-extension/engineering-lessons.md`：扩展负责词典与文本转换，不再建立逐基底／词缀ID／等阶范围准入名单，不代替CoE判定游戏规则。已有实测记录用于回归，已知原站问题单独提示。按完整用户流程合并交付，避免零碎发版和无变化的重复验证。参考扩展仅学习结构，不复制专有代码或词库。

## 仓库地图

- `packages/build-core/`：纯 TypeScript、无 DOM。`.build` 无损解析与序列化、标记语法分词、
  词典匹配、翻译管线。浏览器与 Node 共用。
- `packages/dict-builder/`：Node 脚本（tsx 运行）。`cache.ts` 是词典构建唯一发网络请求的模块（按日缓存到
  `data/cache/`，`--offline` 复用）；界面字体源由 `packages/ui-theme/scripts/build-fonts.mjs` 手动下载（唯一另一处联网脚本）。
  `adapters/` 是"已解析 JSON → 词典类型"的纯函数；`build.ts` 编排并写 `data/dict/<locale>/`，`check.ts` 做结构校验、
  审计与覆盖率回归门禁。
- `packages/ui-theme/`：设计语言共享包 `@poe2-tools/ui-theme`（私有，不单独计版本）。`src/tokens.css` 是唯一的令牌块（颜色、字体、尺寸阶梯 `--fs-*`／`--sp-*` 与动效，只有深色；CoE 注入样式不往原站文档写令牌，在 `l1.css` 的 `:host` 以 px 声明所用阶梯子集，与 tokens.css 的 rem 值按 16px 等值；`--fs-*` 为 rem，弹窗根字号固定 16px，网站与侧栏随浏览器字号缩放），`src/testing/` 是只供测试用的辅助（CSS 解析、对比度、尺寸门禁检查器 `size-gate.ts`），不进任何产物；
  `src/motif.ts`、`src/noise.ts` 是母题与颗粒的唯一源，`scripts/build-motif-css.mjs` 生成 `src/generated/`；`src/components/*.css`
  是 `pt-*` 组件样式（`switch.css` 用于扩展弹窗及侧栏方形复选框、`provenance.css` 只用于弹窗；`stagehead.css` 是阶段名衬线（阶段看板与首页对照带示例），由构筑页与首页入口引入）；`src/l1.css` 是 CoE 注入 UI 的 L1 样式，扩展内容脚本以 adoptedStyleSheets 挂进各 Shadow DOM；`fonts/popup.css` 是扩展弹窗的字体声明，只指向弹窗独立子集 `serif-sc-popup.woff2`（收字见 `scripts/popup-text.txt`，不进 `fonts.css`，网站不下载）；`fonts/guide.css` 为阅读侧栏、设置和站点管理声明独立 `serif-sc-guide.woff2`（收字 `scripts/guide-text.txt`，预算 98,304 字节，只用于固定标签，不进网站 fonts.css）；`fonts/serif-sc-l1.woff2` 是 CoE 注入界面的衬线子集（family “PoE2 Serif SC L1”，收 `data/l10n/coe-beta/ui.zh-CN.json` 全部译文与 `apps/poe2-extension/src/content/*.ts`、`src/provenance.ts` 的中文文案，不含 ASCII，预算 131,072 字节；不进 `fonts.css`，网站不下载）；`scripts/build-fonts.mjs` 生成 `fonts/` 下的字体分片、`fonts.css`、`coverage.json` 与 `LICENSES/`；
  `scripts/compliance.mjs` 是许可文件与素材白名单判定的唯一实现。`fonts/` 与 `src/generated/` 是生成物：入库、不手改、Biome 排除。
- `apps/site/`：Vite + React 静态站。拖入或粘贴 `.build` → 对照预览 → 下载中文 `.build`。首页与扩展说明在 `src/pages/`，构筑和历史工坊在 `src/features/`（构筑页导入后默认显示 `build-l10n/components/Delivery.tsx` 处理结果，逐项核对使用 `build-l10n/preview/` 就地展开，阶段比较主动进入 `build-l10n/stages/`；下载范围独立于阅读模式，导出选项与实际输出位于结果区，深入比较时保留文件清单及窄屏横向滚动）；令牌与组件样式来自 `@poe2-tools/ui-theme`，页面专属样式在 `src/shared/styles/`，由各页面入口按级联顺序引入（首页与扩展介绍页共用的 CoE 搜索候选示意样式在 `src/shared/styles/l1-demo.css`，类前缀 `l1demo__`，门禁 `src/testing/l1-demo.test.ts`；历史工坊只引入冻结的 `src/features/craft/legacy-*.css`，不接入 ui-theme）。词典由 `scripts/sync-dict.mjs` 从 `data/dict/` 复制到 `public/dict/`（不入库）随站发布；`scripts/sync-fonts.mjs` 把字体许可文件与根目录 `NOTICE` 复制到 `public/fonts/`、`public/NOTICE.txt`（不入库）；`scripts/sync-extension.mjs` 按 `apps/poe2-extension/release.json` 把扩展 zip 复制到 `public/downloads/`（不入库）；测试用 happy-dom。
- `apps/poe2-extension/`：Chrome 扩展（Manifest V3，权限为 `storage`、`activeTab`、`scripting`、`sidePanel`，无安装时强制授予的全站 host 权限；自动划词使用用户逐站授予的可选 host 权限，划词使用固定有界请求后台，常驻内容脚本只匹配 `https://beta.craftofexile.com/*`）。`scripts/build.mjs` 构建 `dist/`（content.js、`selection.js`（按需划词，不联网）、`background.js`（核对当前文档授权、执行有界请求）、`extract.js`（按需注入的页面会话：提取、原文定位与自有译文容器，不联网）、`guide.html`（攻略翻译侧边栏）、`sites.html`（自动划词站点设置）与 `assets/guide-dictionary.json`、`assets/guide-stats.json`（国服原始词缀独立投影）、popup 及其弹窗字体子集 `serif-sc-popup`、侧栏／站点固定标签子集 `serif-sc-guide`、注入衬线字体 `assets/serif-sc-l1.woff2`、词典、LICENSE、NOTICE、NotoSerifSC-OFL.txt、图标；manifest 的 `web_accessible_resources` 只向 beta 页开放词典与这个字体），`scripts/check.mjs` 校验 manifest、产物白名单、字体许可与素材白名单，`scripts/generate-icons.mjs` 手动重新生成图标，`scripts/package.mjs` 打包到 `artifacts/`（不入库）。版本号独立于网站，唯一来源是该目录的 `package.json`（`manifest.json` 的 `version` 须一致，构建时核对）；发布记录 `release.json` 入库。
- `packages/l10n-core/`：扩展的术语匹配核心，纯 TypeScript、无 DOM、无 Chrome API；扩展运行时与打包校验共用。
- `packages/guide-core/`：攻略翻译核心，纯 TypeScript、无 DOM：文档契约、正文术语识别、修饰词、占位保护、提示词、流式拆分、译后核对、缓存键。
- `data/l10n/`：扩展专用数据——`coe-beta/ui.zh-CN.json`（manual 界面译文）、`aliases.zh-CN.json`（manual 别名）、`coe-beta/tablets.zh-CN.json`（gray 石板名）；构建扩展时与 `data/dict/zh-CN/items.json`、独立 `data/l10n/stats/` 两服原始词缀及 `data/craft/catalog.json`（名称对照）一起裁剪进 `assets/dictionary.json`。`guide/terms.zh-CN.json`（manual 攻略术语表）、`guide/abbreviations.zh-CN.json`（manual 简称表）与 `data/dict/zh-CN/gems.json`、`passives.json`、`items.json`、`data/dict/_overrides/ascendancies.json`、`classes.json` 一起生成 `assets/guide-dictionary.json`。
- `data/dict/<locale>/`：生成的词典，入库并标注 generated；按表分文件（`stats.json`、`passives.json`、
  `gems.json`、`items.json`、`ascendancies.json`、`classes.json`、`inventories.json`），来源等级记在每张表的
  `_meta.tier`，灰区表可整体删除而不影响 primary 表；`meta.json` 记录各服版本、来源哈希、审计计数与覆盖率
  基线；`_review/` 是待人工复核清单。
- `data/dict/_overrides/`：手工三语表（升华、职业、槽位）与配置（`versions.json` 各服版本、
  `stat-order.json` 占位符顺序、`stat-winners.json` 同键冲突取舍）。改这里 → 重跑 `pnpm dict:build`。
- `data/fixtures/synthetic/`：自造的最小 `.build` 样本，入库。`data/fixtures/local/`：第三方
  导出的真实样本，只在本地，永不提交。
- `docs/build-format.md`：`.build` 格式速查与本仓库的翻译字段清单（权威来源：GGG 开发者文档
  Build Planner 一节）。
- `docs/data-sources.md`：数据源登记表（来源 / 覆盖 / 许可 / 风险等级 / 开关）。新增任何
  数据源前必须先在此登记。
- `docs/superpowers/`：research、specs、plans、设计原型与截图；本地保留，不入库（见 `.gitignore`）。正式产品、设计与文案规则分别放在根 `PRODUCT.md`、`DESIGN.md` 和 `docs/ui-copy.md`。

## 不可破坏的约束

- 输出的 `.build` 必须仍能被游戏加载：只改写 `additional_text` 与 `description` 的文本；
  `id`、`unique_name`、`inventory_id`、`level_interval`、`slot_x`、`slot_y`、`weapon_set`、
  `name`、`link` 以及所有未知字段原样保留。未启用翻译时，解析 → 序列化必须与输入语义等价
  （键、顺序、值全部不变）。
- 标记语法（`<red>{...}`、`<b>{...}`、`<rgb(r,g,b)>{...}`，可嵌套）原样保留，翻译只作用于
  标记内外的文本节点；花括号配对不能被破坏。无法解析的标记按纯文本透传。
- 未命中词典的行保留英文原文并在预览中标记；不做模糊猜测替换。
- 词典来源分三级并按表分文件：primary（官方交易站三服 API、GGG 官方数据导出、PoB2 仓库 MIT 数据）、
  gray（poe2db.tw 等无明确授权的来源）、manual（`data/dict/_overrides/` 手工表）；等级记在每张表的
  `_meta.tier`。灰区适配器必须带总开关、限速与标识性 User-Agent，能整体下线而不影响 primary 覆盖的功能。
- 禁止把专有或无授权数据文件放进仓库：「PoE2'说'中文」浏览器扩展（All Rights Reserved）、
  PoeCharm2 的 CSV（无 LICENSE）、PobTools-zh 数据包、任何客户端解包产物。只允许学习其结构。
- 不解包游戏客户端；不调用需要 OAuth 的 GGG API；官方交易站静态端点只在构建期抓取并缓存。
  网站在用户浏览器里不向第三方站点发请求。扩展仅攻略翻译侧边栏与划词后台可在用户主动翻译后，将所选文字及范围内的必要语境发往用户自选服务商；设置中的连接测试仅发送简短测试消息；
  CoE 内容脚本与取文脚本不发网络请求；扩展不内置任何 API Key。
- zh-CN 与 zh-TW 词典平行生成，绝不用 OpenCC 之类工具互转填充空缺。
- 天赋与宝石表随游戏版本快照，`meta.json` 必须记录对应版本；不同版本的表不混用。
- 未经用户明确要求，不执行 commit、push、rebase、reset，也不创建或切换分支。

## 开发工作流

- 先读 `docs/build-format.md`、相关 spec、测试和调用方，再修改；bug 修在根因处。
- 只实现当前需求；优先标准库与已安装依赖，未经明确同意不新增生产依赖。
- 非平凡逻辑先写一个能复现问题的最小测试，再写最小实现。
- 保留工作树中的无关修改；不顺手格式化任务外文件。
- 新增数据源：先在 `docs/data-sources.md` 登记许可与风险等级，再写适配器。
- 词典更新：先按各服实际版本改 `data/dict/_overrides/versions.json`，运行 `pnpm dict:build`，检查日志里的
  审计计数与覆盖率。若 `packages/ui-theme` 的 coverage.test 因新名称字符失败，运行 `pnpm ui-theme:fonts`，先用独立提交
  `chore(ui-theme): 更新字体分片` 提交 `packages/ui-theme/fonts/`（覆盖只增不减，旧词典在这个提交下仍能通过测试），再用独立提交
  `chore(dict): 更新词典至 <游戏版本>` 提交词典；两个提交各自都要能通过 `pnpm verify`。覆盖率下降需先查原因，不要直接
  `--allow-regression`。`data/dict/zh-CN/items.json`、`stats.json`、`gems.json`、`passives.json`、`data/dict/_overrides/ascendancies.json`、`classes.json`、`data/l10n/`（含 `data/l10n/guide/`）或 `data/craft/catalog.json` 的变化会改变扩展 zip，`pnpm verify` 的
  扩展发布闸门随之失败：在同一个 `chore(dict)` 提交里升扩展补丁版本（`apps/poe2-extension/package.json` 与 `manifest.json`），
  在 `apps/poe2-extension/CHANGELOG.md` 写一段“词典更新至 <游戏版本>”，运行 `pnpm extension:release` 并一起提交 `release.json`，
  保证该提交单独通过 `pnpm verify`。
- 改 `data/l10n/coe-beta/ui.zh-CN.json` 或扩展内容脚本的中文文案后，若 `packages/ui-theme` 的 coverage.test 报注入衬线子集缺字，运行
  `pnpm ui-theme:fonts --offline` 重新生成 `fonts/serif-sc-l1.woff2`，与扩展版本、扩展 CHANGELOG、`release.json` 放进同一提交。
- 涉及游戏内渲染的结论（中文是否显示、`name` 截断、国服客户端行为）必须来自真机；未验证就
  明确写"待验收"。
- 文档与用户可见文本用简体中文；标识符用英文；代码注释用简体中文。

## 常用验证命令

```bash
pnpm install --frozen-lockfile
pnpm test:active   # 当前产品相关测试；不替代完整门禁
pnpm verify:active # 日常门禁；全仓类型/格式/构建/数据 + 当前产品测试
pnpm verify        # typecheck + lint + test + 扩展打包与发布闸门 + build + dict:check + craft:check，与 CI 同构
                   # （扩展在 verify 里构建两次：extension:package 一次，根 build 递归一次，属预期）
pnpm extension:package       # 构建并校验扩展，打出可复现 zip（apps/poe2-extension/artifacts/，不入库）
pnpm extension:release-check # 核对 zip 与 apps/poe2-extension/release.json 一致（verify 内含）
pnpm extension:release       # 有意发版时运行：先升扩展版本、写扩展 CHANGELOG，再打包并改写 release.json
# 新克隆单独运行 pnpm build 或网站构建前，先 pnpm extension:package：网站构建要复制扩展 zip，缺包即失败
pnpm dev           # 本地启动静态站
pnpm dict:build    # 联网生成词典（按日缓存；--offline 复用缓存；--allow-regression 放行覆盖率下降）
pnpm dict:check    # 入库词典的结构校验、审计与覆盖率回归比较
pnpm ui-theme:fonts # 手动运行：联网下载固定提交的字体源，重新生成 packages/ui-theme/fonts/（不进 verify）
pnpm ui-theme:motif # 手动运行：由 motif.ts 重新生成母题 CSS 与 SVG（不联网，不进 verify）
```

## 隐私与合规

- 不提交 `.env*`、令牌、本机绝对路径、`data/fixtures/local/`、`data/cache/`。
- 入库词典每个文件必须能追溯到 `docs/data-sources.md` 里的登记项；生成物文件头或
  `meta.json` 写明来源与游戏版本。
- 同类工具曾因抄袭同行代码与数据被 DMCA 整仓下架；不复制任何同类工具的代码或数据文件。
- 游戏内文本版权归 Grinding Gear Games 与腾讯；本仓库 MIT 许可只覆盖自有代码。

## 版本与发布

- Semantic Versioning 2.0.0；`CHANGELOG.md` 按 Keep a Changelog 维护（首个发布前创建）。
- `apps/site` 通过 Cloudflare Pages 发布静态站（`.github/workflows/deploy.yml`，凭据在仓库 secrets）；词典随构建产物一起发布。
- 词典更新不单独发网站版本；网站行为变化才升网站版本。词典更新会改变扩展产物，扩展要随之发补丁版（见“开发工作流”的词典更新）。
- 扩展 `apps/poe2-extension` 版本独立于网站：唯一来源是它的 `package.json`（`manifest.json` 须一致，构建时核对），更新日志在
  `apps/poe2-extension/CHANGELOG.md`。入库的 `apps/poe2-extension/release.json` 是发布闸门：`pnpm verify` 与 CI 重新打包后核对
  版本、文件名、字节数与 SHA-256，不一致即失败。会改变扩展 zip 的改动：扩展源码、`packages/l10n-core`、`packages/guide-core`、`data/l10n/guide/`、`data/dict/zh-CN/gems.json`、`passives.json`、`data/dict/_overrides/ascendancies.json`、`classes.json`、网站与扩展共用的
  `packages/item-core`（只为网站改它也算）、`packages/ui-theme` 中扩展用到的部分（令牌、母题、弹窗组件、L1 样式、弹窗字体子集与弹窗衬线文案 `scripts/popup-text.txt`、侧栏固定标签子集 `serif-sc-guide` 与 `scripts/guide-text.txt`、注入衬线字体子集 `serif-sc-l1` 及其收字来源（`data/l10n/coe-beta/ui.zh-CN.json`、内容脚本中文文案）、完整声明；只为网站改它也算）、扩展用到的数据、根目录 `LICENSE`、依赖与 `pnpm-lock.yaml` 升级（构建链版本）。
  有意发版：升版本 → 写扩展 CHANGELOG → `pnpm extension:release` → 提交；只在 Linux（含 WSL）上发版；
  步骤见 `docs/chrome-extension/development.md` 的“发版步骤”。
- 推送 main 触发网站部署（扩展 zip 随站发布在 `/downloads/`），部署成功后 `release-extension` job 创建 tag `ext-v<版本>` 与
  GitHub Release（附件是同一个 zip，不标为 Latest；已有一致的 Release 即跳过，缺附件补传，草稿、多余附件或内容不一致即失败）。
  CI 的 verify 还比对 GitHub 上已发布的同版本附件，内容不同即失败：已发布的版本只能升版本，不能 amend。
  推送由用户执行；推送含 `.github/workflows/` 改动时，HTTPS 令牌需要 `workflow` 权限（SSH 不受影响）。

## 分支与提交规范

- `main` 保持可构建；开发分支用稳定可读的名字，经 PR 合入；禁止 force-push `main`。
- 提交采用 Conventional Commits 1.0.0：`<type>(<scope>): <简体中文摘要>`。
- type：`feat`、`fix`、`docs`、`test`、`refactor`、`perf`、`build`、`ci`、`chore`、`revert`。
- scope：`build-core`、`dict-builder`、`build-l10n`、`dict`、`data`、`docs`、`ci`、`ui-theme`、`extension`；跨域时省略。
- 一次提交一个逻辑变更，含其测试与文档；只显式暂存本次文件，不用 `git add -A`。
- 破坏性变更用 `type(scope)!:` 并加 `BREAKING CHANGE:` footer。

## 完成标准

- 只报告本轮实际运行的验证及其输出；失败或跳过要说明原因。
- 大改动完成后对照 spec 检查范围、任务外复杂度、数据来源合规与隐私风险。
