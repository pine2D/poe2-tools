import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { L1_FONT_FILE } from '@poe2-tools/ui-theme/compliance'
import { build } from 'vite'
import { buildDictionary } from './build-dictionary.mjs'
import { buildGuideDictionary } from './build-guide-dictionary.mjs'
import { buildGuideStats } from './build-guide-stats.mjs'
import { noticeText } from './notice.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
// 本地词库只能进入独立的解压目录，打包器始终从 dist 读取。
const local = process.argv.includes('--local')
const outDir = path.join(root, local ? 'artifacts/local' : 'dist')
await rm(outDir, { recursive: true, force: true })
await build({
  configFile: false,
  root,
  publicDir: false,
  build: {
    outDir,
    emptyOutDir: false,
    lib: {
      entry: path.join(root, 'src/content/index.ts'),
      name: 'Poe2Chinese',
      formats: ['iife'],
      fileName: () => 'content.js',
    },
  },
})
await build({
  configFile: false,
  root,
  base: './',
  publicDir: false,
  build: {
    outDir,
    emptyOutDir: false,
    assetsInlineLimit: 0,
    rollupOptions: { input: path.join(root, 'popup.html') },
  },
})
// 取文脚本：按需注入的独立 IIFE，不与 content.js 共享任何 chunk
await build({
  configFile: false,
  root,
  publicDir: false,
  build: {
    outDir,
    emptyOutDir: false,
    lib: {
      entry: path.join(root, 'src/extract/index.ts'),
      name: 'Poe2GuideExtract',
      formats: ['iife'],
      fileName: () => 'extract.js',
    },
  },
})
// 划词内容脚本和有界请求后台各自为独立入口，互不共享浏览器 chunk。
for (const entry of ['selection', 'background']) {
  await build({
    configFile: false,
    root,
    publicDir: false,
    build: {
      outDir,
      emptyOutDir: false,
      lib: {
        entry: path.join(root, `src/${entry}/index.ts`),
        name: `Poe2${entry}`,
        formats: ['iife'],
        fileName: () => `${entry}.js`,
      },
    },
  })
}
await build({
  configFile: false,
  root,
  base: './',
  publicDir: false,
  build: {
    outDir,
    emptyOutDir: false,
    rollupOptions: { input: path.join(root, 'sites.html') },
  },
})
await copyFile(
  path.join(root, 'node_modules/lucide/LICENSE'),
  path.join(outDir, 'Lucide-LICENSE.txt'),
)
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'))
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
if (manifest.version !== pkg.version) throw new Error('扩展版本不一致')
await writeFile(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
const repoRoot = path.resolve(root, '../..')
await buildDictionary(repoRoot, path.join(outDir, 'assets/dictionary.json'), {
  includeTaiwan: true,
  allowGray: !process.argv.includes('--no-gray'),
})
await buildGuideDictionary(repoRoot, path.join(outDir, 'assets/guide-dictionary.json'), {
  local,
  allowGray: !process.argv.includes('--no-gray'),
})

await buildGuideStats(repoRoot, path.join(outDir, 'assets/guide-stats.json'))
await buildGuideDictionary(repoRoot, path.join(outDir, 'assets/guide-dictionary-tw.json'), {
  local,
  locale: 'zh-TW',
  allowGray: !process.argv.includes('--no-gray'),
})
await buildGuideStats(repoRoot, path.join(outDir, 'assets/guide-stats-tw.json'), 'zh-TW')

await copyFile(path.resolve(root, '../../LICENSE'), path.join(outDir, 'LICENSE.txt'))
// 弹窗字体的许可文件随包发布（spec §7.6）
await copyFile(
  path.resolve(root, '../../packages/ui-theme/fonts/LICENSES/NotoSerifSC-OFL.txt'),
  path.join(outDir, 'NotoSerifSC-OFL.txt'),
)
// CoE 注入界面的中文衬线子集（扩展 0.4.0）：固定路径、不带哈希，由 manifest 的 web_accessible_resources 开放给内容脚本 fetch；
// 不经 Vite（lib 模式会把导入的字体内联成 base64 打进 content.js）。与弹窗子集同属 Noto Serif SC，许可文件共用上面这一份
await copyFile(
  path.resolve(root, '../../packages/ui-theme/fonts', L1_FONT_FILE),
  path.join(outDir, 'assets', L1_FONT_FILE),
)
await writeFile(path.join(outDir, 'NOTICE.txt'), noticeText(manifest.version))

await mkdir(path.join(outDir, 'icons'), { recursive: true })
for (const file of Object.values(manifest.icons))
  await copyFile(path.join(root, 'public', file), path.join(outDir, file))
