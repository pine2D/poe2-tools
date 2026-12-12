# PoE2 Tools 项目参考

[项目约定](../AGENTS.md) 保留开发、隐私、发布及验收门禁。以下路径相对于仓库根，历史版本不替代当前检出。

## 项目定位

### 当前优先级（2026-12-03）

当前主线为 Chrome 扩展：在 `beta.craftofexile.com` 新版 PoE2 英文界面映射国服简体术语，支持中文搜索与高级装备文本转换；另提供攻略范围预览、离线零 Key 术语对照卡、原文旁／侧栏对照及主动划词翻译。整段翻译由用户自备 Key（默认 DeepSeek，支持 OpenAI 兼容接口），扩展不内置 Key。

`main`（PR #7，合并提交 `10b8bc6`）已合入并经生产 CI `47053696220` 发布网站 `0.15.0` 与扩展 `0.13.1`（官网 `/downloads/poe2-extension-0.13.1.zip` 与 GitHub Release `ext-v0.13.1`，`7,453,177` 字节，SHA-256 `4c06cd2d...`）：完成全仓暖黑曜锻铁零偏蓝色盘与 4 张站点纹理图统一、官网独占纯 GPU 客户端级 VFX 引擎与退化门禁、全站四级边框与弹性等高按钮体系、构筑「全阶段总览表」暖黑曜锻铁矩阵重塑，以及扩展全表面零位图精工与侧栏术语卡锚定修复。扩展目前通过网站与 GitHub Release 分发开发预览，未上架 Chrome 应用商店；当前开发分支 `feat/cws-launch-014` 正围绕扩展 `0.14.0` Chrome 应用商店首次公开发布做收口（`guide-v9` 定向语义补强与 16 条小账本复测、全套真机闭环验收与商店材料刷新；`0.5.5` 词典暂不动，留待 12 月 11 日 PoE2 `1.0.0` 开服后单开 `0.14.1` 刷新）。发布与验收状态见 `docs/chrome-extension/release-readiness.md`，语义复核预案见 `docs/chrome-extension/quality-reassessment-2026-11-14.md`。

网站 `0.15.0` 在 `0.14.0` 首页装备检视台、构筑 I 键 10 槽配装盘与 `/craft/` 轻量化归档基础上，进一步落地暖黑曜锻铁全站统合、客户端级纯 GPU VFX 演出与构筑全阶段总览矩阵（保留既有 `data/craft/catalog.json`、`pnpm craft:check` 与历史回归测试）。独立简体中文做装网站／自研完整制作模拟器计划仍然搁置；不自动推进权重、品质、特殊制作或路线研究，此决定不等于原目标完成。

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

### 既有发布与验收历史

- v4 界面迁移已于 2026-10-23 通过 PR #2 以合并提交 `93763c5` 合入 main；main CI 运行 39960241092 的 verify、deploy / pages、release-extension 全部成功。`feat/v4-ui-migration` 已合并并删除（本地与远端），后续工作沿主工作区开展。
- `feat/translation-bridge` 的 CoE 修复、攻略提取／对照、阅读工作区、自动划词与 0.10.1 UI 整改已通过 PR #1 合入 main（`4608705`）。后续统一使用主工作区，三个旧 worktree 与对应已合并分支已清理；未入库资料已归档在忽略目录 `docs/superpowers/worktree-archive/2026-10-22-merge-main/`。
- 扩展 0.11.0 已发布，其产物记录保留在 `ext-v0.11.0` tag；已发布版本（含 0.10.1）不能替换 ZIP 内容，后续改包须升版本。发布与工程证据见 `docs/chrome-extension/release-readiness.md`；v4 各批验收见 `docs/chrome-extension/validation-2026-10-23-v4-*.md` 与 `docs/validation-2026-10-23-v4-site.md`，复盘与第二轮用户裁定见 `docs/validation-2026-10-23-v4-ui-retrospective.md`；0.10.1 的交互记录见 `docs/chrome-extension/validation-2026-10-22-sidebar-compact.md` 与 `validation-2026-10-22-scope-selection.md`。
- 2026-10-23 的完整 `pnpm verify` 以当时 CI 为准：PR CI 与 main CI 均通过。本地完整门禁的超时经诊断为宿主 CPU 吞吐波动（`docs/validation-2026-10-23-v4-integration.md`），本地结果不作放行依据。
- 0.5.0、0.6.0 真实服务质量周期已因语义错误停止；封存、重复和最终付费浏览器未执行。后续阅读与 UI 验收使用本机合成响应，不能替代语义验收；不自动重开旧周期或复用剩余额度。失败证据见 `docs/chrome-extension/validation-2026-10-20-bridge.md`。
- 0.7.0 范围与原位对照、0.8.0 阅读工作区等历史契约及验收保留在 `docs/chrome-extension/`，当时“本地候选”“未发布”只描述对应时间点。Windows 日常 Chrome 完整流程、真实中文输入法及读屏仍有未验收项；任意真实装备导入未验收（只验证自造样本）。
- 根目录 `HANDOFF.md` 是本地会话交接底稿，不入库；以文件内日期核对时效，不把历史方案当成当前实现或授权。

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
