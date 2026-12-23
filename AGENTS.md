# PoE2 Tools 开发指南

## 项目定位

### 当前优先级（2026-12-18）

当前主线为 Chrome 扩展。CoE 提供术语汉化、中文搜索与高级装备文本转换。攻略阅读器在 Mobalytics、Maxroll、poe2.com、PoE Vault 和 Domistae 原页显示中文，支持查看原文与主动划词。可离线使用词库；整段翻译由用户自备 Key（默认 DeepSeek，支持 OpenAI 兼容接口）。接入站点不代表所有页面和模型都已实测。

poe2-tools 是《流放之路 2》（Path of Exile 2，PoE2）辅助工具集：pnpm monorepo，TypeScript 单语言，
纯静态前端 + 构建期脚本，不部署服务端。

第一个工具 `build-l10n`：汉化游戏官方 Build Planner 的 `.build` 文件（JSON，规范见
`docs/build-format.md`）。翻译对象是攻略作者写在 `additional_text` / `description` 里的备注文本
（惯例为"基底名 + 编号词缀行"），输出一份可直接放进 BuildPlanner 目录的中文 `.build`，并在浏览器里
提供中英对照预览。目标语言是简体中文（zh-CN，国服术语）与繁体中文（zh-TW，台服术语）两套独立译名
体系，不做繁简机器互转。


## 阅读顺序

