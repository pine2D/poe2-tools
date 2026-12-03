// 网站全路由共享样式底座（严禁被 Chrome 扩展引入）：
// 统一锁定 ui-theme 令牌与字体 → 站点基础骨架 → 共享壳体 → 黑曜锻铁材质层的层叠顺序，
// 防止任意入口页将基础材质层排到页面私有样式之后而意外覆写修饰类。
import '@poe2-tools/ui-theme/index.css'
import '@poe2-tools/ui-theme/fonts.css'
import './base.css'
import './site.css'
import './forge-surfaces.css'
import '../vfx/vfx.css'
