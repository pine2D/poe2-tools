// 扩展图标生成（锻铁展台 1A · 悬星白金芯）：
// - 16×16：按 packages/ui-theme/src/motif.ts 的手工 16×16 像素矩阵直出无损 RGBA PNG（零抗锯齿发糊）；
// - 32×32：本机无头 Chrome 渲染 motif.ts 的 32px 高分屏矢量版（透明底，全幅满框）；
// - 48×48、128×128：本机无头 Chrome 渲染 motif.ts 的 128px 浮雕矢量版（透明底，全幅满框）。
// 四张图全部在内存渲染并通过 PNG 头/尺寸校验后再统一落盘，同步写出 scripts/icon-sources.json 绑定矢量源与成品哈希；
// 若中途失败（例如 CHROME_PATH 无效），绝不改写目标目录，避免留下新旧混合图标。
// 只手动运行，不进 verify；生成的 PNG 入库，SHA-256 登记在 docs/data-sources.md“素材白名单（第 3 类）”。
// 用法：CHROME_PATH=<本机 Chrome> node apps/poe2-extension/scripts/generate-icons.mjs
// 不需要 Python，也不新增依赖：经 Chrome DevTools 协议（Node 内置 WebSocket）截图。
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'
import { ORB_1A_PIXEL_16, ORB_1A_PIXEL_PALETTE } from '../../../packages/ui-theme/src/motif.ts'
import { renderBrandOrbSvg } from '../../../packages/ui-theme/src/motif-css.ts'

export const ICON_SIZES = [16, 32, 48, 128]
export const ICON_SOURCES_PATH = path.resolve(import.meta.dirname, './icon-sources.json')

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crc])
}

function hashOf(data) {
  return createHash('sha256').update(data).digest('hex')
}

/** 计算三档权威源（16px 像素矩阵、32px 矢量、128px 矢量）的确定性 SHA-256 指纹 */
export function iconSourceHashes() {
  return {
    16: hashOf(JSON.stringify({ grid: ORB_1A_PIXEL_16, palette: ORB_1A_PIXEL_PALETTE })),
    32: hashOf(renderBrandOrbSvg(32)),
    128: hashOf(renderBrandOrbSvg(128)),
  }
}

/** 校验生成的 PNG 缓冲区是否为精确尺寸的 8 位 RGBA PNG */
export function validatePngBuffer(png, size) {
  if (
    !Buffer.isBuffer(png) ||
    png.length < 33 ||
    !png.subarray(0, 8).equals(PNG_SIG) ||
    png.readUInt32BE(8) !== 13 ||
    png.toString('ascii', 12, 16) !== 'IHDR' ||
    png.readUInt32BE(16) !== size ||
    png.readUInt32BE(20) !== size ||
    png[24] !== 8 ||
    png[25] !== 6
  )
    throw new Error(`图标 PNG 校验失败（期望 ${size}×${size} 8-bit RGBA）`)
}

/** 根据四张已校验 PNG 缓冲区构造 icon-sources.json 清单 */
export function buildIconManifest(buffers) {
  const outputs = {}
  for (const size of ICON_SIZES) {
    const buf = buffers.get(size)
    if (!buf) throw new Error(`缺少 ${size}×${size} 图标缓冲区`)
    validatePngBuffer(buf, size)
    outputs[`icons/icon-${size}.png`] = hashOf(buf)
  }
  return {
    sources: iconSourceHashes(),
    outputs,
  }
}

/** 纯 Node 逐像素编码无损 RGBA PNG（16×16 工具栏图标专用，零外部依赖） */
export function encodePixelGridToPng(
  grid = ORB_1A_PIXEL_16,
  palette = ORB_1A_PIXEL_PALETTE,
  scale = 1,
) {
  const height = grid.length * scale
  const width = grid[0].length * scale
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1)
    raw[rowStart] = 0
    const srcRow = grid[Math.floor(y / scale)]
    for (let x = 0; x < width; x += 1) {
      const ch = srcRow[Math.floor(x / scale)]
      const rgba = palette[ch]
      if (!rgba) throw new Error(`未知像素符号：${ch}`)
      const off = rowStart + 1 + x * 4
      raw[off] = rgba[0]
      raw[off + 1] = rgba[1]
      raw[off + 2] = rgba[2]
      raw[off + 3] = rgba[3]
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    PNG_SIG,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

/** 单个矢量尺寸的渲染页：SVG 自身已预留外缘安全距，全幅居中渲染于透明画布 */
export function iconPage(svg, size) {
  const sized = svg.replace('<svg ', `<svg width="${size}" height="${size}" `)
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:${size}px;height:${size}px;overflow:hidden;background:transparent;display:grid;place-items:center}</style></head><body>${sized}</body></html>`
}

/** 结束 Chrome 并等它退出后再删临时配置目录，否则 Chrome 退出时仍在写盘，rm 会报 ENOTEMPTY */
async function shutdown(child, profile) {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit')
    child.kill()
    await exited
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}

async function launch(chrome) {
  const profile = await mkdtemp(path.join(tmpdir(), 'poe2-icons-'))
  let child
  try {
    child = spawn(
      chrome,
      [
        '--headless',
        '--disable-gpu',
        '--no-sandbox',
        '--no-first-run',
        '--no-default-browser-check',
        '--hide-scrollbars',
        `--user-data-dir=${profile}`,
        '--remote-debugging-port=0',
        'about:blank',
      ],
      { stdio: 'ignore' },
    )
  } catch (error) {
    await rm(profile, { recursive: true, force: true })
    throw error
  }
  let spawnError = null
  child.once('error', (error) => {
    spawnError = error
  })
  for (let i = 0; i < 100; i += 1) {
    if (spawnError) break
    if (child.exitCode !== null) break
    try {
      const [port, wsPath] = (
        await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')
      ).split('\n')
      if (port && wsPath) return { child, profile, endpoint: `ws://127.0.0.1:${port}${wsPath}` }
    } catch {
      // 端口文件还没写出，稍后再读
    }
    await delay(100)
  }
  await shutdown(child, profile)
  throw new Error(
    spawnError
      ? `无头 Chrome 启动失败（${spawnError.message}）：检查 CHROME_PATH`
      : '无头 Chrome 未启动：检查 CHROME_PATH',
  )
}

