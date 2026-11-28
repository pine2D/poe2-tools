# 设计工具与工作约定

状态核对：2026-11-28（本机 OpenDesign 服务与 MCP 已于 2026-11-28 退役卸载；原型原稿保留在 `docs/superpowers/design/poe2-tools-v4/`）。v4 共享样式、弹窗、阅读侧栏、翻译设置、站点管理与 CoE 自有浮层已随扩展 0.11.0 发布；网站首页、构筑工作区与扩展介绍页已随网站 0.10.0 部署；前一公开版本为网站 0.9.1、扩展 0.10.1。设计工具、技能和产品代码分别维护，不因安装工具而新增网站或扩展依赖。

## 规范入口

| 文件 | 职责 |
| --- | --- |
| [PRODUCT.md](../PRODUCT.md) | 用户、产品能力、来源与验收边界 |
| [DESIGN.md](../DESIGN.md) | 已确认的 v4 视觉与交互规范；单独标明迁移前生产基线 |
| [ui-copy.md](ui-copy.md) | 网站与扩展的文案规则 |
| [CLAUDE.md](../CLAUDE.md) | 工程、数据、字体、版本与操作授权约束 |
| [design-system-pre-v4.md](design-system-pre-v4.md) | 旧设计快照，只用于历史实现核对 |
| `docs/superpowers/design/poe2-tools-v4/` | 本地原型工作目录，本地保留，不入库 |
| `HANDOFF.md` | 本地会话交接，按日期读取，不代替正式规范或新授权 |

用户最新指令优先。产品事实按 PRODUCT 与实际发布／验收记录核对；设计目标按根 DESIGN；当前生产外观按源码和测试核对。旧代码不是撤回新设计的理由，设计稿也不是生产已完成的证据。

网站与扩展的整体体验探索见[迭代方法及推荐路线](design-iteration.md)：覆盖全部界面，共享设计语言并保留任务与宿主环境所需的差异。构筑草稿仅是局部试验，不能代表全产品方案。具体布局通过原型比较和用户体验收敛，不把推荐候选当成已确认规范。对非专业用户先给可体验的可能性、收益、代价及推荐，再询问具体使用感受。

## 原型工作流、Stitch 与 impeccable 的分工

本机原 OpenDesign 工作台（`127.0.0.1:7456`）已于 2026-11-28 退役移除，当前设计探索与落地分工如下：

| 工作 | 本项目用法 |
| --- | --- |
| 本地原型查看与多页调整 | 直接维护 `docs/superpowers/design/poe2-tools-v4/` 下的静态原型并通过本地 HTTP 服务预览；跨方向整页视觉探索可按需使用 Google Stitch + `DESIGN.md` |
| 生产代码实施与回归 | Codex／Claude Code／Antigravity 依据正式规范和原型，在已授权范围内实现并验证 |
| 界面评审、检查与局部精修 | impeccable / `make-interfaces-feel-better` 作为检查与精修工具，服从项目已确认的设计，不重新选品牌或视觉方向 |
| 产品事实、正式设计与文案归档 | 维护上表中的仓库文档，不能只存在于某个外部工具目录 |

同一轮由一个执行者修改一个目标，避免并发写同一文件。设计已确认时，不机械重做方向问答或套用营销模板。impeccable 的一般建议不能把钢蓝主按钮、直角控件、中文衬线和阶段表改回其他风格。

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

## 同步与文件归属

1. 改设计时先在本地原型目录（`docs/superpowers/design/poe2-tools-v4/`）或 Stitch 探索稿验证；规则获用户确认后，同步根 DESIGN、相关文案规则和原型设计系统。尚未确认的试验不覆盖正式规范。
2. 生产迁移把目标值映射到 `packages/ui-theme`，保留现有尺寸、字体、许可与打包门禁。原型 token 别名不直接导入产品；完成哪一面就记录哪一面的实际验证。
3. 只有操作、颜色或字体等已确认规则变化才同步规范；某一页面的布局细节留在对应设计说明，避免所有工具维护一份巨型副本。

| 文件类别 | Git 处理 |
| --- | --- |
| PRODUCT、DESIGN、文案／流程文档、生产 token 和源码 | 入库；当前生产源码与 v4 目标的差异须明确标注 |
| HANDOFF、`docs/superpowers/` 下的原型、截图、调研与历史稿 | 忽略，本地保留；不能因此删除 |
| `.impeccable/config.local.json`、`.impeccable/questions/` | 本机覆盖配置与会话日志，精确忽略 |
| `.impeccable/config.json`、brief、评审记录、经需求生成的侧车 | 不整体忽略；如新增，先审查是否应共享及是否含本机信息 |

不添加 `DESIGN.md`、`tokens.css` 等全局文件名忽略模式。
