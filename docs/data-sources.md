# 数据来源与收录范围

更新词典请按[换版手册](dictionary-update.md)操作。归档工坊及旧版采集与许可记录保留在[来源明细与历史记录](data-sources-history.md)。已撤回的做法不能用作恢复译文的依据。

## 当前游戏词库

来源等级、是否与本服游戏原文一致、是否可收录和再分发分别核对。仅在构建期访问已登记的公开来源。灰区源经统一缓存、标识性 User-Agent 和串行限速访问，关闭方式见换版手册。

| 词库与入口 | 来源、等级与配对依据 | 使用范围和缺证处理 |
| --- | --- | --- |
| 天赋 · `dict:fetch-passives`、`dict:build` | 下列 GGG 固定导出及本服主树 `name`，成表 gray | 构筑按 ID。攻略无 ID 时同名节点必须全部有唯一一致的译名 |
| 词缀 · `dict:build`、`dict:stats` | [国际服](https://www.pathofexile.com/api/trade2/data/stats)、[国服](https://poe.game.qq.com/api/trade2/data/stats)、[台服](https://pathofexile.tw/api/trade2/data/stats) 的交易站原句，primary | 构筑、装备和攻略。组、类型与 ID 一致且两侧原句各自唯一才收录。重复变体不按顺序匹配 |
| 天赋授予的宝石 · `dict:fetch-passives`、`dict:build` | 沿用下文四份主树快照和 gray 管理。GGG 与英文官网核对授予物，WeGame 只提供完整物品 ID，台服官网提供 `grantedSkill.baseType` | 仅用于台服构筑预览的完整 ID 匹配。无 ID 的正文、按名搜索和国服不使用台服原文 |
| 已切割宝石 · `dict:build` | [RePoE 英文 skill_gems](https://github.com/repoe-fork/poe2/blob/master/data/skill_gems.json)，仅沿用[既有英文身份范围](data-sources-history.md#primary)，primary | 只取 ID 和英文全名，按 ID 预览、按名称保护原文。无中文配对 |
| 装备基底、传奇 · `dict:build` | [国际服交易站物品](https://www.pathofexile.com/api/trade2/data/items) 的 `type` 和传奇 `name`，primary | 两类英文索引分开保存。仅基底可用于识别装备基底行。无中文配对 |
| 通货、符文等 · `dict:static` | 三服交易站 `/api/trade2/data/static` 的 `group.id + entry.id` 和 `text`，primary | CoE 与攻略。图片冲突或缺项不补名 |
| 职业、升华、槽位、占位顺序 | `_overrides`，manual | 仅英文身份、关系和数值顺序。无游戏中文补表 |
| 攻略术语、简称、CoE 操作 | `data/l10n`，manual | 游戏名称核对本服静态名称。社区解释与界面文案不能作为正式译名。`dict:guide` 采集的第三方任务、人物、关键词仅为历史候选 |
| 装备签名 · `dict:equipment` | 固定提交的 PoB2 数据及交易站物品摘要，见[专项记录](data-sources-history.md) | 只提供装备身份与结构，不能推导中文译名 |

三服交易站静态响应未声明精确补丁号。构筑表的 `gameVersion` 是目标版本，扩展原始词缀和静态名称将上游版本记为 `unknown`。禁止用抓取日期代替补丁号。游戏文本不适用本仓库 MIT 许可。

词典更新只收录本服、同版、同一对象同一字段的原文。缺项、冲突、跨服和占位项保留英文，不能借同名节点或相反效果补译。历史示例和第三方快照只作查证线索。

- 三服交易站公开静态清单 [国际服](https://www.pathofexile.com/api/trade2/data/items)、[国服](https://poe.game.qq.com/api/trade2/data/items)、[台服](https://pathofexile.tw/api/trade2/data/items) 均属 primary，沿用交易站静态端点的构建期缓存、来源哈希与游戏文本版权边界。三服清单缺少通用对象 ID，分组条数和顺序也不同。两侧各自存在同名原文、传奇基底相同、英文同名或 PoE2DB 列表链接一致，都无法证明同一对象的两种原文。正式构建已撤回这一批配对，停止读取 PoE2DB 列表和两服中文物品响应。旧表和旧样本不作为后续配对依据。
- 1.0 双服各保留 1,350 个宝石 ID、1,772 个英文基底名和 524 个英文传奇名。RePoE 的 `base_item.id` 须与记录键一致，仅保留有效 `display_name`，不使用其他语言文件或客户端资源。英文物品清单只从装备分组取基底，传奇名只收 `flags.unique` 标记的对象。三类通用配对均为零。天赋授予的宝石另按主树对象记录。交易站静态表按独立 ID 匹配的 42 条分级未切割宝石名称不受影响。
- 天赋只依据下方登记的主树标题。交易站配置词缀只能证明整句，无法证明独立标题。
- 未取得本服同字段原文的内容不进入正式输出和模型术语表。用户界面、攻略作者的正文和社区表达与游戏词条分开处理。
- CoE 操作和说明仍用界面文案。装备导入只解析装备文本自身的字段，不能用界面词条反查类别或面板属性。旧版独有的材料名、跨字段抽取的菜单标签和词缀名、手写材料句和概率变体停止打包。攻略仅在两服分别核对正式名称，手工维护的别名和攻略行话不能作为游戏译名。升华、职业和槽位表只提供英文身份。配装盘的核心槽短标签用于网站操作。
- 词缀保留两侧来源和完整模板。固定数字不变，只在原有 `#` 处代入数值。英文相同、译文或数值顺序不同且没有对象身份时，构筑备注原样保留。装备识别可按输入中已有的词缀 ID 消歧。只匹配反义词、缺少等级或多出最高等级尾注时，不拼接中文。
- 天赋和宝石的英文索引独立于中文词条。记录原名不计作翻译。常规检查仍比较词缀样本，命中率不能证明官方来源。未确认的地名、人物、关键词和攻略补表只可作为查证线索。旧版译文不再回放。

## 1.0 来源与静态名称核对（2026-12-23）

`data/dict/_sources/integrity.json` 分服记录构筑词缀、宝石、物品和扩展词缀、静态名称的核对摘要。首次记录前，从缓存重建两服正式表并核对来源、计数及审计，扩展词缀另行回放。摘要用于发现后续变化。通用宝石、基底和传奇只核对英文身份、来源、审计与译名表为空。天赋授予物另由主树清单核准。后续如有可用证据，先按本服同版本、同对象、同字段逐项登记和核验收录条件，再调整准入检查。换版时须[逐项复核变动](dictionary-update.md#复核词典变动)。

重新采集交易站静态名称的[国际服](https://www.pathofexile.com/api/trade2/data/static)、[国服](https://poe.game.qq.com/api/trade2/data/static)和[台服](https://pathofexile.tw/api/trade2/data/static)响应。下列三项在 `Forgemarks` 组的 ID 与图片均能对应，按各服 `text` 原文收录。国服从 644 条增至 647 条，台服 647 条名称不变。

| 条目 ID | 英文 | 国服 | 台服 |
| --- | --- | --- | --- |
| `crimson-copper` | Sanguar Resin | 血兽树脂 | 腥紅銅錠 |
| `crimson-leather` | Sanguar Thread | 血兽丝线 | 腥紅皮革 |
| `crimson-silver` | Sanguar Oil | 血兽油脂 | 腥紅銀錠 |

## 1.0 词缀核对（2026-12-23）

台服的 `explicit.stat_3119172063` 和 `explicit.stat_588512487` 各有两种原句，英文各只有一种。两侧响应没有标明哪条对应，不能取第一条。其他同一 ID 有多种原句的情况也按此原则处理，即使两边条数相同。

| 与 0.15.23 相比 | 冲突 ID | 隔离的英文模板 | 构筑词典撤回条数 | 攻略回放减少命中 |
| --- | ---: | ---: | ---: | ---: |
| 国服 | 76 | 128 | 128 | 128 |
| 台服 | 80 | 130 | 132 | 128 |

同一模板可能关联多个 ID。回放按 4,611 条去重样本计，双服都没有新增命中或改译。未裁决的跨 ID 同文冲突另计，国服 4 组、台服 6 组。

## 双服天赋

- 以 [GGG 技能树导出](https://github.com/grindinggear/poe2-skilltree-export/tree/1.0.0) 的固定标签和 Git blob 校验 `raw.githubusercontent.com/grindinggear/poe2-skilltree-export/<标签>/data.json`。只取 Default 主树有英文标题的节点，以数字编号、字符串 ID、英文全名核对[英文官网](https://pathofexile2.com/game/passive-skill-tree)的[页面数据](https://pathofexile2.com/internal-api/content/game-passive-skill-tree)。不合入主树外节点与替换天赋。
- 国服取[腾讯 WeGame 游戏助手](https://www.wegame.com.cn/helper/poe2/#/rank)页面引用的 `wegame.gtimg.com/.../helper/poe2/assets/` 天赋模块，静态读取导出的 `nodes`。台服取[二代官网天赋树](https://pathofexile2.tw/game/passive-skill-tree)的[页面数据](https://pathofexile2.tw/internal-api/content/game-passive-skill-tree)。两服独立按编号及 ID 核对 `name`，仅展开链接显示文字及去掉首尾空白。未标明客户端补丁，未做游戏内验收。

两服主树按 gray 管理，受 `DICT_ENABLE_GRAY=0` 控制。关闭 PoE2DB 不影响主树。[WeGame 协议第 8.2、9 条](https://www.wegame.com.cn/contract/) 和[台服条款第 7、8 条](https://pathofexile.tw/legal/terms-of-use-and-privacy-policy) 有复制、提取和分发限制。未确认再分发许可，收录不表示获得授权。游戏文本不适用本项目 MIT 许可。网页、脚本和原始下载包不入库。

### 主树授予的宝石

仅对照上述四份已登记的 Default 树。以主树数字编号、字符串 ID 和授予位置为准，直接授予与 `variantEffects[].effect` 按编号分开核对。GGG 导出与英文官网的宝石全名须相同，三处宝石对象的 `baseType` 与各自的 `typeLine` 一致，并核对 `gemSkill` 图片路径。腾讯同位置的 `grantedSkill` 只用于确认完整物品 ID。只收录台服对象上的宝石名，不使用天赋标题、效果句、替换天赋或普通同名宝石。国服字段没有宝石中文名称。英文身份与既有英文索引另行对照。

2026-12-23 对照 1.0.0 导出和三份公开主树。72 个节点共 65 处直接授予、27 处分支授予。一个物品在三处出现，合计 90 个完整物品 ID，台服名称逐字一致 90 个，格式差异、异名、缺失、未核验各 0 个。国服这 90 个 ID 均缺少可核实的同字段中文名。4 个英文名还用于其他物品，未向同名对象扩展。节点 `7979` 的台服标题为「元素湧動」，授予物名为「元素波動」。节点 `15622` 的分支 `53147` 授予的 Leylines 与普通同名宝石是两个 ID。

台服专表 `data/dict/zh-TW/grantedGems.json` 的来源、版本和数量见该表及同目录 `meta.json`。只在构筑预览按原样的完整物品 ID 匹配。单独存表避免更改攻略天赋文件的来源摘要和译文缓存。关闭灰区来源时和主树一起移除。

沿用主树的采集、版本和再分发限制，仅保留原名和核对所需的身份，不收录描述、图片或原始资源。网页没有声明精确客户端补丁，未验证游戏内显示，也没有获得额外的再分发授权。

正式快照位于 `data/dict/_sources/`。节点索引覆盖完整基线，含保留英文的节点。来源文件、原始响应和生成表分层核对。更新入口与核对范围见[换版手册](dictionary-update.md)。

### 1.0 首批核对（2026-12-22，次日重新采集复核）

两服各 5,421 个主树节点。国服与来源逐字相同 5,343 个、仅格式不同 70 个、8 个占位保留英文。台服逐字相同 5,353 个、仅格式不同 68 个。攻略按空白等规则合并后，每服有 2,177 个不同英文标题。国服 13 个同名异译、4 个涉及占位，台服 44 个同名异译，均保留英文。两服另有 6 个全大写标题沿用原有过滤规则。

# 界面字体与素材（2026-09-28 登记）

网站界面改版（PoE2 设计语言，一期）使用的字体与视觉素材。只用自绘 SVG/CSS 与 SIL OFL 1.1 字体；不使用、不热链、不描摹 Grinding Gear Games、腾讯、Craft of Exile 的任何素材或纹样，也不使用 Fontin（exljbris 许可禁止再分发，而且不含中文）。

- **字体**：Noto Serif SC、Noto Serif TC、Cinzel，取自 [google/fonts](https://github.com/google/fonts) 固定提交 [`23e54b51`](https://github.com/google/fonts/tree/23e54b51ddffbc7713c583748e3bd86f62b1fa4a)（2026-09-29 选定）的 `ofl/notoserifsc/`、`ofl/notoseriftc/`、`ofl/cinzel/`。许可为 SIL Open Font License 1.1；三套字体的 OFL.txt 和 name 表都没有保留字体名（RFN），子集不改内部名称，页面用站点私有别名“PoE2 Serif SC”“PoE2 Serif TC”“PoE2 Cinzel”。
- **版权行**：Noto Serif SC、Noto Serif TC 以字体 name 表为准，为 `(c) 2017-2024 Adobe (http://www.adobe.com/).` 和 `Noto is a trademark of Google Inc.`；上游 OFL.txt 头部写的是 `Copyright 2012 Google Inc. All Rights Reserved.`，与 name 表不一致，许可文件两行都保留。Cinzel 为 `Copyright 2020 The Cinzel Project Authors (https://github.com/NDISCOVER/Cinzel)`。
- **来源等级与风险**：上游是 google/fonts 官方仓库，许可明确，按固定提交下载并校验下表的 SHA-256，风险等级为低；不属于 gray，不需要灰区总开关。
- **获取方式**：`packages/ui-theme/scripts/build-fonts.mjs`（`pnpm ui-theme:fonts`，只手动运行）只请求 `raw.githubusercontent.com` 上该提交的 6 个文件，User-Agent 固定为 `poe2-tools-ui-theme (github.com/pine2D/poe2-tools)`，缓存到 `data/cache/ui-fonts/<提交号>/`（不入库）；下载后先按下表校验，任何一个不一致就中止。常规构建和 CI 不联网，也不运行 subset-font。
- **产物与开关**：分片、`fonts.css`、`coverage.json` 与每个家族一份的许可文件都在 `packages/ui-theme/fonts/`（生成、入库；该目录为 SIL OFL 1.1，项目的 MIT 许可不覆盖它）。许可文件随网站发布为 `/fonts/<Family>-OFL.txt`。删除 `fonts/` 并去掉页面入口对 `@poe2-tools/ui-theme/fonts.css` 的引入，即回到系统字体。
- **开发依赖**：`subset-font@2.9.0`（BSD-3-Clause），只在构建期切分字体，不进入网站或扩展产物。传递依赖：fontverter 2.0.0（BSD-3-Clause）、harfbuzzjs 1.6.x（MIT；精确版本以 pnpm-lock.yaml 为准）、wawoff2 2.0.1（MIT）、woff2sfnt-sfnt2woff 1.0.0（MIT）、pako 1.0.11（MIT AND Zlib）、argparse 2.0.1（Python-2.0）、p-limit 3.1.0 与 yocto-queue 0.1.0（MIT），都是纯 JS/wasm，没有原生二进制和安装脚本。
- **《通用规范汉字表》一级字表**：`packages/ui-theme/scripts/tongyong-level1.txt`，3500 行、每行一字，按字表序号排列，用于常用字分片（改版规格 §7.3）。字表由国务院 2013 年以《国务院关于公布〈通用规范汉字表〉的通知》（国发〔2013〕23号）公布，按《著作权法》第五条，国家机关具有行政性质的文件不适用该法。文本取自 Unicode 汉字数据库 [Unihan 16.0.0](https://www.unicode.org/Public/16.0.0/ucd/Unihan.zip)（Unicode License v3；Unihan.zip 的 SHA-256 为 `b8f000df69de7828d21326a2ffea462b04bc7560022989f7cc704f10521ef3e0`）`Unihan_OtherMappings.txt` 的 `kTGH` 字段：取值为 `2013:1` 至 `2013:3500` 的字，按序号排列。字体脚本只读取入库的这份文件，不联网获取它。
- **自有素材**：品牌标识「1A · 悬星白金芯」（32px 站点 `favicon.svg` 与 `apps/site/public/favicon.svg`、页内 `--pt-motif-gem-ring` 与 CoE Shadow DOM 平涂刻面、16px 像素矩阵与 32/128 矢量源均定义在 `packages/ui-theme/src/motif.ts`）、保留的琥珀装饰母题「符文菱结」（`src/generated/motif.css` 中的臂/角饰/菱结、`logo.svg`、`knot-full.svg`）以及颗粒（`src/noise.ts`）均为自绘，没有第三方来源。
- **素材白名单**（由 `packages/ui-theme/scripts/compliance.mjs` 判定）：仓库和构建产物里的全部 png、jpg、webp、gif、svg、woff、woff2、ttf、otf 都必须属于以下三类之一，否则测试或构建失败：① 字体分片，登记目录 `packages/ui-theme/fonts/`，逐片 SHA-256 由脚本同时生成的 `fonts/coverage.json` 承载；② 母题与站点图标生成物，即 `packages/ui-theme/src/generated/*.svg` 与 `apps/site/public/favicon.svg`，与源的一致性由 `motif.test.ts` 逐字节保证；③ 其余手工或一次性生成的文件，按路径和 SHA-256 逐个登记在下面的“素材白名单（第 3 类）”表里，现包含两组自有 MIT 原创素材（无 Grinding Gear Games、腾讯或 Craft of Exile 第三方版权内容）：一是扩展的 4 个图标（`1A · 悬星白金芯`：16×16 由 `apps/poe2-extension/scripts/generate-icons.mjs` 按 `packages/ui-theme/src/motif.ts` 像素矩阵直出无损 RGBA PNG，32/48/128 用本机无头 Chrome 渲染 `motif.ts` 对应自绘矢量生成，并与 `apps/poe2-extension/scripts/icon-sources.json` 绑定源哈希；只在扩展包内，扩展 zip 随网站 `/downloads/` 发布，图标不以单独文件进入网站产物）；二是网站《锻铁展台》专属的 8 张暗黑玄武岩／锻铁底纹与 240×240 锤纹金属 9-slice 边框素材（`apps/site/public/textures/` 下 3 张 JPG 背景纹理与 5 张 PNG 金属浮雕框，仅服务网站，严禁进入扩展包，由扩展打包白名单强制隔离）。woff、ttf、otf 不属于任何一类，出现即失败。

终审（M3，2026-10-01）：本节已按 spec §7.4 与 M1–M3 的最终实现逐项核对：字体源与 SHA-256、一级字表、开发期依赖许可、自有素材、白名单三类与明确不使用的素材。

## 字体源文件

固定提交：`23e54b51ddffbc7713c583748e3bd86f62b1fa4a`

| 上游路径 | SHA-256 |
|---|---|
| `ofl/notoserifsc/NotoSerifSC[wght].ttf` | `050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9` |
| `ofl/notoserifsc/OFL.txt` | `5e0da210fb04058a8c0087985d2d456b931c2579811a49655721d3cf0c36b6d6` |
| `ofl/notoseriftc/NotoSerifTC[wght].ttf` | `0077e18f57c6908f4a000969880940bdb0dad057c0e8d98b49dc364c3d1b09c6` |
| `ofl/notoseriftc/OFL.txt` | `5e0da210fb04058a8c0087985d2d456b931c2579811a49655721d3cf0c36b6d6` |
| `ofl/cinzel/Cinzel[wght].ttf` | `f4d83d34d1f6c741193e4acf4b3dff9531e5a67b6aa65228d00a7db72a4e0f34` |
| `ofl/cinzel/OFL.txt` | `f2b3029aba64c378bf0963b62945eee15e564fe4330b934c8f2eb058282b5e83` |

## 通用规范汉字表一级字表

| 路径 | SHA-256 |
|---|---|
| `packages/ui-theme/scripts/tongyong-level1.txt` | `79a6c710013cc86617d5db65871f59b2d67dee72415d380a2cc7145a51450fe4` |

## 素材白名单（第 3 类）

| 路径 | SHA-256 |
|---|---|
| `apps/poe2-extension/public/icons/icon-16.png` | `efbaa591d6b34928a1d8c50edf2be4a7260542ffba3d75ecd1e45245b0bfc9cc` |
| `apps/poe2-extension/public/icons/icon-32.png` | `c27961200ff388b68e721c57ef0800c792c3f4c64eb18c6b83df1aa505abd98c` |
| `apps/poe2-extension/public/icons/icon-48.png` | `238c782ccb239ee44beef772d7839cdacb678fd0061318c9aff1917ba040294b` |
| `apps/poe2-extension/public/icons/icon-128.png` | `e4ea8e559e61eb1da2b52826bd8c2612db74df5718f2b7ff87b580a971fe3d87` |
| `apps/site/public/textures/basalt-stone.jpg` | `cd39a1eb751ca70dbe9aaef8b614a912a7fca06499169c17c915cd4f4deab2d4` |
| `apps/site/public/textures/forged-iron.jpg` | `5736fee04b4dfb968dbc2ec96fd7dd0af983d6105f894e4eab0ed73ac323d3b9` |
| `apps/site/public/textures/paperdoll-altar.jpg` | `971f83708eaef1ce036bf219083691f41cfef7445078acef7d9d112bdbb48ff2` |
| `apps/site/public/textures/forged-iron-frame.png` | `784e37658682e1608c891d70d88c04b70af747d06665c45d966084920fc81d3c` |
| `apps/site/public/textures/rarity-magic-frame.png` | `509965e086dda95c3bed05133b43928a92dd24ca0be07c04be7f2327a029633d` |
| `apps/site/public/textures/rarity-rare-frame.png` | `98f2139290c8bebad12a75ddb526b52edd6e7dda5b3aef66918e927a8737420c` |
| `apps/site/public/textures/rarity-unique-frame.png` | `c211df53d81c559c6ee4ba51d3a396fb7c01c219c86a2695259300e5e0e24ec1` |
| `apps/site/public/textures/weathered-iron-frame.png` | `249c5dc78bdfbb5eb351c3ac1ae1108724379e6c5caad6454587fac662b2a159` |
