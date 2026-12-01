// @vitest-environment node
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { renderBrandOrbSvg } from '../../../packages/ui-theme/src/motif-css.ts'
import {
  commitIconFiles,
  encodePixelGridToPng,
  generateAllIcons,
  ICON_SIZES,
  ICON_SOURCES_PATH,
  iconPage,
  iconSourceHashes,
} from '../scripts/generate-icons.mjs'

const sha256 = (data) => createHash('sha256').update(data).digest('hex')

it('四个尺寸各自独立生成', () => {
  expect(ICON_SIZES).toEqual([16, 32, 48, 128])
})

it('16×16 由像素矩阵直出无损 RGBA PNG，并与入库 icon-16.png 逐字节一致', () => {
  const png = encodePixelGridToPng()
  expect(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true)
  expect(png.toString('ascii', 12, 16)).toBe('IHDR')
  expect(png.readUInt32BE(16)).toBe(16)
  expect(png.readUInt32BE(20)).toBe(16)
  expect(png[24]).toBe(8)
  expect(png[25]).toBe(6)
  const committed = readFileSync(
    fileURLToPath(new URL('../public/icons/icon-16.png', import.meta.url)),
  )
  expect(png.equals(committed)).toBe(true)
})

it('icon-sources.json 绑定 motif.ts 全部三档源与四张入库 PNG（任一源改动必须重生成）', () => {
  const manifest = JSON.parse(readFileSync(ICON_SOURCES_PATH, 'utf8'))
  expect(manifest.sources).toEqual(iconSourceHashes())
  for (const size of ICON_SIZES) {
    const file = `icons/icon-${size}.png`
    const committed = readFileSync(fileURLToPath(new URL(`../public/${file}`, import.meta.url)))
    expect(manifest.outputs[file], file).toBe(sha256(committed))
  }
})

it('32/48/128 矢量渲染页使用透明底与对应 1A 白金芯视框', () => {
  const page32 = iconPage(renderBrandOrbSvg(32), 32)
  expect(page32).toContain('width="32" height="32"')
  expect(page32).toContain('background:transparent')
  expect(page32).toContain('viewBox="0 0 32 32"')
  expect(page32).toContain('#fff8de')

  const page128 = iconPage(renderBrandOrbSvg(128), 128)
  expect(page128).toContain('width="128" height="128"')
  expect(page128).toContain('background:transparent')
  expect(page128).toContain('viewBox="0 0 128 128"')
  expect(page128).toContain('#fff3c8')
})

it('无头 Chrome 启动失败时不会改写已有图标或源清单（避免新旧混合）', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'poe2-icons-atomic-'))
  try {
    const manifestPath = path.join(dir, 'icon-sources.json')
    for (const size of ICON_SIZES) {
      await writeFile(path.join(dir, `icon-${size}.png`), `old-${size}`)
    }
    await writeFile(manifestPath, '{"old":true}\n')
    await expect(
      generateAllIcons({
        chrome: path.join(dir, 'missing-chrome'),
        outDir: dir,
        manifestPath,
      }),
    ).rejects.toThrow('无头 Chrome')
    for (const size of ICON_SIZES) {
      expect(await readFile(path.join(dir, `icon-${size}.png`), 'utf8')).toBe(`old-${size}`)
    }
    expect(await readFile(manifestPath, 'utf8')).toBe('{"old":true}\n')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('批量替换中途失败时自动回退前序已替换图标与清单（不留新旧混合）', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'poe2-icons-rollback-'))
  try {
    const manifestPath = path.join(dir, 'icon-sources.json')
    const buffers = new Map()
    for (const size of ICON_SIZES) {
      await writeFile(path.join(dir, `icon-${size}.png`), `old-${size}`)
      buffers.set(size, Buffer.from(`new-${size}`))
    }
    await writeFile(manifestPath, '{"old":true}\n')
    let calls = 0
    await expect(
      commitIconFiles({
        buffers,
        manifest: { old: false },
        outDir: dir,
        manifestPath,
        renameFn: async (from, to) => {
          calls += 1
          if (calls === 3) throw new Error('EACCES simulated on 3rd icon')
          await writeFile(to, await readFile(from))
        },
      }),
    ).rejects.toThrow('EACCES simulated')
    for (const size of ICON_SIZES) {
      expect(await readFile(path.join(dir, `icon-${size}.png`), 'utf8')).toBe(`old-${size}`)
    }
    expect(await readFile(manifestPath, 'utf8')).toBe('{"old":true}\n')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
