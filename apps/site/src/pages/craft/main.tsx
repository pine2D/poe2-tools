import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArchiveCraftPage } from './ArchiveCraftPage'
import '../../shared/styles/site-foundation'
import '../../shared/styles/craft-archive.css'

const root = document.getElementById('root')
if (root === null) throw new Error('缺少页面容器')
createRoot(root).render(
  <StrictMode>
    <ArchiveCraftPage />
  </StrictMode>,
)
