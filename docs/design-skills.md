# 设计工具与工作约定

状态核对：2026-12-01（本机 OpenDesign 服务与 MCP 已于 2026-11-28 退役卸载；原型原稿保留在 `docs/superpowers/design/poe2-tools-v4/`，Phase 0 v4.5《锻铁展台》封板原型位于其下 `explorations/2026-11-30-obsidian-forge/`）。已公开发行生产基线仍为旧版 v4（网站 0.13.0 与扩展 0.12.1 已于 2026-11-27 随 `6912536` / `ext-v0.12.1` 公开部署发布），新一轮《锻铁展台》Phase 1 迁移正在按里程碑推进（目标网站 0.14.0 / 扩展 0.13.0）。设计工具、技能和产品代码分别维护，不因安装工具而新增网站或扩展依赖。

## 规范入口

| 文件 | 职责 |
| --- | --- |
| [PRODUCT.md](../PRODUCT.md) | 用户、产品能力、来源与验收边界 |
| [DESIGN.md](../DESIGN.md) | 唯一正式设计真源（《锻铁展台》目标规范，并单列当前生产基线） |
| [ui-copy.md](ui-copy.md) | 网站与扩展的文案规则 |
| [CLAUDE.md](../CLAUDE.md) | 工程、数据、字体、版本与操作授权约束 |
| [design-system-v4.md](design-system-v4.md) | 旧版冷蓝直角 v4 归档快照，只用于历史实现核对 |
| [design-system-pre-v4.md](design-system-pre-v4.md) | 更早“锻铜工作台”快照，只用于历史实现核对 |
| `docs/superpowers/design/poe2-tools-v4/` | 本地原型工作目录（含 `explorations/2026-11-30-obsidian-forge/` v4.5 封板原型），本地保留，不入库 |
| `HANDOFF.md` | 本地会话交接，按日期读取，不代替正式规范或新授权 |

用户最新指令优先。产品事实按 PRODUCT 与实际发布／验收记录核对；设计目标按根 DESIGN；当前生产外观按源码和测试核对。旧代码不是撤回新设计的理由，设计稿也不是生产已完成的证据。

网站与扩展的整体体验探索见[迭代方法及推荐路线](design-iteration.md)：覆盖全部界面，共享设计语言并保留任务与宿主环境所需的差异。构筑草稿仅是局部试验，不能代表全产品方案。具体布局通过原型比较和用户体验收敛，不把推荐候选当成已确认规范。对非专业用户先给可体验的可能性、收益、代价及推荐，再询问具体使用感受。

## 原型工作流、Stitch 与 impeccable 的分工

本机原 OpenDesign 工作台（`127.0.0.1:7456`）已于 2026-11-28 退役移除，当前设计探索与落地分工如下：

| 工作 | 本项目用法 |
| --- | --- |
| 本地原型查看与多页调整 | 直接维护 `docs/superpowers/design/poe2-tools-v4/` 下的静态原型并通过本地 HTTP 服务预览；跨方向整页视觉探索可按需使用 Google Stitch + 根 `DESIGN.md` 的单向镜像 |
| 生产代码实施与回归 | Codex／Claude Code／Antigravity 依据根 `DESIGN.md` 和封板原型，在已授权范围内实现并验证 |
| 界面评审、检查与局部精修 | impeccable / `make-interfaces-feel-better` 作为检查与精修工具，服从项目已确认的《锻铁展台》方向，不重新选品牌或视觉方向 |
| 产品事实、正式设计与文案归档 | 唯一真源维护在仓库文档（根 `DESIGN.md` / `PRODUCT.md` / `docs/ui-copy.md`）；Stitch 中只保留由根 `DESIGN.md` 单向派生的 Design System 镜像（项目 `4166812352748156847`，资产 `assets/16737616565798284336`），绝不反向覆盖本地规范 |

