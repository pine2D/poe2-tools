# PoE2 中文助手

在桌面 Chrome 中选择国服简体或台服繁体术语，浏览 Craft of Exile 和英文 PoE2 攻略。

[下载扩展](https://poe2-tools.pine2d.com/extension/) · [安装与使用](install.md) · [更新日志](../../apps/poe2-extension/CHANGELOG.md) · [返回项目首页](../../README.md)

## 能做什么？

| 功能 | 用法 | 是否需要翻译服务 Key |
| --- | --- | --- |
| CoE 中文显示 | 按页面切换中文、中英对照和英文。三种显示都可使用中文工具 | 不需要 |
| CoE 中文搜索 | 用中文搜索词缀和材料，基底请用英文名 | 不需要 |
| 中文装备文本转换 | 粘贴游戏内 Ctrl+Alt+C 高级文本，填入英文基底名，核对预览后再交给原站导入 | 不需要 |
| 攻略原页阅读 | 优先翻译当前屏幕，切换构筑阶段时补译，可随时切回英文 | 整段翻译需要 |
| 划词翻译 | 临时启用当前页，或授权常用网站；选择文字后点击翻译 | 普通句子翻译需要 |

Key 指翻译服务的 API 密钥，由你在对应服务商的控制台创建。已收录的术语和能准确匹配的词缀可在本机翻译。未收录的游戏专名保留英文，可按需请求 AI 解释。

## 第一次使用

从[下载页](https://poe2-tools.pine2d.com/extension/)下载 ZIP 并解压，打开 Chrome 的 `chrome://extensions/` 开启“开发者模式”，点“加载已解压的扩展程序”选择该文件夹。

- 使用 CoE：打开 [Beta 的 PoE2 英文界面](https://beta.craftofexile.com/?game=poe2&language=us)，点扩展图标选择“中文”或“中英对照”。
- 阅读攻略：在设置的“翻译服务”中启用服务，回到攻略页点扩展图标，选择“翻译当前攻略”。
- 只翻译一小段时，在普通网页先点扩展图标，选择“启用本页划词”，再选中文字并点旁边的浮标。常用网页可在弹窗中点“始终启用…”，选择目录或整站并授权。

详细步骤、关闭方法和更新方法见[安装与使用](install.md)。

## 当前版本与使用边界

扩展通过网站与 [GitHub Releases](https://github.com/pine2D/poe2-tools/releases) 分发，尚未上架 Chrome 应用商店；当前版本和更新日期见[下载页](https://poe2-tools.pine2d.com/extension/)。

- CoE 适配限新版 Beta 的 PoE2、English 模式。未收录或有歧义的内容保留原文；装备能否导入由 CoE 判断。
- 攻略阅读支持 Mobalytics、Maxroll、poe2.com、PoE Vault 和 Domistae 的指定 PoE2 攻略页面。其他网站按需使用划词。
- 长句译文仍可能出错，动作、对象、条件和数值关系请对照原文核对。
- 仅支持桌面 Chrome，不支持手机或 PoE1；Windows 自带中文输入法尚未完成验证。

已测与未测范围见[兼容性记录](compatibility.md)。遇到 CoE 中英混排，可查看[与其他翻译扩展同时使用](install.md#与其他翻译扩展同时使用)。

## 文字会发送到哪里？

CoE 显示、搜索与装备文本转换只在本地完成，不联网。手动开始或开启本站自动翻译后，已展开的攻略正文、必要语境和术语会发给所选服务商，跟随阅读时会补译新内容。划词翻译和 AI 解释发送选文与相关术语。“测试连接”只发送一句测试消息。

Key 与译文缓存保存在本机扩展存储，Key 未加密，网页脚本读不到。你可以在设置中清除；自动划词的网站授权需在站点管理中单独移除。完整说明见[隐私与权限](privacy.md)。

## 帮助与维护资料

- [安装与使用](install.md)：下载、CoE 操作、攻略阅读、划词与更新。
- [隐私与权限](privacy.md)：发送范围、Key、缓存和站点授权。
- [问题反馈](https://github.com/pine2D/poe2-tools/issues)：提供版本、页面地址与复现步骤，隐去私人信息。
- [开发与维护](development.md)：源码构建、发版步骤、数据开关和历史验收索引。

本扩展与 Grinding Gear Games、腾讯及 Craft of Exile 无关联，也未获其认可。
