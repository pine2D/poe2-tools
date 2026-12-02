import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HomePage } from './HomePage'
// 样式顺序：共享网站底座（ui-theme/字体/base/site/forge-surfaces）→ 阶段名衬线 → 共用示意 → 首页
import '../../shared/styles/site-foundation'
import '@poe2-tools/ui-theme/components/stagehead.css'
import '../../shared/styles/l1-demo.css'
import '../../shared/styles/home.css'

const root = document.getElementById('root')
if (root === null) throw new Error('缺少页面容器')
createRoot(root).render(
  <StrictMode>
    <HomePage />
  </StrictMode>,
)