function connect(endpoint) {
  const socket = new WebSocket(endpoint)
  const pending = new Map()
  let id = 0
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    const waiter = pending.get(message.id)
    if (!waiter) return
    pending.delete(message.id)
    if (message.error) waiter.reject(new Error(message.error.message))
    else waiter.resolve(message.result)
  })
  const ready = new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      id += 1
      pending.set(id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
    })
  return { ready, send, close: () => socket.close() }
}

async function render(cdp, html, size) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true })
  const page = (method, params) => cdp.send(method, params, sessionId)
  await page('Emulation.setDeviceMetricsOverride', {
    width: size,
    height: size,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await page('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
  await page('Page.navigate', {
    url: `data:text/html;base64,${Buffer.from(html).toString('base64')}`,
  })
  for (let i = 0; i < 50; i += 1) {
    const { result } = await page('Runtime.evaluate', { expression: 'document.readyState' })
    if (result.value === 'complete') break
    await delay(50)
  }
  const { data } = await page('Page.captureScreenshot', {
    format: 'png',
    clip: { x: 0, y: 0, width: size, height: size, scale: 1 },
  })
  await cdp.send('Target.closeTarget', { targetId })
  return Buffer.from(data, 'base64')
}

/** 先全部渲染并校验四张 PNG，确认全部成功后再原子替换目标图标与源指纹清单 */
/** 将四张已校验 PNG 与清单批量落盘；任一步骤失败时回退已替换文件，避免留下混合产物 */
export async function commitIconFiles({
  buffers,
  manifest,
  outDir,
  manifestPath,
  renameFn = rename,
}) {
  await mkdir(outDir, { recursive: true })
  const stageDir = await mkdtemp(path.join(outDir, '.stage-'))
  const backups = new Map()
  const replaced = []
  try {
    for (const size of ICON_SIZES) {
      const target = path.join(outDir, `icon-${size}.png`)
      try {
        backups.set(target, await readFile(target))
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error
        backups.set(target, null)
      }
      await writeFile(path.join(stageDir, `icon-${size}.png`), buffers.get(size))
    }
    const manifestTmp = `${manifestPath}.tmp-${process.pid}`
    await writeFile(manifestTmp, `${JSON.stringify(manifest, null, 2)}\n`)
    try {
      for (const size of ICON_SIZES) {
        const target = path.join(outDir, `icon-${size}.png`)
        await renameFn(path.join(stageDir, `icon-${size}.png`), target)
        replaced.push(target)
      }
      await renameFn(manifestTmp, manifestPath)
    } catch (error) {
      await rm(manifestTmp, { force: true })
      for (const target of replaced.reverse()) {
        const prev = backups.get(target)
        try {
          if (prev === null) await rm(target, { force: true })
          else await writeFile(target, prev)
        } catch {
          // 最佳努力回退，保留原始错误
        }
      }
      throw error
    }
  } finally {
    await rm(stageDir, { recursive: true, force: true })
  }
}

export async function generateAllIcons({
  chrome = process.env.CHROME_PATH,
  outDir = fileURLToPath(new URL('../public/icons/', import.meta.url)),
  manifestPath = ICON_SOURCES_PATH,
} = {}) {
  if (!chrome) throw new Error('请用环境变量 CHROME_PATH 指定本机 Chrome')

  const buffers = new Map()
  const png16 = encodePixelGridToPng()
  validatePngBuffer(png16, 16)
  buffers.set(16, png16)

  const { child, profile, endpoint } = await launch(chrome)
  const cdp = connect(endpoint)
  try {
    await cdp.ready
    for (const size of ICON_SIZES.filter((s) => s !== 16)) {
      const svg = renderBrandOrbSvg(size <= 32 ? 32 : 128)
      const png = await render(cdp, iconPage(svg, size), size)
      validatePngBuffer(png, size)
      buffers.set(size, png)
    }
  } finally {
    cdp.close()
    await shutdown(child, profile)
  }

  const manifest = buildIconManifest(buffers)
  await commitIconFiles({ buffers, manifest, outDir, manifestPath })
  return { buffers, manifest }
}

async function main() {
  const { buffers } = await generateAllIcons()
  for (const size of ICON_SIZES) {
    console.log(`icon-${size}.png\t${buffers.get(size).length}`)
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await main()
