import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { check } from '../scripts/check.mjs'
import { noticeText } from '../scripts/notice.mjs'
import { guideStatsFixture } from './fixtures/guide-stats.mjs'

const roots = []
afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})
const term = {
  id: 'res',
  en: '#% Resistance',
  zh: '抗性 #%',
  domain: 'stat',
  source: 'synthetic',
  version: 'test',
}
async function fixture(terms) {
  const root = await mkdtemp(path.join(tmpdir(), 'coe-package-test-'))
  roots.push(root)
  await mkdir(path.join(root, 'dist/assets'), { recursive: true })
  const manifest = JSON.parse(
    await readFile(path.resolve(import.meta.dirname, '../manifest.json'), 'utf8'),
  )
  for (const [file, value] of Object.entries({
    'package.json': JSON.stringify({ version: manifest.version }),
    'dist/manifest.json': JSON.stringify(manifest),
    'dist/content.js': 'void 0;',
    'dist/sites.html':
      '<link rel="stylesheet" href="./assets/sites-test.css"><script src="./assets/sites-test.js"></script>',
    'dist/assets/sites-test.css': '@font-face{src:url(./serif-sc-guide-test.woff2)}',
    'dist/assets/sites-test.js': '',
    'dist/Lucide-LICENSE.txt': 'ISC License Cole Bemis',
    'dist/selection.js': 'void 0;',
    'dist/background.js': 'void 0;',
    'dist/popup.html':
      '<script src="./assets/popup-test.js"></script><link href="./assets/popup-test.css">',
    'dist/assets/popup-test.js': 'void 0;',
    // 弹窗恰好引用一个字体：扩展弹窗独立子集（扩展 0.3.2 起由 check.mjs 强制）
    'dist/assets/popup-test.css': '@font-face{src:url(./serif-sc-popup-test.woff2)}',
    'dist/guide.html':
      '<!doctype html><html><head><link rel="stylesheet" href="./assets/guide-test.css"></head><body><script type="module" src="./assets/guide-test.js"></script></body></html>',
    'dist/assets/guide-test.js': 'console.log(1)',
    'dist/assets/guide-test.css': 'body{margin:0}@font-face{src:url(./serif-sc-guide-test.woff2)}',
    'dist/extract.js': '(function(){globalThis.__poe2GuideExtract=function(){return null}})();',
    'dist/assets/guide-stats.json': JSON.stringify(guideStatsFixture()),
    'dist/assets/guide-dictionary.json':
      '{"schemaVersion":1,"locale":"zh-CN","hash":"0123456789abcdef","entries":[{"id":"gem:a","en":"A","zh":"甲","kind":"gem","tier":"gray"}],"abbreviations":[],"sources":[],"allowGray":true}',
    'dist/LICENSE.txt': 'fixture license',
    'dist/NOTICE.txt': noticeText(manifest.version),
    'dist/assets/dictionary.json': JSON.stringify({ schemaVersion: 1, locale: 'zh-CN', terms }),
  }))
    await writeFile(path.join(root, file), value)
  await mkdir(path.join(root, 'dist/icons'))
  for (const file of Object.values(manifest.icons))
    await copyFile(
      path.resolve(import.meta.dirname, '../public', file),
      path.join(root, 'dist', file),
    )
  await copyFile(
    path.resolve(
      import.meta.dirname,
      '../../../packages/ui-theme/fonts/LICENSES/NotoSerifSC-OFL.txt',
    ),
    path.join(root, 'dist/NotoSerifSC-OFL.txt'),
  )
  await copyFile(
    path.resolve(import.meta.dirname, '../../../packages/ui-theme/fonts/serif-sc-popup.woff2'),
    path.join(root, 'dist/assets/serif-sc-popup-test.woff2'),
  )
  await copyFile(
    path.resolve(import.meta.dirname, '../../../packages/ui-theme/fonts/serif-sc-l1.woff2'),
    path.join(root, 'dist/assets/serif-sc-l1.woff2'),
  )
  await copyFile(
    path.resolve(import.meta.dirname, '../../../packages/ui-theme/fonts/serif-sc-guide.woff2'),
    path.join(root, 'dist/assets/serif-sc-guide-test.woff2'),
  )
  vi.spyOn(console, 'log').mockImplementation(() => {})
  return root
}
it('包检查拒绝浏览器无法加载的数字模板，不能只检查身份', async () => {
  const root = await fixture([{ ...term, zh: '没有数值' }])
  await expect(check(root)).rejects.toThrow('数字模板不一致')
})
it('包检查拒绝无效的数值重排与缺失来源', async () => {
  for (const change of [{ order: [1] }, { source: '' }]) {
    const root = await fixture([{ ...term, ...change }])
    await expect(check(root)).rejects.toThrow()
  }
})
it('包检查允许实际可加载的词缀及带字面井号的界面文案', async () => {
  const root = await fixture([
    term,
    { ...term, id: 'stored', en: '# Stored', zh: '保存数量', domain: 'ui' },
  ])
  await expect(check(root)).resolves.toMatchObject({ root })
})