同一轮由一个执行者修改一个目标，避免并发写同一文件。设计已确认时，不机械重做方向问答或套用营销模板。impeccable 的一般建议不能把黑曜暗金与绯红锻金主操作、直角浮雕控件、中文衬线、角色配装盘或扩展零位图精工边界改回冷蓝扁平框或通用圆角 SaaS 风格。

### 本地原型目录约定

- 原型位于 `docs/superpowers/design/poe2-tools-v4/`：`index.html` 为构筑／站点／阅读／弹窗演示，另有 `home.html`、`extension.html`、`coe.html`，其权限、下载和翻译操作均为纯前端模拟。
- 原型自带的设计系统位于 `docs/superpowers/design/poe2-tools-v4/design-system/`（`DESIGN.md`、`tokens.css`）；原 `~/.local/share/open-design/` 已随 OpenDesign 退役清理。
- 该目录被 Git 忽略，不提供自动备份。大范围改稿前保留本地快照，不删除旧稿或另起一套活动主目录。
- 同一目录内允许按轮次在 `explorations/` 保存结构候选和只读基线，用相同内容、视口与状态进行比较；活动候选及淘汰原因写入该轮记录。

## impeccable 的安装与项目文件

自 2026-10-02 起，外部设计技能采用用户级安装，由本机更新脚本维护，不随本仓库锁定或安装。以下为现行安装方式记录，不是要求每次执行的命令：

| 技能 | 上游 | 安装方式 | 安装位置 |
| --- | --- | --- | --- |
| make-interfaces-feel-better | https://github.com/jakubkrehel/make-interfaces-feel-better | `npx skills add … -g` | `~/.agents/skills/make-interfaces-feel-better` |
| impeccable | https://github.com/pbakaus/impeccable | `npx impeccable install --global --no-hooks` | `~/.agents/skills/impeccable`；Claude 专用副本为 `~/.claude/skills/impeccable` |

本次读取两端 SKILL.md 均为 4.7.0；执行 `context` 和只读 `doctor --json` 的是用户级 Codex 入口。`context` 在根目录列出了网站、扩展、共享 UI 三个候选，它们都继承根 PRODUCT／DESIGN，没有另一套子目录规范。后续检查具体表面时应在对应 workspace 执行，或传入明确目标；仓库文档整理不需要凭空选一个页面。

`doctor` 仅报告 workspace 继承根 PRODUCT 的提示，没有 schema 修复项，规则注册表可用。继承是预期行为，不能据此生成九份重复产品文档。需要注意：doctor 的通过不证明设计与实现一致，本次旧暖铜规范和 v4 的矛盾来自文件内容核对。

本仓库保持不启用自动编辑 hooks；本轮没有改动用户级安装或 hook 设置。`.impeccable/design.json` 侧车此前已按用户决定删除，本次没有重建。不要为了满足通用技能模板重新创建一份与 v4 并列的视觉权威。需要 live 面板等依赖侧车的功能时，再按届时明确需求生成与当前规范一致的派生文件。

## 原型 → 生产保真落地与目视验收硬门禁

为杜绝“原型效果惊艳、生产落地退回细线扁平”的断层，凡涉及设计语言或整页改版必须遵守以下四条硬规则：

