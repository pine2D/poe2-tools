/// <reference types="vitest/config" />

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { localPassiveFile } from '../../packages/dict-builder/src/local-passives.mjs'

// 静态站：Cloudflare Pages 根路径部署。词典 JSON 由 scripts/sync-dict.mjs 复制到 public/dict/，
// 作为静态文件随站发布，运行时按 locale 懒加载。
export default defineConfig({
  base: '/',
  plugins: [
    react(),
    {
      name: 'local-passives',
      apply: 'serve',
      // 本机词库只在开发站内存中提供，不写入 public，避免和发布构建互相覆盖。
      async configureServer(server) {
        if (server.config.mode !== 'development' || process.env.DICT_ENABLE_POE2DB === '0') return
        const root = fileURLToPath(new URL('../../', import.meta.url))
        for (const locale of ['zh-CN', 'zh-TW'] as const) {
          const file = await localPassiveFile(root, locale)
          if (!file) continue
          const data = await readFile(join(root, file))
          server.middlewares.use((req, res, next) => {
            if (req.url?.split('?')[0] !== `/dict/${locale}/passives.json`) return next()
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.setHeader('Cache-Control', 'no-store')
            res.end(data)
          })
        }
      },
    },
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // 字体分片一律按文件输出，不内联进 CSS（spec §7.2）：check-site 按 coverage.json 核对 dist 的 woff2 集合
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
    rollupOptions: {
      input: {
        home: fileURLToPath(new URL('./index.html', import.meta.url)),
        build: fileURLToPath(new URL('./build/index.html', import.meta.url)),
        extension: fileURLToPath(new URL('./extension/index.html', import.meta.url)),
        craft: fileURLToPath(new URL('./craft/index.html', import.meta.url)),
      },
    },
  },
  test: { environment: 'happy-dom' },
})