it('包检查拒绝弹窗样式文件里的外部引用', async () => {
  const root = await fixture([term])
  await writeFile(
    path.join(root, 'dist/assets/popup-test.css'),
    "@import 'https://x.example/a.css';",
  )
  await expect(check(root)).rejects.toThrow('popup 样式含外部引用')
})

it('包检查拒绝缺失、截断或尺寸不符的图标', async () => {
  const root = await fixture([term])
  const file = path.join(root, 'dist/icons/icon-16.png')
  await rm(file)
  await expect(check(root)).rejects.toThrow('ENOENT')
  await writeFile(file, Buffer.from('invalid'))
  await expect(check(root)).rejects.toThrow('图标 PNG 头或尺寸错误')
  await copyFile(path.join(root, 'dist/icons/icon-32.png'), file)
  await expect(check(root)).rejects.toThrow('图标 PNG 头或尺寸错误')
})

it('包检查拒绝扩展页面样式与脚本内联位图纹理，同时放行自绘 SVG 与本地字体', async () => {
  for (const rel of [
    'dist/assets/popup-test.css',
    'dist/assets/guide-test.css',
    'dist/assets/sites-test.css',
  ]) {
    const root = await fixture([term])
    const prev = await readFile(path.join(root, rel), 'utf8')
    await writeFile(
      path.join(root, rel),
      `${prev}\n.titlebar{background-image:url("data:image/jpeg;base64,/9j/4AAQSkZJRg==")}`,
    )
    await expect(check(root), rel).rejects.toThrow(/禁止内联位图/)
  }
  const jsRoot = await fixture([term])
  await writeFile(
    path.join(jsRoot, 'dist/content.js'),
    'const img = "data:image/png;base64,iVBORw0KGgo=";',
  )
  await expect(check(jsRoot)).rejects.toThrow(/禁止内联位图/)

  // 真实网站玄武岩 JPEG 经 SVG <image> 嵌入（UTF-8 百分号、UTF-8 base64 与 UTF-16 BOM base64）均须被拦下
  const basaltB64 = (
    await readFile(path.resolve(import.meta.dirname, '../../site/public/textures/basalt-stone.jpg'))
  ).toString('base64')
  const embeddedSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><image width="64" height="64" href="data:image/jpeg;base64,${basaltB64}"/></svg>`
  const utf16BomSvg = Buffer.concat([
    Buffer.from([0xff, 0xfe]),
    Buffer.from(embeddedSvg, 'utf16le'),
  ])
  for (const svgUri of [
    `data:image/svg+xml,${encodeURIComponent(embeddedSvg)}`,
    `data:image/svg+xml;base64,${Buffer.from(embeddedSvg).toString('base64')}`,
    `data:image/svg+xml;base64,${utf16BomSvg.toString('base64')}`,
  ]) {
    const svgJpegRoot = await fixture([term])
    const prev = await readFile(path.join(svgJpegRoot, 'dist/assets/popup-test.css'), 'utf8')
    await writeFile(
      path.join(svgJpegRoot, 'dist/assets/popup-test.css'),
      `${prev}\n.titlebar{background-image:url("${svgUri}")}`,
    )
    await expect(check(svgJpegRoot)).rejects.toThrow(/禁止嵌入位图|禁止内联位图|禁止 UTF-16/)
  }

  // 纯矢量自绘 SVG（含同图片段 <use href="#gem"/> 与 xlink:href="#gem"）必须放行
  const svgRoot = await fixture([term])
  const popupCss = await readFile(path.join(svgRoot, 'dist/assets/popup-test.css'), 'utf8')
  const localUseSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 16 16"><defs><path id="gem" d="M8 1l6 7-6 7-6-7z"/></defs><use href="#gem"/><use xlink:href="#gem"/></svg>'
  await writeFile(
    path.join(svgRoot, 'dist/assets/popup-test.css'),
    `${popupCss}\n.gem{background-image:url("data:image/svg+xml,${encodeURIComponent(localUseSvg)}")}`,
  )
  await expect(check(svgRoot)).resolves.toMatchObject({ root: svgRoot })
})
