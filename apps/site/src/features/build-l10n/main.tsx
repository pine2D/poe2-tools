import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
// 样式顺序：共享网站底座（ui-theme/字体/base/site/forge-surfaces）→ 阶段名衬线 → 构筑页组件 → 响应式与无障碍尾段。
import '../../shared/styles/site-foundation'
import '@poe2-tools/ui-theme/components/stagehead.css'
import '../../shared/styles/controls.css'
import '../../shared/styles/layout.css'
import '../../shared/styles/sidebar.css'
import '../../shared/styles/empty.css'
import '../../shared/styles/overview.css'
import '../../shared/styles/stageboard.css'
import '../../shared/styles/paperdoll.css'
import '../../shared/styles/cards.css'
import '../../shared/styles/table.css'
import '../../shared/styles/responsive.css'
import '../../shared/styles/a11y.css'

const root = document.getElementById('root')
if (root === null) throw new Error('缺少 #root 容器')
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
