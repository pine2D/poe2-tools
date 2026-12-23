# PoE2 Tools

面向《流放之路 2》玩家的中文辅助工具：在首页快速检视装备词缀与通货／预兆规则、用国服或台服术语浏览 Craft of Exile、在英文攻略原页阅读中文译文，或将官方 Build Planner 的 `.build` 构筑文件汉化并按阶段对比配装。

[打开工具网站](https://poe2-tools.pine2d.com/) · [下载 Chrome 中文助手](https://poe2-tools.pine2d.com/extension/) · [反馈问题](https://github.com/pine2D/poe2-tools/issues)

## 你想做什么？

| 需求 | 使用哪个工具 |
| --- | --- |
| 粘贴游戏内装备文本核对词缀区间、通货／预兆规则或一键带进 CoE | [网站首页黑曜检视台](https://poe2-tools.pine2d.com/)，全页任意处直接 `Ctrl+V` |
| 在 Craft of Exile 用中文查看、搜索和转换词缀 | [Chrome 中文助手](docs/chrome-extension/README.md) |
| 阅读英文 PoE2 攻略，查看离线术语对照、整段译文或划词翻译 | [Chrome 中文助手](docs/chrome-extension/README.md)（整段翻译需自备 API Key） |
| 汉化攻略作者提供的 `.build` 构筑文件并按角色配装盘对比各阶段 | [构筑汉化网页](https://poe2-tools.pine2d.com/build/)，直接在浏览器使用 |

## 开始使用

### Chrome 中文助手

1. 在[下载页](https://poe2-tools.pine2d.com/extension/)取得 ZIP，解压到一个固定文件夹。
2. 打开 Chrome 的 `chrome://extensions/`，开启“开发者模式”。
3. 点击“加载已解压的扩展程序”，选择解压后包含 `manifest.json` 的文件夹。

安装后，打开 [CoE Beta](https://beta.craftofexile.com/?game=poe2&language=us)，选择 **PoE2、English**，即可使用已支持的中文显示、搜索和装备文本转换。搜索基底或导入装备时，请使用英文基底名。这些功能不需要翻译服务 Key。

在扩展设置的“翻译服务”中配置自己的 API Key。打开支持的攻略，点扩展图标，再点“翻译当前攻略”。原页星标可查看进度、停止翻译或切回英文。只想查词时，可在当前页临时启用划词。

扩展尚未上架 Chrome 应用商店，当前版本与更新日期以[网站下载页](https://poe2-tools.pine2d.com/extension/)为准，详细说明见[安装与使用](docs/chrome-extension/install.md)。

### 构筑文件汉化

打开[构筑汉化](https://poe2-tools.pine2d.com/build/)，拖入或粘贴 `.build` 文件 → 选择简体或繁体中文 → 查看处理结果并下载中文文件。需要时展开待核对内容，或进入「阶段比较」在角色配装盘（支持切换全阶段总览表）中对照各阶段换装；多个阶段可以一起导入，下载范围可选择当前文件、当前构筑或全部构筑。

文件在浏览器本地处理，不上传，也不需要 Key。具体操作见[构筑汉化使用说明](docs/build-l10n.md)。

### 首页黑曜装备检视台

在[网站首页](https://poe2-tools.pine2d.com/)任意处按 `Ctrl+V` 粘贴游戏内 `Ctrl+Alt+C` 复制的装备文本，即可对照中英词缀、面板数值与双值区间，切换五类通货与前后缀预兆查看确定性操作前置与风险提示（不伪造权重），并可一键带进 Craft of Exile 或复制英文文本。原 `/craft/` 装备工坊已归档为轻量引导页，历史说明保留在[工坊归档说明](docs/crafting-workbench-legacy.md)。

## 使用前需要知道

- **部分游戏名称会保留英文。** 台服构筑预览可按完整物品 ID 显示部分天赋授予宝石的中文名。其余已切割宝石、装备基底和传奇物品保留英文。天赋和词缀按当前服词典显示，缺译时保留原文。
- **攻略长句译文仍可能出错。** 动作、条件和数值关系请结合原文核对；术语命中不代表整句准确。
- **CoE 适配限新版 Beta 的 PoE2 英文界面。** 不覆盖旧版 CoE、PoE1 或全部装备格式；转换后的装备能否导入由原站判断，导入后请核对数值。详见[兼容性记录](docs/chrome-extension/compatibility.md)。
- **整段翻译使用你自己的服务。** 可以选择 DeepSeek、Google Gemini 或自定义兼容接口。手动开始或启用本站自动翻译后，正文与必要语境会发送到所选服务商，可能产生费用。Key 保存在本机，未加密。详见[隐私与权限](docs/chrome-extension/privacy.md)。
- **构筑汉化支持官方 `.build` 格式。** 暂不支持 PoB 的 XML 或分享码。中文文件尚未在游戏里实测加载，放入前请备份原文件。

## 更多帮助

- [Chrome 中文助手：安装、更新和使用](docs/chrome-extension/install.md)
- [构筑汉化：阶段对照、下载和待核对内容](docs/build-l10n.md)
- [扩展更新日志](apps/poe2-extension/CHANGELOG.md)
- [问题反馈](https://github.com/pine2D/poe2-tools/issues)：请附页面地址、版本、复现步骤和必要截图，隐去 Key 与私人信息。
- [开发与维护](docs/development.md)：源码构建、验证、目录和发布说明。

## 许可与声明

这是非官方项目，与 Grinding Gear Games、腾讯及 Craft of Exile 无关联，也未获其认可。自有代码采用 [MIT 许可](LICENSE)；游戏文本及第三方素材的权利归各自权利人，见[数据来源](docs/data-sources.md)与[NOTICE](NOTICE)。