1. **规范防降维（Executable Surface Recipe）**：`DESIGN.md` 不得只写抽象风格词，须将封板原型的核心表面配方（按钮三档立体斜切、装备头牌受光渐变与金属双翼、嵌铜铭牌、深凿圆石槽、无套盒词缀流、锻铁工作台底盘与物理凹槽）写成可直接照抄的精确 CSS 配方，并绑定对应的 `docs/superpowers/design/.../shots/*.png` 基准图文件名。
2. **全表面清册与旧视觉测试解绑**：开工前须列出受影响的全部路由与子状态（首页、构筑空态/交付态/配装盘/总览表、扩展下载页、`/craft/`、扩展弹窗/侧栏/设置/CoE 浮层/划词气泡），严禁漏改既有样式文件（如旧版 `layout.css` / `extension.css` / `frame.css`）。明确区分**功能与可读性硬契约**（正文对比度 ≥ 4.5:1、亮金 `:focus-visible`、业务交互与导出无损——必须保留）与**旧版视觉 CSS 断言**（随新设计同步重塑，不得拿旧扁平断言反向绑架新视觉）；任何自动门禁与封板效果冲突时，立即停下交用户权衡。
3. **真实浏览器防穿帮自检（自动化）**：每批交付前必须运行仓库视觉自检脚本（`node scripts/visual-fidelity-audit.mjs`），实测真实 Chromium 渲染下的全路由多状态，自动核验：
   - 无未授权裸原生 `<select>` 与被挤压过窄的输入框/文本域（桌面端 `<textarea>` 宽度 `< 260px` 即告警）；
   - 同一水平操作行（flex row）相邻元素垂直中线偏移 `≤ 4px`（杜绝基线错位）；
   - 重铸后的主要交互按钮与卡片立体光影/材质覆盖率不退化为纯色扁平；
   - 无水平溢出、无断链 `aria-controls` / 未命名交互控件。
4. **分批人类目视拍板（Human Visual Gate）**：每批完成后必须把生产真实 Chromium 截图与对应原型基准图（`v45-*.png`）并排呈现给用户肉眼确认；**未经用户目视拍板，不得推进下一大阶段，更不得合并至 `main`**。

## 同步与文件归属

1. 改设计时先在本地原型目录（`docs/superpowers/design/poe2-tools-v4/`）或 Stitch 探索稿验证；规则获用户确认后，先更新仓库根 `DESIGN.md` 与相关文案规则，再按需单向同步至 Stitch Design System 镜像。尚未确认的试验不覆盖正式规范。
2. **Stitch 镜像受控近似边界**：Stitch Design System 接口无法精确表达 `0px` 直角、`system-ui` 系统栈或固定 `#0a0b0f` 底色，且服务端 `update_design_system` 会自动按 Material-3 动态色板重写镜像的 `designMd`、`styleGuidelines` 与 `manifestJson.tokens`（当前项目 `4166812352748156847` 资产 `assets/16737616565798284336` 实测读回 `version: "3"`：`roundness: ROUND_FOUR` / `4px`、正文 `INTER`、标签 `PUBLIC_SANS`、动态暗底 `#121317`、派生主辅色 `#cc9e4f` / `#8f221b` / `#828ca1`）。因此 Stitch 镜像**仅用于 Stitch 画布发散构图时的整体氛围参考**，绝不作为规范权威；具体生产令牌、圆角、对比度与交互契约一律以本地根 `DESIGN.md` 为唯一真源，严禁从 Stitch `manifestJson.tokens` 或其重写后的 `designMd` 反向导出到生产代码。每次同步后须调用 `list_design_systems` 核对实际读回值。
3. 生产迁移把目标值映射到 `packages/ui-theme`，保留现有尺寸、字体、许可、素材第 3 类 SHA-256 白名单与打包门禁。原型 token 别名不直接导入产品；完成哪一面就记录哪一面的实际验证。
4. 只有操作、颜色或字体等已确认规则变化才同步规范；某一页面的布局细节留在对应设计说明，避免所有工具维护一份巨型副本。

| 文件类别 | Git 处理 |
| --- | --- |
| PRODUCT、DESIGN、文案／流程文档、生产 token 和源码 | 入库；当前生产源码与根 `DESIGN.md` 目标的差异须明确标注 |
| HANDOFF、`docs/superpowers/` 下的原型、截图、调研与历史稿 | 忽略，本地保留；不能因此删除 |
| `.impeccable/config.local.json`、`.impeccable/questions/` | 本机覆盖配置与会话日志，精确忽略 |
| `.impeccable/config.json`、brief、评审记录、经需求生成的侧车 | 不整体忽略；如新增，先审查是否应共享及是否含本机信息 |

不添加 `DESIGN.md`、`tokens.css` 等全局文件名忽略模式。