开工前核对当前优先级、[控制工程复杂度](#控制工程复杂度)、[不可破坏的约束](#不可破坏的约束)、开发工作流及常用验证命令。提交、发布或交付前逐项复核本文件末尾的隐私与合规、版本与发布、分支与提交规范和完成标准。当前版本以实际检出及产物为准，历史记录不代表本次验收。

- [项目背景与历次验收](docs/agent-reference.md) 保留版本依据、输入范围及既往验证限制。不得替换已发布的 ZIP，历史真实服务授权不可复用。
- [仓库地图](docs/agent-reference.md#仓库地图) 说明各模块职责，定位相关模块时先读对应条目。
- 涉及视觉、设计系统、原型落地或扩展样式时，必须同时读取 [DESIGN.md](DESIGN.md) 和 [设计技能](docs/design-skills.md)，遵守原型保真、全表面清册、自动化防穿帮与分批人类目视拍板门禁。
- 涉及面向用户文案时，先读 [文案规则](docs/ui-copy.md)。

## 当前代码与验收

- `main`（PR #7，`10b8bc6`）已发布网站 `0.15.0` 与扩展 `0.13.1`：生产 CI 运行 `47053696220` 全绿（`verify` 19m15s → `deploy / pages` 33s → `release-extension` 12s），线上下载包与 GitHub Release `ext-v0.13.1` 逐字节一致（`7,453,177` 字节）；24 面 Chromium 严格视觉审计全部 12 项告警归零。详见 `docs/chrome-extension/release-readiness.md`。

- `main`（PR #6，`17dbe67`）已合入《锻铁展台》Phase 1（网站 `0.14.0` / 扩展 `0.13.0`）；原 `feat/obsidian-forge-redesign` 分支的 `pnpm verify:active` 198 文件／2270 项通过记录保留在 `docs/chrome-extension/release-readiness.md`。

- 网站 0.13.0 的收藏比较按两份完整存档独立核对，使用保存时的步骤评估目标和材料。领域与交互回归已列入 `pnpm test:active`。

- 网站 0.12.0 与扩展 0.12.0 统一共同暗色层次、控件角色、扩展适用范围和阅读处理状态，网站入口与构筑 A 的真实流程衔接，并精简全产品用户可见文案、修正过期入口提示；没有改变产品权限、请求边界、游戏规则或构筑导出。`pnpm verify:active` 2119 项通过／2 项既有跳过；本地完整 `pnpm verify` 6455 项通过、3 项冻结工坊高并发超时（原阈值单独复跑 13 项通过）、2 项既有跳过。真实界面与三阶段 AGY 裁定见 `docs/validation-2026-11-15-system-design.md`，最终产物摘要见 `docs/chrome-extension/release-readiness.md`。实际发行状态以对应提交 CI、网站下载和 GitHub Release 为准。
- 已发布网站 0.11.0 实现已选定的构筑 A 单页交付：默认处理结果与下载，按需核对、主动进入阶段比较；实现与 40 项真实浏览器检查见 `docs/validation-2026-11-15-build-delivery-a.md`。
- 已发布扩展 0.11.1 修复 CoE 长装备文本点击行号后选区未滚入输入框视野的问题；真实 CoE 的 12 组宽窄窗、空行、折行和键盘证据见 `docs/chrome-extension/validation-2026-11-15-line-location.md`。`release.json` 核对当前产物，旧版本必须使用对应 tag 的固定记录。
- 0.11.0／0.11.1 公开基线统一收口的 `pnpm verify:active` 通过（2098 项通过、2 项既有跳过）。此前本地完整 `pnpm verify` 仍记失败：6434 项通过、3 项旧工坊测试超时、2 项既有跳过；三个失败文件单独复跑 29 项通过。单独复跑与历史 CI 均不能代替本次合并／发布提交的完整 CI，入口与边界见 `docs/validation-2026-11-15-release-closeout.md`。

## v4 设计与工具边界（2026-10-23）

- v4 设计已由用户确认；共享颜色、通用按钮、方形开关、真实弹窗、阅读侧栏、翻译设置、站点管理与 CoE 自有浮层已随扩展 0.11.0 发布；网站首页、构筑工作区与扩展介绍页已随网站 0.10.0 部署。根 `PRODUCT.md` 维护产品事实，`DESIGN.md` 维护已确认目标并单列现有生产基线，`docs/ui-copy.md` 维护文案规则；旧视觉规范保留在 `docs/design-system-pre-v4.md`，不再作为新设计依据。
- 设计主工作目录为 `docs/superpowers/design/poe2-tools-v4/`（原 OpenDesign 已于 2026-11-28 退役卸载，本地原型文件完整保留在此目录）。该目录与根 `HANDOFF.md` 只在本地保留，不入库；不自动删除，也不另起活动副本。
- 原型直接在此目录编辑并用静态 HTTP 服务预览；全新版式发散可按需配合 Stitch + `DESIGN.md`，impeccable 用于按已确认规范检查和精修。文件优先级、技能安装层级与同步规则见 `docs/design-skills.md`。不并发修改同一设计，不因工具的通用偏好推翻已确认方向，不自动重建已删除的 impeccable 侧车。
- 原型 token 只作目标参考，生产令牌仍统一在 `packages/ui-theme`；不直接把原型 `:root` 样式注入产品或 CoE。原型测试与真实产品验收分别记录。
- v4 生产迁移已随 PR #2 合入 main 并发布（扩展 0.11.0、网站 0.10.0）；开发分支 `feat/v4-ui-migration` 已删除，后续在主工作区进行。

## 控制工程复杂度

- 从玩家要完成的操作出发，先明确成功条件、判定依据、必须保留的行为和可接受的降级。用独立证据验证玩家实际看到的结果和安全边界。覆盖率、请求成功率和写回率只作辅助。
- 批量处理、增加例外或付费实测前，先用代表性正例和可能推翻方案的反例做最小验证，优先离线走实际入口。说不清新一轮实测会改变什么决定，就不重复跑。
- **核心前提一旦被推翻，立即停下受影响的批量处理、衍生修补、付费验证和发布。** 主动说明影响，追查同源数据、实际使用处和依赖该前提的测试。先纠正前提或安全降级，再判断哪些措施应保留、简化或删除。
- 分清数据、站点结构、接口协议和样本问题，在对应层解决，优先修正数据、复用或删减现有逻辑、安全降级。新增词条导致误匹配时，先查原文和匹配范围，禁止靠逐词特判、模型特判或重试掩盖数据问题。
- 单个反例可以直接加入回归。新增特判、重试或协议前，说明影响范围、共性依据、不处理的后果，以及最简单的替代方案为何不够。审查先看机制是否必要，再看实现是否正确。
- 即使前提仍成立，同一根因连续两轮都需要增加例外时，也要停止逐例修补，复核职责边界，优先评估能否删除或合并已有机制。
- 按完整用户流程集中验收和发版。核心目标已满足且剩余问题可安全降级时，说明限制并收尾。若需继续修复，说明仍受阻的操作或安全风险，不默认追加下一阶段。

## 扩展工程收敛（2026-09-26）

扩展负责词典与文本转换，由 CoE 判定游戏规则。禁止逐基底、词缀 ID 或等阶范围设置准入名单。实测样本用于回归，已知原站问题单独提示，避免无变化的重复验证。参考扩展仅学习结构，不复制专有代码或词库。具体取舍见[扩展工程教训](docs/chrome-extension/engineering-lessons.md)。

## 不可破坏的约束

- **游戏术语以本服官方原文为准。** 从采集、手工表、构建到展示和导出，国服与台服分别核对。名称、标题、词缀和游戏内说明须逐条追溯到本服同版本、同一对象、同一字段的完整原文。ID 只能确认对象，英文同名、效果相同或已有对应词缀都不能证明官方标题相同。
- **补词只做查证和收录。** 禁止自行翻译、拼词、按效果推导、跨服转写或用模型、`content-l10n` 等工具补写游戏用语。手工录入正式译名须逐字转录，疑似笔误另记。可人工核对官方候选、映射占位符顺序。界面文案、攻略正文、社区用语和解释可以翻译，别名可辅助搜索，均不得充当正式译名。
- 同名异译按具体对象区分。若本服只有英文或占位符、查不到原文、歧义或冲突未解、无法合规收录，跳过该项并保留可搜索的英文。未核实的译名不得写入正式词库、用于固定替换、指定给模型或作为测试的标准答案。
- 原文是否一致、来源分级、收录和再分发许可分别核实。`primary`、`gray`、`manual` 都不能单独证明官方措辞或授权。手工转录和合并表须保留实际来源。历史文档、旧表、已有测试和已发布版本不构成例外。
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
  网站在用户浏览器里不向第三方站点发请求。用户主动翻译或明确开启该站自动翻译后，仅扩展后台可将当前已展开的可信攻略正文或主动划选的文字及必要语境发往用户自选服务商。正文范围不明时停止新增正文请求，保留本地词库与手动划词。设置中的连接测试仅发送简短测试消息；
  CoE 内容脚本与取文脚本不发网络请求；扩展不内置任何 API Key。
- zh-CN 与 zh-TW 词典平行生成，绝不用 OpenCC 之类工具互转填充空缺。
- 天赋与宝石表随游戏版本快照，`meta.json` 必须记录对应版本；不同版本的表不混用。
- 本地提交与推送按[分支与提交规范](#分支与提交规范)执行。未经用户明确要求，不执行 `rebase`、`reset`，也不创建或切换分支。

## 开发工作流

- 先读 `docs/build-format.md`、相关 spec、测试和调用方，再修改；bug 修在根因处。
- 只实现当前需求；优先标准库与已安装依赖，未经明确同意不新增生产依赖。
- 非平凡逻辑先写一个能复现问题的最小测试，再写最小实现。
- 保留工作树中的无关修改；不顺手格式化任务外文件。
- 新增数据源：先在 `docs/data-sources.md` 登记许可与风险等级，再写适配器。
- 词典验收按出处、版本和匹配依据逐条核对变更，期望值须有独立于待验表和生成结果的依据。按实际影响检查预览、导出、攻略显示、模型请求中的术语和缓存，验证歧义未解或缺译时能保留原文。
- `untranslated`、`missing` 和跨服差值只用于定位缺口，禁止为清零而补译。报告官方一致性时，按同一版本和范围分别统计逐字一致、仅格式差异、异名、缺失和未核验，区分节点数与去重标题数。
- 词典更新按[换版手册](docs/dictionary-update.md)和[来源登记表](docs/data-sources.md)执行。先核对各服实际版本与收录条件，再更新 `data/dict/_overrides/versions.json`。天赋换版必须固定 GGG 导出，运行 `pnpm dict:fetch-passives`，逐服复核原文、身份、缺项和差异报告，按摘要离线确认后才能生成正式词典。禁止手改快照或摘要放行。
- 运行 `pnpm dict:build` 后检查本次各服是否确实更新。任一请求更新的服被跳过都算失败，不能沿用旧文件当作本次成功。词缀同步还须以同批响应生成扩展投影；同一 ID 有多种原句且无法消歧时，隔离整组及同英文模板，禁止按出现顺序配对。
- 运行 `pnpm dict:check` 核对各表版本、来源、实际内容和计数，含天赋完整主树、标题与英文索引。只在独立核实各服变动后按[换版手册](docs/dictionary-update.md#复核词典变动)更新 `integrity.json` 的对应项。禁止用构建结果自动更新基线，禁止给缺记录的缓存补造来源。另查审计与覆盖率。若 `packages/ui-theme` 的 coverage.test 因新名称字符失败，运行 `pnpm ui-theme:fonts`，先用独立提交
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

### 攻略阅读器回归

- 原页走 `src/extract/index.ts` → `startQuick` / `scanPage` → `src/background/quick.ts` 的 `runQuick`。划词另走 `src/selection/capture.ts` → 后台授权检查 → `src/guide/selection.ts` 的 `translateSelection`，单段测试不能替代原页验收。入口变更时同步迁移验证和仓库地图。
- 按页面结构差异在 `apps/poe2-extension/tests/reader-pages.test.ts` 补脱敏样本，用合成文字覆盖正文出现前后、切阶段、实际请求范围与次数、写回和还原。默认测试不得依赖私有快照或真实 API。
- 接口改动先用模拟响应覆盖参数冲突、断流和限流，再按当次授权轮换站点与服务商抽检。报告区分离线回归、实页识别、模拟翻译和真实服务结果，注明缓存命中与未测范围。单页成功不能推断整站或其他模型可用。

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
pnpm dict:fetch-passives # 采集天赋候选与差异报告，核对后按换版手册确认
pnpm dict:build    # 读取正式天赋快照，抓取其他表。--offline 复用缓存
pnpm dict:stats --offline # 同步扩展词缀，复用上述交易站响应
pnpm dict:static   # 采集并核对三服交易站静态名称
pnpm dict:check    # 离线核对各表版本、来源、实际内容、审计与覆盖率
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
  推送含 `.github/workflows/` 改动时，HTTPS 令牌需要 `workflow` 权限（SSH 不受影响）。

## 分支与提交规范

- 用户授权实施后，Agent 自行判断提交时机。对本任务已完成且通过必要验证的逻辑变更，可直接执行本地 `git commit`，无需逐次确认。只读任务、用户要求暂不提交或必要验证未通过时不提交。
- 只有用户明确同意推送后，Agent 才能在授权范围内执行 `git push`。本地提交不代表同意推送。
- `main` 保持可构建。开发分支用稳定可读的名字，经 PR 合入。禁止 force-push `main`。
- 提交采用 Conventional Commits 1.0.0：`<type>(<scope>): <简体中文摘要>`。
- type：`feat`、`fix`、`docs`、`test`、`refactor`、`perf`、`build`、`ci`、`chore`、`revert`。
- scope：`build-core`、`dict-builder`、`build-l10n`、`dict`、`data`、`docs`、`ci`、`ui-theme`、`extension`；跨域时省略。
- 一次提交一个逻辑变更，含相关测试与文档。修改前检查工作区和暂存区，按文件或改动块精确暂存，提交前复查实际差异与暂存内容。无法分离已有改动时保留现状并说明。禁止 `git add .` 和 `git add -A`。提交后报告短哈希和验证结果。
- 破坏性变更用 `type(scope)!:` 并加 `BREAKING CHANGE:` footer。

## 完成标准

- 只报告本轮实际运行的验证及其输出；失败或跳过要说明原因。
- 大改动完成后对照 spec 检查范围、任务外复杂度、数据来源合规与隐私风险。
