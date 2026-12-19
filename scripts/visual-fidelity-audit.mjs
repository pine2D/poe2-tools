// 全端真实 Chromium 视觉保真防穿帮自检 + 原型并排对比拼图生成器（零新增 npm 依赖）
// 用法：node scripts/visual-fidelity-audit.mjs [--out <输出目录>] [--strict]
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createReadStream, existsSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import http from 'node:http'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { build as viteBuild } from '../apps/poe2-extension/node_modules/vite/dist/node/index.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SITE_DIST = path.join(ROOT, 'apps/site/dist')
const EXT_DIST = path.join(ROOT, 'apps/poe2-extension/dist')
const DEMO_SHOTS = path.join(
  ROOT,
  'docs/superpowers/design/poe2-tools-v4/explorations/2026-11-30-obsidian-forge/shots',
)

const args = process.argv.slice(2)
const outFlag = args.indexOf('--out')
const OUT_DIR =
  outFlag >= 0 && args[outFlag + 1]
    ? path.resolve(ROOT, args[outFlag + 1])
    : path.join(ROOT, 'docs/superpowers/validation/visual-fidelity-latest')
const STRICT = args.includes('--strict')

function resolveChromium() {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN
  const pwDir = path.join(homedir(), '.cache', 'ms-playwright')
  if (existsSync(pwDir)) {
    const revDirs = readdirSync(pwDir)
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
    for (const rev of revDirs) {
      const bin = path.join(pwDir, rev, 'chrome-linux64', 'chrome')
      if (existsSync(bin)) return bin
      const alt = path.join(pwDir, rev, 'chrome-linux', 'chrome')
      if (existsSync(alt)) return alt
    }
  }
  for (const bin of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']) {
    try {
      const found = execFileSync('which', [bin], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim()
      if (found && existsSync(found)) return found
    } catch {
      // 继续尝试下一个候选浏览器
    }
  }
  return ''
}

const CHROME = resolveChromium()
if (!existsSync(SITE_DIST)) {
  throw new Error(`未找到网站构建产物 ${SITE_DIST}，请先运行 pnpm build`)
}
if (!existsSync(EXT_DIST)) {
  throw new Error(`未找到扩展构建产物 ${EXT_DIST}，请先运行 pnpm extension:package`)
}
if (!CHROME) {
  throw new Error('未找到 Chromium 可执行文件，请安装 Playwright Chromium 或通过 CHROME_BIN 指定')
}

await mkdir(OUT_DIR, { recursive: true })
// 清理同目录上轮报告，避免中断后残留旧报告与新截图混用
await rm(path.join(OUT_DIR, 'report.json'), { force: true })
await rm(path.join(OUT_DIR, 'REPORT.md'), { force: true })

const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'textbox',
  'combobox',
  'checkbox',
  'switch',
  'tab',
  'menuitem',
  'option',
  'radio',
  'slider',
  'dialog',
  'alertdialog',
])

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.zip': 'application/zip',
}

// 严格静态根目录约束：拒绝路径穿越、空字节、符号链接越界、非法编码与并发文件缺失崩溃
function safeResolveUnder(rootDir, rawRel) {
  try {
    if (!existsSync(rootDir)) return { status: 404 }
    let decoded = ''
    try {
      decoded = decodeURIComponent(rawRel)
    } catch {
      return { status: 400 }
    }
    if (decoded.includes('\0')) return { status: 400 }
    const rootReal = realpathSync(rootDir)
    const cleanRel = decoded.replace(/^\/+/, '')
    const candidate = path.resolve(rootReal, cleanRel)
    if (candidate !== rootReal && !candidate.startsWith(rootReal + path.sep)) {
      return { status: 403 }
    }
    if (!existsSync(candidate)) return { status: 404 }
    const realTarget = realpathSync(candidate)
    if (realTarget !== rootReal && !realTarget.startsWith(rootReal + path.sep)) {
      return { status: 403 }
    }
    if (!statSync(realTarget).isFile()) return { status: 404 }
    return { status: 200, filePath: realTarget }
  } catch {
    return { status: 404 }
  }
}

function streamFile(res, filePath) {
  const stream = createReadStream(filePath)
  stream.on('open', () => {
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] ?? 'application/octet-stream',
    })
    stream.pipe(res)
  })
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(404)
      res.end('Not Found')
    } else {
      res.destroy()
    }
  })
}

// 1. 构建轻量扩展交互表面沙盒（侧栏阅读 / 侧栏设置 / CoE Shadow DOM / 浅深宿主页划词气泡）
const harnessDir = await mkdtemp(path.join(tmpdir(), 'poe2-vf-harness-'))
const entryTs = path.join(harnessDir, 'entry.ts')
await writeFile(
  entryTs,
  `
import { createMatcher, prepareBlock } from '${ROOT}/packages/guide-core/src/index.ts'
import { createLexicon } from '${ROOT}/packages/l10n-core/src/index.ts'
import { createReadingView } from '${ROOT}/apps/poe2-extension/src/guide/view-reading.ts'
import { createSettingsView } from '${ROOT}/apps/poe2-extension/src/guide/view-settings.ts'
import { attachSearch } from '${ROOT}/apps/poe2-extension/src/content/search-controller.ts'
import { installSelection } from '${ROOT}/apps/poe2-extension/src/selection/bubble.ts'
import '${ROOT}/apps/poe2-extension/src/guide/guide.css'
;(window as any).__VF = {
  createMatcher,
  prepareBlock,
  createLexicon,
  createReadingView,
  createSettingsView,
  attachSearch,
  installSelection,
}
`,
  'utf8',
)
await viteBuild({
  root: harnessDir,
  logLevel: 'silent',
  build: {
    outDir: path.join(harnessDir, 'out'),
    emptyOutDir: true,
    lib: {
      entry: entryTs,
      formats: ['iife'],
      name: 'VFHarness',
      fileName: () => 'bundle.js',
      cssFileName: 'bundle',
    },
  },
})
const harnessOut = path.join(harnessDir, 'out')
const harnessCss = readdirSync(harnessOut).find((f) => f.endsWith('.css')) ?? ''

// 2. 启动本机受限静态服务器（仅回环、严格根目录防越界）
const server = http.createServer((req, res) => {
  const u = (req.url ?? '/').split('?')[0]
  if (u === '/__vf__/harness') {
    res.writeHead(200, { 'Content-Type': MIME['.html'] })
    res.end(
      `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>VF Harness</title><link rel="stylesheet" href="/__vf__/${harnessCss}"></head><body style="margin:0;background:#0b0a0a;color:#e7decb"><script src="/__vf__/bundle.js"></script></body></html>`,
    )
    return
  }
  if (u === '/__vf__/harness-isolated') {
    // 独立纯净宿主页：绝不注入 guide.css / tokens.css，真实检验 Shadow DOM（CoE / 划词气泡）零宿主变量依赖
    res.writeHead(200, { 'Content-Type': MIME['.html'] })
    res.end(
      `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>VF Isolated Host</title></head><body style="margin:0;background:#0b0a0a;color:#e7decb;font:15px/1.6 system-ui,sans-serif"><script src="/__vf__/bundle.js"></script></body></html>`,
    )
    return
  }
  const routeMap = [
    ['/__vf__/', harnessOut],
    ['/__demo__/', DEMO_SHOTS],
    ['/__out__/', OUT_DIR],
  ]
  for (const [prefix, dir] of routeMap) {
    if (u.startsWith(prefix)) {
      const resolved = safeResolveUnder(dir, u.slice(prefix.length))
      if (resolved.status !== 200) {
        res.writeHead(resolved.status)
        res.end(
          resolved.status === 403
            ? 'Forbidden'
            : resolved.status === 400
              ? 'Bad Request'
              : 'Not Found',
        )
        return
      }
      streamFile(res, resolved.filePath)
      return
    }
  }
  const rel = u.endsWith('/') ? `${u}index.html` : u
  const resolved = safeResolveUnder(SITE_DIST, rel)
  if (resolved.status !== 200) {
    res.writeHead(resolved.status)
    res.end(
      resolved.status === 403 ? 'Forbidden' : resolved.status === 400 ? 'Bad Request' : 'Not Found',
    )
    return
  }
  streamFile(res, resolved.filePath)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}`

const profile = await mkdtemp(path.join(tmpdir(), 'poe2-vf-chrome-'))
const child = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--no-first-run',
    '--no-default-browser-check',
    '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4',
    '--enable-unsafe-extension-debugging',
    `--user-data-dir=${profile}`,
    '--remote-debugging-port=0',
    'about:blank',
  ],
  { stdio: 'ignore' },
)

async function cleanup() {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit')
    child.kill()
    await exited
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  await rm(harnessDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  server.close()
}

let endpoint = ''
for (let i = 0; i < 120; i += 1) {
  if (child.exitCode !== null || child.signalCode !== null) break
  try {
    const [port, wsPath] = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split(
      '\n',
    )
    if (port && wsPath) {
      endpoint = `ws://127.0.0.1:${port}${wsPath}`
      break
    }
  } catch {
    // 等待 DevTools 端口就绪
  }
  await delay(100)
}
if (!endpoint) {
  await cleanup()
  throw new Error('Chromium DevToolsActivePort 未就绪（在沙箱内可能受网络/端口限制）')
}

const ws = new WebSocket(endpoint)
const pending = new Map()
let seq = 0
let wsBroken = null

function rejectAllPending(err) {
  if (!wsBroken) wsBroken = err
  for (const [id, entry] of pending) {
    clearTimeout(entry.timer)
    entry.reject(err)
    pending.delete(id)
  }
}

ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data)
  if (!msg.id) return
  const w = pending.get(msg.id)
  if (!w) return
  clearTimeout(w.timer)
  pending.delete(msg.id)
  if (msg.error) w.reject(new Error(msg.error.message))
  else w.resolve(msg.result)
})
ws.addEventListener('close', () => rejectAllPending(new Error('Chromium CDP WebSocket 已断开')))
ws.addEventListener('error', () => rejectAllPending(new Error('Chromium CDP WebSocket 连接错误')))
child.on('exit', (code, signal) =>
  rejectAllPending(new Error(`Chromium 进程提前退出（code=${code}, signal=${signal}）`)),
)

await new Promise((r, j) => {
  ws.addEventListener('open', r, { once: true })
  ws.addEventListener('error', j, { once: true })
})

const CDP_TIMEOUT_MS = 25_000
const send = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    if (wsBroken) {
      reject(wsBroken)
      return
    }
    seq += 1
    const id = seq
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error(`CDP 命令超时 (${CDP_TIMEOUT_MS}ms): ${method}`))
    }, CDP_TIMEOUT_MS)
    pending.set(id, { resolve, reject, timer })
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
  })

const evalJs = async (sessionId, expression) => {
  const res = await send(
    'Runtime.evaluate',
    { expression, returnByValue: true, awaitPromise: true },
    sessionId,
  )
  if (res.exceptionDetails) {
    throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text)
  }
  return res.result?.value
}

async function waitForCondition(sessionId, jsPredicate, timeoutMs = 4000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const ok = await evalJs(sessionId, `Boolean(${jsPredicate})`)
    if (ok) return true
    await delay(100)
  }
  return false
}

async function auditSurface(
  sessionId,
  id,
  label,
  expectedWidth,
  captureFullPage,
  assertIssues,
  zone = 'A',
) {
  await send('Accessibility.enable', {}, sessionId)
  const { nodes } = await send('Accessibility.getFullAXTree', {}, sessionId)
  const visibleAx = nodes.filter((n) => !n.ignored)
  const unnamedInteractive = []
  for (const n of visibleAx) {
    const role = n.role?.value ?? ''
    const name = (n.name?.value ?? '').trim()
    if (INTERACTIVE_ROLES.has(role) && !name) {
      unnamedInteractive.push({ role, nodeId: n.nodeId })
    }
  }

  const dom = await evalJs(
    sessionId,
    `((expectedWidth, zone) => {
      const vw = window.innerWidth;
      const isVisible = (el) => {
        if (!el || el.hidden || el.closest?.('[hidden]')) return false;
        const closedDetails = el.closest?.('details:not([open])');
        if (closedDetails && !el.closest?.('summary')) return false;
        if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
          return false;
        }
        for (let p = el; p; p = p.parentElement) {
          const pcs = getComputedStyle(p);
          if (pcs.display === 'none' || pcs.visibility === 'hidden' || Number(pcs.opacity) === 0) return false;
        }
        const r = el.getBoundingClientRect();
        return r.width > 1 && r.height > 1;
      };
      const tagDesc = (el) => {
        const cls = typeof el.className === 'string' ? el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '';
        return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (cls ? '.' + cls : '');
      };

      const allElements = [];
      const collectRoots = (root, scope) => {
        for (const el of root.querySelectorAll('*')) {
          allElements.push({ el, scope, root });
          if (el.shadowRoot) collectRoots(el.shadowRoot, scope + '>shadow(' + el.tagName.toLowerCase() + ')');
        }
      };
      collectRoots(document, 'document');

      // 0. 有效 CSS 视口校验（防止缺少 viewport meta 造成 980px 缩进 390px 假窄屏）
      const viewportMismatch = Math.abs(vw - expectedWidth) > 2
        ? { expectedWidth, actualInnerWidth: vw, clientWidth: document.documentElement.clientWidth }
        : null;

      // 1. 裸原生 <select> 检测（含 Shadow DOM）
      const nativeSelects = allElements
        .filter(({ el }) => el.tagName === 'SELECT' && isVisible(el))
        .map(({ el, scope }) => ({
          scope,
          desc: tagDesc(el),
          width: Math.round(el.getBoundingClientRect().width),
        }));

      // 2. 桌面端被挤压过窄的 <textarea>（宽度 < 260px）
      const crampedTextareas = vw >= 1024
        ? allElements
            .filter(({ el }) => el.tagName === 'TEXTAREA' && isVisible(el))
            .map(({ el, scope }) => ({
              scope,
              desc: tagDesc(el),
              width: Math.round(el.getBoundingClientRect().width),
              height: Math.round(el.getBoundingClientRect().height),
            }))
            .filter((t) => t.width < 260)
        : [];

      // 3. 同行基线垂直中线偏移检测（按实际操作控件逐行聚类，既防包裹 <label> 误报也防多行第二行漏报）
      const rowBaselineDrifts = [];
      for (const { el: box } of allElements) {
        if (!isVisible(box)) continue;
        const cs = getComputedStyle(box);
        if (!cs.display.includes('flex') || cs.flexDirection !== 'row') continue;
        const br = box.getBoundingClientRect();
        if (br.width < 120) continue;
        const items = [];
        for (const ch of box.children) {
          if (!isVisible(ch)) continue;
          let target = ch;
          if (ch.tagName === 'DETAILS') {
            target = ch.querySelector(':scope > summary') ?? ch;
          } else if (ch.tagName === 'LABEL') {
            const inner = ch.querySelector('select, input:not([type="hidden"]):not(.sr-only), button');
            if (inner && isVisible(inner)) target = inner;
          }
          if (!isVisible(target)) continue;
          if (!target.matches('button, a, summary, select, input, [role="button"], [role="tab"]')) continue;
          const tr = target.getBoundingClientRect();
          // 对纯文字链接/summary/textbtn 取可见文字视觉中心，对实体按钮/select 取控件盒中心
          const tcs = getComputedStyle(target);
          const isBoxControl =
            target.tagName === 'SELECT' ||
            target.tagName === 'INPUT' ||
            (tcs.borderTopWidth !== '0px' &&
              tcs.borderTopStyle !== 'none' &&
              tcs.borderTopColor !== 'rgba(0, 0, 0, 0)') ||
            tcs.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
            tcs.backgroundImage !== 'none';
          let cy = (tr.top + tr.bottom) / 2;
          if (!isBoxControl) {
            const range = document.createRange();
            range.selectNodeContents(target);
            const textRect = range.getBoundingClientRect();
            if (textRect.height > 2) cy = (textRect.top + textRect.bottom) / 2;
          }
          items.push({
            desc: tagDesc(target),
            text: (target.textContent ?? '').trim().slice(0, 18),
            top: tr.top,
            bottom: tr.bottom,
            cy,
          });
        }
        if (items.length < 2) continue;
        // 将全部子项按纵向重叠分簇，每一行独立检测（不漏第二行/第三行）
        const rows = [];
        for (const it of items) {
          const row = rows.find((r) =>
            r.some((x) => Math.min(x.bottom, it.bottom) - Math.max(x.top, it.top) > 4),
          );
          if (row) row.push(it);
          else rows.push([it]);
        }
        for (const row of rows) {
          if (row.length < 2) continue;
          const cys = row.map((it) => it.cy);
          const drift = Math.round((Math.max(...cys) - Math.min(...cys)) * 10) / 10;
          if (drift > 4) {
            rowBaselineDrifts.push({
              container: tagDesc(box),
              driftPx: drift,
              items: row.map((it) => (it.text || it.desc) + '@' + Math.round(it.cy)),
            });
          }
        }
      }

      // 4. 三区语境感知的实体按钮材质检测（DESIGN.md §6.3）：
      //    - Zone A（官网全屏舞台）：所有非安静实体按钮均须保留锻铁立体质感，严禁退化为纯平线框；
      //    - Zone B（扩展桌面工具面板）：仅主操作/重点操作 CTA（非禁用态）核验立体光泽，允许紧凑轻边框工具按钮、分段钮与徽章；
      //    - Zone C（第三方客居浮层）：客居浮层默认轻量化零视觉噪音，仅核验主绯红翻译/转换 CTA。
      const isQuietButton = (el, cs) => {
        if (
          el.classList.contains('pt-textbtn') ||
          el.classList.contains('pt-file__pick') ||
          el.classList.contains('pt-file__remove') ||
          el.classList.contains('pt-seg__item') ||
          el.classList.contains('icon-button') ||
          el.classList.contains('block-tools-toggle') ||
          el.classList.contains('term-card__copy') ||
          el.hasAttribute('data-tertiary') ||
          Boolean(el.closest?.('[data-quiet]'))
        ) {
          return true;
        }
        if (el.classList.contains('pt-btn--quiet')) {
          const hasBorder =
            cs.borderTopWidth !== '0px' &&
            cs.borderTopStyle !== 'none' &&
            cs.borderTopColor !== 'rgba(0, 0, 0, 0)';
          const hasFill =
            cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
          if (hasBorder && hasFill) return false;
          return true;
        }
        return false;
      };

      const solidButtons = [];
      for (const { el, scope } of allElements) {
        if (
          !el.matches(
            'button, a.pt-btn, a.pt-forge-btn, label.pt-btn, label.pt-forge-btn, summary.pt-btn, summary.pt-forge-btn, [role="button"]',
          )
        ) {
          continue;
        }
        if (!isVisible(el)) continue;
        const cs = getComputedStyle(el);
        if (isQuietButton(el, cs)) continue;
        const isPrimaryCta =
          el.classList.contains('pt-btn--primary') ||
          el.classList.contains('pt-btn--gold') ||
          el.classList.contains('pt-forge-btn') ||
          el.classList.contains('guide-begin') ||
          el.classList.contains('save') ||
          el.classList.contains('translate-btn') ||
          el.hasAttribute('data-primary');
        if (zone === 'C') {
          if (!isPrimaryCta || el.disabled) continue;
        } else if (zone === 'B') {
          if (el.disabled) continue;
          const isZoneBCompactControl =
            el.classList.contains('guide-doubt-jump') ||
            Boolean(el.closest?.('.reading-mode, .scope-choices, .guide-controlbar, .site-actions'));
          if (isZoneBCompactControl) continue;
        }
        const explicitSolidRole =
          isPrimaryCta ||
          el.classList.contains('pt-btn') ||
          el.classList.contains('pt-trigger');
        const hasVisibleBox =
          (cs.borderTopWidth !== '0px' &&
            cs.borderTopStyle !== 'none' &&
            cs.borderTopColor !== 'rgba(0, 0, 0, 0)') ||
          cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
          cs.backgroundImage !== 'none';
        if (!explicitSolidRole && !hasVisibleBox) continue;
        const hasSculptedSurface =
          cs.backgroundImage !== 'none' ||
          cs.boxShadow !== 'none' ||
          cs.borderImageSource !== 'none';
        solidButtons.push({
          scope,
          desc: tagDesc(el),
          text: (el.textContent ?? '').trim().slice(0, 18),
          flat: !hasSculptedSurface,
        });
      }
      const flatButtons = solidButtons.filter((b) => b.flat);

      // 5. 检查实际承载整页材质的容器。新版设置五个分区共用 .paper，站点规则已内嵌。
      const cardSelectors =
        '.pt-frame, .pt-altar, .pt-relic, .pt-forge-card, .pt-forge-card--featured, .pt-panel--card, .pt-popover, .pt-toast, .page, .settingsFrame > .paper, .term-card';
      const solidCards = [];
      for (const { el, scope } of allElements) {
        if (!el.matches(cardSelectors) || !isVisible(el)) continue;
        const cs = getComputedStyle(el);
        const hasMaterial =
          cs.backgroundImage !== 'none' ||
          cs.borderImageSource !== 'none' ||
          cs.boxShadow !== 'none';
        solidCards.push({ scope, desc: tagDesc(el), flat: !hasMaterial });
      }
      const flatCards = solidCards.filter((c) => c.flat);

      // 6. 水平溢出
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);

      // 7. ARIA IDREF 断链检查（含 Open Shadow Root）
      const brokenRefs = [];
      const ariaAttrs = ['aria-controls', 'aria-activedescendant', 'aria-labelledby', 'aria-describedby', 'aria-owns'];
      for (const { el, scope, root } of allElements) {
        for (const attr of ariaAttrs) {
          const raw = el.getAttribute(attr);
          if (!raw) continue;
          for (const rid of raw.trim().split(/\\s+/)) {
            if (!rid) continue;
            const target = root.getElementById ? root.getElementById(rid) : root.querySelector('#' + CSS.escape(rid));
            if (!target) brokenRefs.push({ scope, desc: tagDesc(el), attr, missingId: rid });
          }
        }
      }

      // 8. 最小可读字号底线检测（默认根字号 >=15px 时，所有可见叶文本 >=11.5px；显式豁免 11px 的 .pt-kbd 键帽与读屏/装饰节点）
      const rootFs = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const sub115Texts = [];
      if (rootFs >= 15) {
        for (const { el, scope } of allElements) {
          if (!isVisible(el)) continue;
          if (
            el.closest?.('.visually-hidden, [aria-hidden="true"], svg, .pt-kbd') ||
            el.matches?.('.visually-hidden, [aria-hidden="true"], .pt-kbd')
          ) {
            continue;
          }
          const directText = [...el.childNodes]
            .filter((n) => n.nodeType === 3)
            .map((n) => (n.textContent ?? '').trim())
            .join('');
          if (!directText) continue;
          const fs = parseFloat(getComputedStyle(el).fontSize);
          if (Number.isFinite(fs) && fs > 0 && fs < 11.5) {
            sub115Texts.push({
              scope,
              desc: tagDesc(el),
              fontSizePx: Math.round(fs * 100) / 100,
              text: directText.slice(0, 18),
            });
          }
        }
      }

      // 9. 装饰/文本重叠与槽位截断检测（名称牌双翼 vs 行框；配装盘徽章 vs 槽名/SVG 剪影；槽名隐性截断）
      const overlapIssues = [];
      const rectsIntersect = (a, b, pad = 1) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > pad &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > pad;

      for (const { el, scope } of allElements) {
        if (!isVisible(el)) continue;
        if (el.matches?.('.pt-nameplate')) {
          const wings = [...el.querySelectorAll('.pt-nameplate__wing')].filter((w) => isVisible(w));
          if (wings.length > 0) {
            const textEls = [
              ...el.querySelectorAll(
                '.pt-nameplate__name, .pt-nameplate__en, .pt-nameplate__base, .pt-nameplate__meta, .altar-plate__meta, .paperdoll__plate-meta',
              ),
            ].filter((t) => isVisible(t) && (t.textContent ?? '').trim().length > 0);
            for (const wing of wings) {
              const wr = wing.getBoundingClientRect();
              for (const t of textEls) {
                const range = document.createRange();
                range.selectNodeContents(t);
                const lineRects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
                if (lineRects.some((lr) => rectsIntersect(wr, lr, 1))) {
                  overlapIssues.push({
                    scope,
                    kind: 'nameplate-wing-overlap',
                    desc: tagDesc(t),
                    text: (t.textContent ?? '').trim().slice(0, 24),
                  });
                  break;
                }
              }
            }
          }
        }
        if (el.matches?.('.pd-slot')) {
          const kindEl = el.querySelector('.pd-slot__kind');
          const badgeEl = el.querySelector('.pd-slot__badge');
          const silSvg = el.querySelector('.pd-slot__silhouette svg');
          if (kindEl && isVisible(kindEl) && kindEl.scrollWidth - kindEl.clientWidth > 2) {
            overlapIssues.push({
              scope,
              kind: 'slot-kind-truncated',
              desc: tagDesc(el),
              text: (kindEl.textContent ?? '').trim(),
              scrollWidth: kindEl.scrollWidth,
              clientWidth: kindEl.clientWidth,
            });
          }
          if (badgeEl && isVisible(badgeEl)) {
            const br = badgeEl.getBoundingClientRect();
            if (kindEl && isVisible(kindEl) && rectsIntersect(br, kindEl.getBoundingClientRect(), 1)) {
              overlapIssues.push({
                scope,
                kind: 'slot-badge-kind-overlap',
                desc: tagDesc(el),
                text: (kindEl.textContent ?? '').trim() + '/' + (badgeEl.textContent ?? '').trim(),
              });
            }
            if (silSvg && isVisible(silSvg) && rectsIntersect(br, silSvg.getBoundingClientRect(), 1)) {
              overlapIssues.push({
                scope,
                kind: 'slot-badge-svg-overlap',
                desc: tagDesc(el),
                text: (badgeEl.textContent ?? '').trim(),
              });
            }
          }
        }
      }

      // 10. 主 CTA 比例与宽度合理性检测（防止扩展下载主钮在桌面拉成全列红砖条，或在窄屏被桌面 max-width 锁短）
      const ctaProportionIssues = [];
      for (const { el, scope } of allElements) {
        if (!isVisible(el)) continue;
        if (el.matches?.('.ext-download__btn')) {
          const r = el.getBoundingClientRect();
          const pr = el.parentElement?.getBoundingClientRect();
          if (vw >= 1024 && r.width > 420) {
            ctaProportionIssues.push({
              scope,
              kind: 'ext-cta-too-wide-desktop',
              width: Math.round(r.width),
              height: Math.round(r.height),
            });
          } else if (vw <= 620 && pr && r.width < pr.width - 8) {
            ctaProportionIssues.push({
              scope,
              kind: 'ext-cta-not-full-mobile',
              width: Math.round(r.width),
              parentWidth: Math.round(pr.width),
            });
          }
        }
      }

      return {
        actualWidth: vw,
        viewportMismatch,
        overflowPx,
        nativeSelects,
        crampedTextareas,
        rowBaselineDrifts,
        flatButtonCount: flatButtons.length,
        totalSolidButtons: solidButtons.length,
        flatButtonSamples: flatButtons.slice(0, 6),
        flatCardCount: flatCards.length,
        totalSolidCards: solidCards.length,
        flatCardSamples: flatCards.slice(0, 6),
        brokenRefs,
        sub115TextCount: sub115Texts.length,
        sub115TextSamples: sub115Texts.slice(0, 6),
        overlapIssues: overlapIssues.slice(0, 12),
        overlapIssueCount: overlapIssues.length,
        ctaProportionIssues,
      };
    })(${expectedWidth}, ${JSON.stringify(zone)})`,
  )

  const assertionFailures = [...assertIssues]
  if (dom.viewportMismatch) {
    assertionFailures.push(
      `视口失真: 期望 ${expectedWidth}px，实际 innerWidth=${dom.viewportMismatch.actualInnerWidth}px`,
    )
  }

  const shotPath = path.join(OUT_DIR, `${id}.png`)
  const { data } = await send(
    'Page.captureScreenshot',
    { format: 'png', captureBeyondViewport: captureFullPage },
    sessionId,
  )
  await writeFile(shotPath, Buffer.from(data, 'base64'))

  return {
    id,
    label,
    width: expectedWidth,
    screenshot: `${id}.png`,
    unnamedInteractiveCount: unnamedInteractive.length,
    assertionFailures,
    ...dom,
  }
}

async function runSurface({
  id,
  label,
  url,
  width,
  height,
  mobile = false,
  fullPage = false,
  zone = 'A',
  beforeLoad,
  setup,
  verify,
}) {
  // 静态保真截图在导航前先锁定视口与 prefers-reduced-motion: reduce，确保画布/呼吸帧零漂移（B9）
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  await send('Page.enable', {}, sessionId)
  await send('Runtime.enable', {}, sessionId)
  await send(
    'Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: 1, mobile },
    sessionId,
  )
  await send(
    'Emulation.setEmulatedMedia',
    { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] },
    sessionId,
  )
  if (beforeLoad)
    await send('Page.addScriptToEvaluateOnNewDocument', { source: beforeLoad }, sessionId)
  await send('Page.navigate', { url }, sessionId)
  await delay(120)
  await waitForCondition(
    sessionId,
    'location.href !== "about:blank" && document.readyState === "complete"',
    6000,
  )
  await evalJs(sessionId, 'document.fonts ? document.fonts.ready.then(() => true) : true')
  await delay(350)

  const assertIssues = []
  try {
    if (setup) {
      const setupIssue = await setup(sessionId)
      if (typeof setupIssue === 'string' && setupIssue) assertIssues.push(setupIssue)
    }
    if (verify) {
      const verifyResult = await verify(sessionId)
      if (typeof verifyResult === 'string' && verifyResult) assertIssues.push(verifyResult)
      else if (verifyResult === false) assertIssues.push('目标状态断言失败')
    }
  } catch (err) {
    assertIssues.push(`交互前置异常: ${err instanceof Error ? err.message : String(err)}`)
  }

  const res = await auditSurface(sessionId, id, label, width, fullPage, assertIssues, zone)
  await send('Target.closeTarget', { targetId })
  return res
}

async function buildSideBySide(name, title, leftUrl, leftLabel, rightUrl, rightLabel) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  await send('Page.enable', {}, sessionId)
  await send(
    'Emulation.setDeviceMetricsOverride',
    { width: 3020, height: 1520, deviceScaleFactor: 1, mobile: false },
    sessionId,
  )
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; background: #080807; color: #f8eed8; font: 600 16px/1.4 system-ui, sans-serif; }
    h1 { margin: 0 0 18px; font-size: 24px; color: #efd085; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; align-items: start; }
    .col { border: 1px solid #3c3428; background: #121110; padding: 14px; }
    .cap { margin: 0 0 12px; font-size: 16px; color: #b8b2a6; display: flex; justify-content: space-between; }
    .cap b { color: #fbf0cf; }
    img { display: block; max-width: 100%; width: auto; height: auto; margin: 0 auto; border: 1px solid #2c2926; }
  </style></head><body>
    <h1>${title}</h1>
    <div class="grid">
      <div class="col"><div class="cap"><b>左 · 封板原型参考</b><span>${leftLabel}</span></div><img src="${leftUrl}" /></div>
      <div class="col"><div class="cap"><b>右 · 当前生产实时渲染</b><span>${rightLabel}</span></div><img src="${rightUrl}" /></div>
    </div>
  </body></html>`
  await send('Page.setDocumentContent', { frameId: targetId, html }, sessionId)
  await waitForCondition(
    sessionId,
    '[...document.images].every((img) => img.complete && img.naturalWidth > 0)',
    4000,
  )
  const { data } = await send(
    'Page.captureScreenshot',
    { format: 'png', captureBeyondViewport: true },
    sessionId,
  )
  await writeFile(path.join(OUT_DIR, name), Buffer.from(data, 'base64'))
  await send('Target.closeTarget', { targetId })
}

const IS_VISIBLE_FN = `const isVis = (el) => {
  if (!el || el.hidden || el.closest?.('[hidden]')) return false;
  const cd = el.closest?.('details:not([open])');
  if (cd && !el.closest?.('summary')) return false;
  if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
    return false;
  }
  for (let p = el; p; p = p.parentElement) {
    const pcs = getComputedStyle(p);
    if (pcs.display === 'none' || pcs.visibility === 'hidden' || Number(pcs.opacity) === 0) return false;
  }
  const r = el.getBoundingClientRect();
  return r.width > 1 && r.height > 1;
};`

const results = []
try {
  const { id: extId } = await send('Extensions.loadUnpacked', { path: EXT_DIST })
  await delay(400)

  // 1. 网站首页（1280 全页 + 展开抽屉 + 390 窄屏）
  results.push(
    await runSurface({
      id: 'site-home-1280',
      label: '网站首页 · 默认态（1280px）',
      url: `${base}/`,
      width: 1280,
      height: 900,
      fullPage: true,
      verify: async (sid) => {
        const ready = await waitForCondition(
          sid,
          'Boolean(document.querySelector("h1") && document.querySelector(".pt-relic"))',
        )
        if (!ready) return '首页未渲染主标题或装备圣物卡 (.pt-relic)'
        const eq = await evalJs(
          sid,
          `(() => {
            const p = document.querySelector('.home-hero__primary');
            const s = document.querySelector('.home-hero__secondary');
            if (!p || !s) return { ok: false, reason: 'missing-hero-ctas' };
            const pr = p.getBoundingClientRect();
            const sr = s.getBoundingClientRect();
            const diff = Math.abs(pr.height - sr.height);
            return { ok: diff <= 1.5, primaryH: Math.round(pr.height * 10) / 10, secondaryH: Math.round(sr.height * 10) / 10 };
          })()`,
        )
        return eq?.ok
          ? null
          : `首页主/次 CTA 高度不等: primary=${eq?.primaryH}px, secondary=${eq?.secondaryH}px (${eq?.reason ?? 'delta>1.5px'})`
      },
    }),
  )
  results.push(
    await runSurface({
      id: 'site-home-drawer-1280',
      label: '网站首页 · 展开粘贴抽屉（1280px）',
      url: `${base}/`,
      width: 1280,
      height: 900,
      setup: async (sid) => {
        const clicked = await evalJs(
          sid,
          `(() => {
            const btn = document.querySelector('.altar__paste-toggle');
            if (!btn) return false;
            btn.click();
            return true;
          })()`,
        )
        if (!clicked) return '首页未找到粘贴抽屉展开按钮 (.altar__paste-toggle)'
        const ok = await waitForCondition(
          sid,
          `(() => {
            ${IS_VISIBLE_FN}
            const btn = document.querySelector('.altar__paste-toggle');
            const ta = document.getElementById('altar-manual-textarea');
            return Boolean(
              btn &&
              btn.getAttribute('aria-expanded') === 'true' &&
              btn.getAttribute('aria-controls') === 'altar-paste-drawer' &&
              ta &&
              !ta.disabled &&
              !ta.readOnly &&
              isVis(ta)
            );
          })()`,
        )
        return ok ? null : '点击粘贴按钮后抽屉开关或 #altar-manual-textarea 未处于可见可编辑态'
      },
    }),
  )
  results.push(
    await runSurface({
      id: 'site-home-390',
      label: '网站首页 · 窄屏（390px）',
      url: `${base}/`,
      width: 390,
      height: 844,
      mobile: true,
      fullPage: true,
      verify: async (sid) =>
        (await waitForCondition(
          sid,
          'Boolean(document.querySelector("h1") && document.querySelector(".pt-relic"))',
        ))
          ? null
          : '首页窄屏未渲染主标题或装备圣物卡',
    }),
  )

  // 2. 构筑页（空态 / 导入默认态 / 展开添加粘贴态 / 配装盘 + 祭坛底图核验 / 全阶段总览表 / 390 窄屏）
  const loadBuildSample = async (sid) => {
    const clicked = await evalJs(
      sid,
      `(() => {
        const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('试用示例'));
        if (!btn) return false;
        btn.click();
        return true;
      })()`,
    )
    if (!clicked) return '构筑页未找到“试用示例”按钮'
    const loaded = await waitForCondition(
      sid,
      `Boolean(document.body.textContent?.includes('处理结果') || document.querySelector('.pt-paperdoll-stage') || document.querySelector('.stageboard'))`,
      5000,
    )
    return loaded ? null : '点击“试用示例”后未进入导入结果界面'
  }

  results.push(
    await runSurface({
      id: 'site-build-empty-1280',
      label: '构筑页 · 空态（1280px）',
      url: `${base}/build/`,
      width: 1280,
      height: 900,
      verify: async (sid) =>
        (await waitForCondition(sid, 'Boolean(document.querySelector("#file-input"))'))
          ? null
          : '构筑页空态未渲染文件上传入口 (#file-input)',
    }),
  )
  results.push(
    await runSurface({
      id: 'site-build-imported-1280',
      label: '构筑页 · 导入示例默认视图（1280px）',
      url: `${base}/build/`,
      width: 1280,
      height: 900,
      fullPage: true,
      setup: loadBuildSample,
      verify: async (sid) => {
        const eq = await evalJs(
          sid,
          `(() => {
            const dl = document.querySelector('.build-bar__actions .pt-forge-btn');
            const add = document.querySelector('.build-bar__add-btn');
            if (!dl || !add) return { ok: false, reason: 'missing-bar-ctas' };
            const dr = dl.getBoundingClientRect();
            const ar = add.getBoundingClientRect();
            const diff = Math.abs(dr.height - ar.height);
            return { ok: diff <= 1.5, dlH: Math.round(dr.height * 10) / 10, addH: Math.round(ar.height * 10) / 10 };
          })()`,
        )
        return eq?.ok
          ? null
          : `构筑交付栏下载/追加按钮高度不等: dl=${eq?.dlH}px, add=${eq?.addH}px (${eq?.reason ?? 'delta>1.5px'})`
      },
    }),
  )
  results.push(
    await runSurface({
      id: 'site-build-add-drawer-1280',
      label: '构筑页 · 展开添加与粘贴框（1280px）',
      url: `${base}/build/`,
      width: 1280,
      height: 900,
      setup: async (sid) => {
        const err = await loadBuildSample(sid)
        if (err) return err
        const addOk = await evalJs(
          sid,
          `(() => {
            const add = [...document.querySelectorAll('summary, button')].find((el) =>
              el.textContent?.includes('添加文件') || el.textContent?.includes('追加'),
            );
            if (!add) return false;
            add.click();
            return true;
          })()`,
        )
        if (!addOk) return '未找到添加/追加文件抽屉按钮'
        await delay(200)
        await evalJs(
          sid,
          `(() => {
            const paste = [...document.querySelectorAll('summary, button')].find((el) =>
              el.textContent?.includes('粘贴内容'),
            );
            paste?.click();
          })()`,
        )
        return (await waitForCondition(
          sid,
          `(() => { ${IS_VISIBLE_FN} return [...document.querySelectorAll('textarea:not([readonly])')].some((ta) => !ta.closest('.app__output') && isVis(ta)); })()`,
          3000,
        ))
          ? null
          : '展开添加抽屉后未显示可见且可编辑的粘贴 <textarea>'
      },
    }),
  )
  results.push(
    await runSurface({
      id: 'site-build-paperdoll-1280',
      label: '构筑页 · 角色配装盘（1280px）',
      url: `${base}/build/`,
      width: 1280,
      height: 900,
      fullPage: true,
      setup: async (sid) => {
        const err = await loadBuildSample(sid)
        if (err) return err
        const alreadyStage = await evalJs(
          sid,
          `(() => { ${IS_VISIBLE_FN} return isVis(document.querySelector('.pt-paperdoll-stage')); })()`,
        )
        if (!alreadyStage) {
          const clicked = await evalJs(
            sid,
            `(() => {
              const btn = [...document.querySelectorAll('button, [role="tab"]')].find((b) =>
                b.textContent?.includes('阶段比较') || b.textContent?.includes('配装槽位盘'),
              );
              if (!btn) return false;
              btn.click();
              return true;
            })()`,
          )
          if (!clicked) return '未找到进入角色配装盘的按钮或页签'
        }
        const ok = await waitForCondition(
          sid,
          `(() => { ${IS_VISIBLE_FN} return isVis(document.querySelector('.pt-paperdoll-stage')); })()`,
          3000,
        )
        if (!ok) return '未渲染可见角色配装盘 (.pt-paperdoll-stage)'
        const imgCheck = await evalJs(
          sid,
          `(async () => {
            const bg = getComputedStyle(document.querySelector('.pt-paperdoll-stage')).backgroundImage;
            if (!String(bg).includes('paperdoll-altar.jpg')) return { ok: false, reason: 'backgroundImage=' + bg };
            const m = /url\\(["']?([^"')]*paperdoll-altar\\.jpg[^"')]*)["']?\\)/.exec(bg);
            const url = m ? m[1] : '/textures/paperdoll-altar.jpg';
            return await new Promise((resolve) => {
              const img = new Image();
              img.onload = () => resolve({ ok: img.naturalWidth > 0 && img.naturalHeight > 0, w: img.naturalWidth, h: img.naturalHeight });
              img.onerror = () => resolve({ ok: false, reason: 'decode-error:' + url });
              img.src = url;
            });
          })()`,
        )
        return imgCheck?.ok ? null : `配装盘祭坛底图不可解码或缺失（${JSON.stringify(imgCheck)}）`
      },
    }),
  )
  results.push(
    await runSurface({
      id: 'site-build-overview-1280',
      label: '构筑页 · 全阶段总览表（1280px）',
      url: `${base}/build/`,
      width: 1280,
      height: 900,
      fullPage: true,
      setup: async (sid) => {
        const err = await loadBuildSample(sid)
        if (err) return err
        const inStage = await evalJs(
          sid,
          `(() => { ${IS_VISIBLE_FN} return isVis(document.querySelector('.stageboard__table')) || isVis(document.querySelector('.pt-paperdoll-stage')); })()`,
        )
        if (!inStage) {
          await evalJs(
            sid,
            `(() => {
              const btn = [...document.querySelectorAll('button, [role="tab"]')].find((b) =>
                b.textContent?.includes('阶段比较') || b.textContent?.includes('总览表'),
              );
              btn?.click();
            })()`,
          )
          await delay(300)
        }
        await evalJs(
          sid,
          `(() => {
            const ctl = [...document.querySelectorAll('button, [role="radio"], [role="tab"], label')].find((el) =>
              el.textContent?.includes('全局阶段表') || el.textContent?.includes('全阶段总览表'),
            );
            ctl?.click();
          })()`,
        )
        return (await waitForCondition(
          sid,
          `(() => {
            ${IS_VISIBLE_FN}
            const matrix = document.querySelector('.stageboard__matrix');
            const tbl = document.querySelector('.stageboard__table');
            const reviewBtns = [...document.querySelectorAll('.stageboard__review-btn')].filter(isVis);
            if (!isVis(matrix) || !isVis(tbl) || reviewBtns.length === 0) return false;
            const active = [...document.querySelectorAll('[role="radio"][aria-checked="true"], [role="tab"][aria-selected="true"], label:has(input:checked)')]
              .some((el) => el.textContent?.includes('全局阶段表') || el.textContent?.includes('全阶段总览表'));
            return active;
          })()`,
          3000,
        ))
          ? null
          : '未切换到可见全阶段总览表 (.stageboard__matrix / .stageboard__table / .stageboard__review-btn) 且对应开关未选中'
      },
    }),
  )
  results.push(
    await runSurface({
      id: 'site-build-files-1280',
      label: '构筑页 · 文件清单与逐项核对（1280px）',
      url: `${base}/build/`,
      width: 1280,
      height: 900,
      fullPage: true,
      setup: async (sid) => {
        const err = await loadBuildSample(sid)
        if (err) return err
        await evalJs(
          sid,
          `(() => {
            const ctl = [...document.querySelectorAll('.build-tabs label, .build-tabs input')].find((el) =>
              el.textContent?.includes('文件清单'),
            );
            ctl?.click();
          })()`,
        )
        return (await waitForCondition(
          sid,
          `(() => {
            ${IS_VISIBLE_FN}
            const active = [...document.querySelectorAll('.build-tabs label:has(input:checked)')]
              .some((el) => el.textContent?.includes('文件清单'));
            const panel = document.querySelector('.build-files-panel');
            const rows = [...document.querySelectorAll('.build-files-panel .delivery__file')].filter(isVis);
            return active && isVis(panel) && rows.length > 0;
          })()`,
          3000,
        ))
          ? null
          : '未切换到可见文件清单视图或未渲染文件项'
      },
    }),
  )
  results.push(
    await runSurface({
      id: 'site-build-390',
      label: '构筑页 · 导入后窄屏（390px）',
      url: `${base}/build/`,
      width: 390,
      height: 844,
      mobile: true,
      fullPage: true,
      setup: loadBuildSample,
      verify: async (sid) =>
        (await waitForCondition(
          sid,
          `(() => { ${IS_VISIBLE_FN} return [...document.querySelectorAll('.pd-grid .pd-slot')].filter(isVis).length >= 10; })()`,
          3000,
        ))
          ? null
          : '构筑页 390px 未渲染全部 10 个可见核心装备槽 (.pd-grid .pd-slot)',
    }),
  )
  results.push(
    await runSurface({
      id: 'site-build-overview-390',
      label: '构筑页 · 全阶段总览表窄屏（390px）',
      url: `${base}/build/`,
      width: 390,
      height: 844,
      mobile: true,
      fullPage: true,
      setup: async (sid) => {
        const err = await loadBuildSample(sid)
        if (err) return err
        await evalJs(
          sid,
          `(() => {
            const ctl = [...document.querySelectorAll('.build-tabs label, label')].find((el) =>
              el.textContent?.includes('全阶段总览表'),
            );
            ctl?.click();
          })()`,
        )
        return (await waitForCondition(
          sid,
          `(() => {
            ${IS_VISIBLE_FN}
            return isVis(document.querySelector('.stageboard__matrix')) && isVis(document.querySelector('.stageboard__table'));
          })()`,
          3000,
        ))
          ? null
          : '390px 未切换到可见全阶段总览表 (.stageboard__matrix / .stageboard__table)'
      },
    }),
  )
  results.push(
    await runSurface({
      id: 'site-build-4tabs-390',
      label: '构筑页 · 四切签窄屏 2×2 等高网格（390px）',
      url: `${base}/build/`,
      width: 390,
      height: 844,
      mobile: true,
      fullPage: true,
      setup: async (sid) => {
        const err = await loadBuildSample(sid)
        if (err) return err
        await evalJs(
          sid,
          `(() => {
            const ov = [...document.querySelectorAll('.build-tabs label')].find((el) =>
              el.textContent?.includes('全阶段总览表'),
            );
            ov?.click();
          })()`,
        )
        const ovReady = await waitForCondition(
          sid,
          `(() => { ${IS_VISIBLE_FN} return isVis(document.querySelector('.stageboard__review-btn')); })()`,
          3000,
        )
        if (!ovReady) return '390px 未找到总览表列头逐项核对按钮 (.stageboard__review-btn)'
        await evalJs(
          sid,
          `(() => { document.querySelector('.stageboard__review-btn')?.click(); })()`,
        )
        const tabsOk = await waitForCondition(
          sid,
          `(() => {
            ${IS_VISIBLE_FN}
            const tabs = [...document.querySelectorAll('.build-tabs > .pt-tab')].filter(isVis);
            return tabs.length === 4;
          })()`,
          3000,
        )
        if (!tabsOk) return '390px 点击逐项核对后未展开全部 4 个可见顶排切签'
        const gridCheck = await evalJs(
          sid,
          `(() => {
            const tabs = [...document.querySelectorAll('.build-tabs > .pt-tab')];
            const rects = tabs.map((t) => t.getBoundingClientRect());
            const heights = rects.map((r) => Math.round(r.height));
            const maxDiff = Math.max(...heights) - Math.min(...heights);
            const row1Equal =
              Math.abs(rects[0].top - rects[1].top) <= 1 &&
              Math.abs(rects[0].bottom - rects[1].bottom) <= 1;
            const row2Equal =
              Math.abs(rects[2].top - rects[3].top) <= 1 &&
              Math.abs(rects[2].bottom - rects[3].bottom) <= 1;
            const stackedTwoRows = rects[2].top > rects[0].bottom - 2;
            return { ok: maxDiff <= 1 && row1Equal && row2Equal && stackedTwoRows, heights };
          })()`,
        )
        return gridCheck?.ok ? null : `390px 四切签 2×2 等高网格异常: ${JSON.stringify(gridCheck)}`
      },
    }),
  )

  // 3. 扩展下载页 & /craft/ 归档页（1280px + 390px 全路由双视口覆盖）
  const verifyExtSurface = async (sid) =>
    (await waitForCondition(
      sid,
      `(() => {
        ${IS_VISIBLE_FN}
        const h1 = document.querySelector('h1');
        const dl = document.querySelector('a.ext-download__btn[download], a[download][href*=".zip"]');
        return isVis(h1) && /熟悉的术语|中文助手/.test(h1.textContent ?? '') && isVis(dl);
      })()`,
    ))
      ? null
      : '扩展下载页未渲染正确标题或可见扩展下载链接 (a[download])'

  results.push(
    await runSurface({
      id: 'site-extension-1280',
      label: '网站扩展下载页（1280px）',
      url: `${base}/extension/`,
      width: 1280,
      height: 900,
      fullPage: true,
      verify: verifyExtSurface,
    }),
  )
  results.push(
    await runSurface({
      id: 'site-extension-390',
      label: '网站扩展下载页 · 窄屏（390px）',
      url: `${base}/extension/`,
      width: 390,
      height: 844,
      mobile: true,
      fullPage: true,
      verify: verifyExtSurface,
    }),
  )

  const verifyCraftSurface = async (sid) =>
    (await waitForCondition(
      sid,
      `(() => {
        ${IS_VISIBLE_FN}
        const h1 = document.querySelector('#craft-archive-title, h1');
        const homeLink = document.querySelector('a.pt-btn[href="/"]');
        return isVis(h1) && (h1.textContent ?? '').includes('装备工坊') && isVis(homeLink);
      })()`,
    ))
      ? null
      : '/craft/ 归档页未渲染“装备工坊”标题或可见回首页按钮 (a.pt-btn[href="/"])'

  results.push(
    await runSurface({
      id: 'site-craft-1280',
      label: '网站 /craft/ 归档页（1280px）',
      url: `${base}/craft/`,
      width: 1280,
      height: 900,
      verify: verifyCraftSurface,
    }),
  )
  results.push(
    await runSurface({
      id: 'site-craft-390',
      label: '网站 /craft/ 归档页 · 窄屏（390px）',
      url: `${base}/craft/`,
      width: 390,
      height: 844,
      mobile: true,
      fullPage: true,
      verify: verifyCraftSurface,
    }),
  )

  // 4. 真实扩展多表面（桌面非 mobile 视口：弹窗默认 / 弹窗网页翻译操作态 / 站点管理 / 攻略侧栏 / 翻译设置 / CoE Shadow DOM / 浅深划词气泡）
  // 导航前只替换活动页与消息快照。由实际弹窗脚本分流和绘制，不再强行取消按钮隐藏。
  for (const [id, label, tab, selector, phrase] of [
    ['ext-popup-first-360', '首次选服', '', '#begin', '开始使用'],
    [
      'ext-popup-360',
      'CoE 已连接',
      'https://beta.craftofexile.com/',
      '#displays button[data-display="chinese"][aria-pressed="true"]',
      '中文',
    ],
    [
      'ext-popup-web-360',
      '攻略待译',
      'https://mobalytics.gg/poe-2/builds/test',
      '#guide .primary',
      '翻译当前攻略',
    ],
    [
      'ext-popup-selection-360',
      '普通网页',
      'https://example.org/guide',
      '#selection',
      '启用本页划词',
    ],
    [
      'ext-popup-restricted-360',
      '受限页',
      'chrome://extensions/',
      '#restricted',
      '此页无法启用划词',
    ],
  ]) {
    results.push(
      await runSurface({
        id,
        label: '扩展 · ' + label + '（360px）',
        url: `chrome-extension://${extId}/popup.html`,
        width: 360,
        height: 600,
        zone: 'B',
        beforeLoad: `(() => {
        const url=${JSON.stringify(tab)}
        const prefs=url?{guideLocale:'zh-CN',settings:{enabled:true,bilingual:false}}:{}
        chrome.storage.local.get=async key=>Object.fromEntries(Object.entries(prefs).filter(([k])=>Array.isArray(key)?key.includes(k):key===k))
        chrome.tabs.query=async()=>[{id:9,url,status:'complete'}]
        chrome.tabs.sendMessage=async (id,query)=>query.popup
          ? {ok:true,provider:'DeepSeek',local:4,total:18,remaining:18,plans:{start:{stamp:'fixture',count:18,chars:1800}}}
          : {v:1,phase:'ready',page:'supported',error:null,enabled:true,display:'chinese',translated:120,search:'ok',searchMissing:[]}
        chrome.runtime.sendMessage=async()=>({ok:true,enabled:false})
      })()`,
        verify: async (sid) =>
          (await waitForCondition(
            sid,
            `(()=>{
        ${IS_VISIBLE_FN}
        const target=document.querySelector('${selector}')
        const visible=Array.from(document.querySelectorAll('main>section')).filter(isVis)
        return isVis(document.querySelector('h1')) && visible.length===1 && isVis(target) && target.textContent.includes('${phrase}')
      })()`,
          ))
            ? null
            : '未按当前页面展示唯一可用面板或缺少对应操作',
      }),
    )
  }
  for (const [id, route, current, selector] of [
    ['default', '', 'general', '.servers button[aria-pressed=true]'],
    ['service', '#service', 'service', 'form.settings-form input[type=password]'],
    ['native', '#native', 'sites', '.native-settings button[role=switch]'],
    ['data', '#data', 'data', 'input[aria-label="缓存上限"]'],
    ['about', '#about', 'about', '#check-update'],
  ]) {
    results.push(
      await runSurface({
        id: `ext-settings-${id}-390`,
        label: `扩展 · 设置 ${route || '默认入口'}（390px）`,
        url: `chrome-extension://${extId}/sites.html${route}`,
        width: 390,
        height: 680,
        zone: 'B',
        setup: async (sid) => {
          if (id !== 'service') return
          await waitForCondition(sid, "document.querySelectorAll('.sources .source').length===3")
          await evalJs(sid, "document.querySelector('.sources .source:last-child')?.click()")
          await evalJs(sid, "document.querySelector('.more-params summary')?.click()")
        },
        verify: async (sid) =>
          (await waitForCondition(
            sid,
            `(() => {
              ${IS_VISIBLE_FN}
              return isVis(document.querySelector('nav a[href="#${current}"][aria-current=page]')) &&
                isVis(document.querySelector('${selector}')) && !document.querySelector('#enabled') &&
                (location.hash !== '#service' || document.querySelectorAll('.source').length === 3);
            })()`,
          ))
            ? null
            : `设置入口 ${route || '默认'} 未显示目标控件或选中对应导航`,
      }),
    )
  }
  results.push(
    await runSurface({
      id: 'ext-sites-390',
      label: '扩展 · 自动划词站点管理（390px）',
      url: `chrome-extension://${extId}/sites.html#sites`,
      width: 390,
      height: 680,
      zone: 'B',
      setup: async (sid) => {
        await waitForCondition(sid, "!!document.querySelector('.sites-settings [data-action=add]')")
        await evalJs(sid, "document.querySelector('.sites-settings [data-action=add]')?.click()")
      },
      verify: async (sid) =>
        (await waitForCondition(
          sid,
          `(() => {
            ${IS_VISIBLE_FN}
            const h1 = Array.from(document.querySelectorAll('h1')).find(el => isVis(el));
            return isVis(h1) && (h1.textContent ?? '').includes('站点管理') && isVis(document.querySelector('.sites-settings input[type=url]')) && !document.querySelector('#enabled');
          })()`,
        ))
          ? null
          : '站点管理页未能展开划词网址输入框或误载了弹窗页面',
    }),
  )
  results.push(
    await runSurface({
      id: 'ext-guide-390',
      label: '扩展 · 攻略侧栏 + 迷你术语卡（390px）',
      url: `${base}/__vf__/harness`,
      width: 390,
      height: 720,
      zone: 'B',
      setup: async (sid) => {
        await evalJs(
          sid,
          `(() => {
            const { createMatcher, prepareBlock, createReadingView } = window.__VF;
            const matcher = createMatcher({
              schemaVersion: 1, locale: 'zh-CN', hash: 'h',
              entries: [
                { id: 'gem:f', en: 'Firestorm', zh: '烈焰风暴', kind: 'gem', tier: 'gray' },
                { id: 'u:s', en: 'Surefooted Sigil', zh: '稳步法印', kind: 'unique', tier: 'gray' },
              ],
              abbreviations: [],
            });
            const blocks = [{ id: 'b0', kind: 'paragraph', text: 'Cast Firestorm with Surefooted Sigil for 30% more Fire Damage.' }];
            const doc = {
              version: 1, game: 'poe2', targetLocale: 'zh-CN',
              source: { url: 'https://example.com/guide', title: 'Firestorm Guide', siteId: 'generic', extractedAt: 't', scope: 'full' },
              stages: [], blocks,
            };
            const handlers = { onStage(){}, onRetryBlock(){}, onStop(){}, onReload(){}, onSettings(){}, onScope(){}, onSelection(){}, onBegin(){}, onMode(){}, onLocate(){}, onRestore(){}, onIntroSeen(){} };
            const v = createReadingView(document, handlers, '0.14.0');
            document.body.append(v.root);
            v.showDocument(doc, blocks.map((b) => prepareBlock(b, matcher)), null);
            document.querySelector('.reading-mode [data-mode="sidebar"]')?.click();
            v.setTranslation('b0', '施放烈焰风暴并搭配稳步法印，造成 30% 次火焰伤害。', 'engine', [
              { kind: 'number-unit', detail: '请核对 30% 是否被译成了次数。' },
            ]);
            document.querySelector('.dst .poe2-term')?.click();
          })()`,
        )
        return (await waitForCondition(
          sid,
          `(() => { ${IS_VISIBLE_FN} return isVis(document.querySelector('.term-card')); })()`,
        ))
          ? null
          : '攻略侧栏点击术语后未显示可见迷你术语卡 (.term-card)'
      },
    }),
  )
  results.push(
    await runSurface({
      id: 'ext-guide-settings-390',
      label: '扩展 · 翻译服务设置视图（390px）',
      url: `${base}/__vf__/harness`,
      width: 390,
      height: 760,
      zone: 'B',
      setup: async (sid) => {
        await evalJs(
          sid,
          `(() => {
            const { createSettingsView } = window.__VF;
            const handlers = {
              async onSave(){ return null },
              async onSaveLimits(){},
              async onTest(){ return 'ok' },
              async onClearCache(){},
              async onClearAll(){},
              async onRefresh(){},
              onClose(){},
            };
            const view = createSettingsView(document, handlers);
            document.body.append(view.root);
            view.root.hidden = false;
            view.fill(
              { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', extraBody: '' },
              { charLimit: 30000, cacheLimitMb: 20 },
              true,
              4096,
              ['https://api.deepseek.com'],
            );
          })()`,
        )
        return (await waitForCondition(
          sid,
          `(() => {
            ${IS_VISIBLE_FN}
            const form = document.querySelector('.settings-form');
            const heading = form?.closest('section')?.querySelector('h1, h2') ?? document.querySelector('.settings h1, .settings h2');
            const submit = form?.querySelector('button[type="submit"], button.pt-btn');
            return isVis(form) && isVis(heading) && isVis(submit);
          })()`,
        ))
          ? null
          : '扩展翻译服务设置表单 (.settings-form) 或按钮未实际渲染可见'
      },
    }),
  )
  results.push(
    await runSurface({
      id: 'ext-coe-900',
      label: '扩展 · CoE Shadow DOM 横排候选（900px）',
      url: `${base}/__vf__/harness-isolated`,
      width: 900,
      height: 460,
      zone: 'C',
      setup: async (sid) => {
        await evalJs(
          sid,
          `(() => {
            const { createLexicon, attachSearch } = window.__VF;
            document.body.style.padding = '32px';
            document.body.innerHTML = '<main><div id="searchItemInput"><label for="coe-in">搜索可制作物品</label><input id="coe-in" style="margin-left:12px;padding:8px 12px;width:280px" /></div></main>';
            const lex = createLexicon([
              { id: 'f1', en: 'Crystal Focus', zh: '水晶法器', domain: 'base', source: 't', version: 't' },
              { id: 'f2', en: 'Runeforged Crystal Focus', zh: '符文水晶法器', domain: 'base', source: 't', version: 't' },
            ]);
            attachSearch(document, lex);
            const inp = document.querySelector('#coe-in');
            inp.focus();
            inp.value = '水晶';
            inp.dispatchEvent(new Event('input', { bubbles: true }));
          })()`,
        )
        return (await waitForCondition(
          sid,
          `(() => {
            ${IS_VISIBLE_FN}
            const host = document.querySelector('[data-poe2-l10n="search"]');
            if (!host || !isVis(host)) return false;
            const btns = [...host.querySelectorAll('button[data-flat]')].filter(isVis);
            return btns.length >= 2;
          })()`,
        ))
          ? null
          : 'CoE Shadow DOM 候选浮层不可见或可见横排候选按钮不足 2 枚'
      },
    }),
  )

  const runSelectionBubble = (id, label, bgHex, fgHex, expectDark) =>
    runSurface({
      id,
      label,
      url: `${base}/__vf__/harness-isolated`,
      width: 640,
      height: 360,
      zone: 'C',
      setup: async (sid) => {
        const box = await evalJs(
          sid,
          `(() => {
            const { installSelection } = window.__VF;
            document.body.style.background = '${bgHex}';
            document.body.style.color = '${fgHex}';
            document.body.style.padding = '36px';
            document.body.innerHTML = '<article><p id="sel-p" style="font-size:16px;line-height:1.6">Cast Firestorm with Surefooted Sigil for +60 to maximum Life.</p></article>';
            installSelection(document, window, async () => ({
              status: 'ok',
              text: '施放烈焰风暴并搭配稳步法印，获得 +60 最大生命。',
              segments: [{ kind: 'text', text: '施放烈焰风暴并搭配稳步法印，获得 +60 最大生命。' }],
              cached: false,
            }));
            const r = document.querySelector('#sel-p').getBoundingClientRect();
            return { x1: Math.round(r.left + 6), x2: Math.round(r.left + 260), y: Math.round(r.top + r.height / 2) };
          })()`,
        )
        // 用真实可信 CDP 鼠标拖选触发 pointerup，避免合成事件被 isTrusted 拦截
        await send(
          'Input.dispatchMouseEvent',
          { type: 'mousePressed', x: box.x1, y: box.y, button: 'left', clickCount: 1 },
          sid,
        )
        await send(
          'Input.dispatchMouseEvent',
          { type: 'mouseMoved', x: box.x2, y: box.y, button: 'left', buttons: 1 },
          sid,
        )
        await send(
          'Input.dispatchMouseEvent',
          { type: 'mouseReleased', x: box.x2, y: box.y, button: 'left', clickCount: 1 },
          sid,
        )
        const ok = await waitForCondition(
          sid,
          `Boolean([...document.querySelectorAll('[data-poe2-selection]')].some((h) => h.shadowRoot?.querySelector('[data-action="translate"]')))`,
          2500,
        )
        if (!ok) return '划词后未弹出可翻译划词气泡 ([data-action="translate"])'
        const hasDark = await evalJs(
          sid,
          `[...document.querySelectorAll('[data-poe2-selection]')].find((h) => h.shadowRoot?.querySelector('[data-action="translate"]'))?.hasAttribute('data-dark')`,
        )
        return Boolean(hasDark) === expectDark
          ? null
          : `划词气泡明暗主题错误: 期望 data-dark=${expectDark}，实际=${hasDark}`
      },
    })

  results.push(
    await runSelectionBubble(
      'ext-selection-light-640',
      '扩展 · 浅色宿主页划词气泡（640px）',
      '#ffffff',
      '#1d1d1f',
      false,
    ),
  )
  results.push(
    await runSelectionBubble(
      'ext-selection-dark-640',
      '扩展 · 深色宿主页划词气泡（640px）',
      '#141312',
      '#e7decb',
      true,
    ),
  )

  // 5. 原型图存在时生成左右并排对比图
  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: ROOT,
    encoding: 'utf8',
  }).trim()
  const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
    cwd: ROOT,
    encoding: 'utf8',
  }).trim()
  const dirtyCount = execFileSync('git', ['status', '--porcelain'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean).length
  const hashFile = async (fp) =>
    existsSync(fp)
      ? createHash('sha256')
          .update(await readFile(fp))
          .digest('hex')
          .slice(0, 12)
      : 'missing'
  const buildDigests = {
    siteHomeHtml: await hashFile(path.join(SITE_DIST, 'index.html')),
    siteBuildHtml: await hashFile(path.join(SITE_DIST, 'build/index.html')),
    siteExtHtml: await hashFile(path.join(SITE_DIST, 'extension/index.html')),
    siteCraftHtml: await hashFile(path.join(SITE_DIST, 'craft/index.html')),
    extManifest: await hashFile(path.join(EXT_DIST, 'manifest.json')),
    extPopupHtml: await hashFile(path.join(EXT_DIST, 'popup.html')),
  }
  const siteDistMtime = statSync(path.join(SITE_DIST, 'index.html')).mtime.toISOString()
  const extDistMtime = statSync(path.join(EXT_DIST, 'manifest.json')).mtime.toISOString()

  const compares = []
  if (existsSync(path.join(DEMO_SHOTS, 'v45-01b-home-full.png'))) {
    await buildSideBySide(
      'compare-home.png',
      `首页原型 vs 生产并排对照（${branch}@${commit}${dirtyCount ? `+${dirtyCount}dirty` : ''}）`,
      `${base}/__demo__/v45-01b-home-full.png`,
      'v45-01b-home-full.png',
      `${base}/__out__/site-home-1280.png`,
      'site-home-1280.png',
    )
    compares.push('compare-home.png')
  }
  if (existsSync(path.join(DEMO_SHOTS, 'v45-03-build-paperdoll.png'))) {
    await buildSideBySide(
      'compare-build-default.png',
      `构筑页原型 vs 生产导入默认态对照（${branch}@${commit}${dirtyCount ? `+${dirtyCount}dirty` : ''}）`,
      `${base}/__demo__/v45-03-build-paperdoll.png`,
      'v45-03-build-paperdoll.png',
      `${base}/__out__/site-build-imported-1280.png`,
      'site-build-imported-1280.png',
    )
    await buildSideBySide(
      'compare-build-paperdoll.png',
      `构筑页原型 vs 生产角色配装盘对照（${branch}@${commit}${dirtyCount ? `+${dirtyCount}dirty` : ''}）`,
      `${base}/__demo__/v45-03-build-paperdoll.png`,
      'v45-03-build-paperdoll.png',
      `${base}/__out__/site-build-paperdoll-1280.png`,
      'site-build-paperdoll-1280.png',
    )
    compares.push('compare-build-default.png', 'compare-build-paperdoll.png')
  }

  // 5b. 网站独占 VFX 运行时、层叠次序、减动效、强制色与 Roll 保真校验（B1/B8/B9/A2）
  async function runVfxRuntimeAudit() {
    const failures = []
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    await send('Page.enable', {}, sessionId)
    await send('Runtime.enable', {}, sessionId)
    await send(
      'Emulation.setDeviceMetricsOverride',
      { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false },
      sessionId,
    )
    await send('Page.navigate', { url: `${base}/` }, sessionId)
    await delay(150)
    await waitForCondition(
      sessionId,
      'location.href !== "about:blank" && document.readyState === "complete" && Boolean(document.querySelector(".pt-relic"))',
      6000,
    )
    await delay(300)

    const normalSnap = await evalJs(
      sessionId,
      `(async () => {
        const host = document.getElementById('poe2-vfx-host');
        const canvas = document.querySelector('canvas.vfx-embers');
        const h1 = document.querySelector('h1');
        const hostRect = host?.getBoundingClientRect();
        const embers = host ? [...host.querySelectorAll('.vfx-ember')] : [];
        const emberRunningAnims = embers.reduce(
          (count, el) =>
            count + el.getAnimations().filter((a) => a.playState === 'running').length,
          0,
        );
        let titleAboveHost = false;
        if (host && h1) {
          const prevPe = host.style.pointerEvents;
          host.style.pointerEvents = 'auto';
          const r = h1.getBoundingClientRect();
          const stack = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          host.style.pointerEvents = prevPe;
          const idxH1 = stack.findIndex((el) => el === h1 || h1.contains(el));
          const idxHost = stack.findIndex((el) => el === host);
          titleAboveHost = idxH1 >= 0 && (idxHost === -1 || idxH1 < idxHost);
        }
        const idleTorchDiscs = document.querySelectorAll('.vfx-torch-disc').length;
        // 实测悬停火炬按需单例挂载与遮挡区卸载
        const altar = document.querySelector('[data-vfx-torch]');
        const opaque = altar?.querySelector('[data-vfx-torch-opaque]');
        let hoveredTorchDiscs = -1;
        let hoveredTorchActive = false;
        let opaqueTorchDiscs = -1;
        if (altar) {
          const ar = altar.getBoundingClientRect();
          altar.dispatchEvent(
            new PointerEvent('pointermove', {
              bubbles: true,
              pointerType: 'mouse',
              clientX: ar.left + 8,
              clientY: ar.top + 8,
            }),
          );
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          hoveredTorchDiscs = document.querySelectorAll('.vfx-torch-disc').length;
          hoveredTorchActive = Boolean(window.__POE2_VFX__?.torchActive);
          if (opaque) {
            const or = opaque.getBoundingClientRect();
            opaque.dispatchEvent(
              new PointerEvent('pointermove', {
                bubbles: true,
                pointerType: 'mouse',
                clientX: or.left + 12,
                clientY: or.top + 12,
              }),
            );
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            opaqueTorchDiscs = document.querySelectorAll('.vfx-torch-disc').length;
          }
          document.documentElement.dispatchEvent(new PointerEvent('pointerleave'));
        }
        return {
          hostIsBodyFirst: document.body.firstElementChild === host,
          hasCanvas: Boolean(canvas),
          hostCssH: Math.round(hostRect?.height ?? 0),
          hostZIndex: host ? getComputedStyle(host).zIndex : 'missing',
          titleAboveHost,
          fineHover: matchMedia('(hover: hover) and (pointer: fine)').matches,
          emberCount: embers.length,
          emberRunningAnims,
          idleTorchDiscs,
          hoveredTorchDiscs,
          hoveredTorchActive,
          opaqueTorchDiscs,
          telemetry: { ...(window.__POE2_VFX__ ?? {}) },
        };
      })()`,
    )

    if (!normalSnap.hostIsBodyFirst) failures.push('VFX host 未挂载在 document.body 首位')
    if (normalSnap.hasCanvas) failures.push('仍残留旧全屏 2D Canvas 余烬节点')
    if (normalSnap.hostCssH !== 320) {
      failures.push(`顶带氛围宿主高度异常（应为 320px）: ${normalSnap.hostCssH}`)
    }
    if (normalSnap.hostZIndex !== '0') {
      failures.push(`氛围宿主 z-index 异常（应为 0）: ${normalSnap.hostZIndex}`)
    }
    if (!normalSnap.titleAboveHost) failures.push('VFX 宿主层叠顺序遮挡首页主标题')
    if (!normalSnap.fineHover) failures.push('无头环境未开启精细可悬停指针仿真')
    if (normalSnap.telemetry.activeLoops !== 0) {
      failures.push(`存在非法常驻 rAF 循环: ${JSON.stringify(normalSnap.telemetry)}`)
    }
    if (normalSnap.idleTorchDiscs !== 0) {
      failures.push(`悬停前不应存在常驻火炬光盘 GPU 层，实际: ${normalSnap.idleTorchDiscs}`)
    }
    if (normalSnap.hoveredTorchDiscs !== 1 || !normalSnap.hoveredTorchActive) {
      failures.push(
        `悬停火炬未按需挂载单例光盘: discs=${normalSnap.hoveredTorchDiscs}, active=${normalSnap.hoveredTorchActive}`,
      )
    }
    if (normalSnap.opaqueTorchDiscs !== 0) {
      failures.push(`进入不透光遮挡区未卸载火炬光盘: ${normalSnap.opaqueTorchDiscs}`)
    }
    if (normalSnap.telemetry.softwareGpu) {
      if (normalSnap.emberCount !== 0 || normalSnap.telemetry.running) {
        failures.push(
          `软件渲染态未静态降级余烬: count=${normalSnap.emberCount}, telemetry=${JSON.stringify(normalSnap.telemetry)}`,
        )
      }
    } else if (
      normalSnap.emberCount < 8 ||
      normalSnap.emberCount > 12 ||
      normalSnap.emberRunningAnims !== normalSnap.emberCount ||
      !normalSnap.telemetry.running
    ) {
      failures.push(
        `硬件桌面态顶带纯 CSS 余烬异常: count=${normalSnap.emberCount}, anims=${normalSnap.emberRunningAnims}, telemetry=${JSON.stringify(normalSnap.telemetry)}`,
      )
    }

    // 2) prefers-reduced-motion: reduce 必须零微尘、零运行动画且保留 Roll 条真实比例
    await send(
      'Emulation.setEmulatedMedia',
      { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] },
      sessionId,
    )
    await waitForCondition(sessionId, 'window.__POE2_VFX__?.running === false', 1200)
    const reducedSnap = await evalJs(
      sessionId,
      `(() => {
        const fills = [...document.querySelectorAll('.altar-roll')].map((row) => {
          const pctText = row.querySelector('.altar-roll__pct')?.textContent ?? '';
          const track = row.querySelector('.altar-roll__track')?.getBoundingClientRect();
          const fill = row.querySelector('.altar-roll__fill')?.getBoundingClientRect();
          return {
            pct: Number.parseInt(pctText, 10),
            ratio: track && track.width > 0 && fill ? Number((fill.width / track.width).toFixed(3)) : null,
          };
        }).filter((x) => Number.isFinite(x.pct) && x.ratio !== null);
        return {
          telemetry: { ...(window.__POE2_VFX__ ?? {}) },
          emberCount: document.querySelectorAll('.vfx-ember').length,
          runningAnims: document.getAnimations({ subtree: true }).length,
          fills,
        };
      })()`,
    )
    if (
      reducedSnap.telemetry.activeLoops !== 0 ||
      reducedSnap.telemetry.running ||
      reducedSnap.emberCount !== 0
    ) {
      failures.push(
        `减动效态未停帧卸载余烬: ${JSON.stringify(reducedSnap.telemetry)}, embers=${reducedSnap.emberCount}`,
      )
    }
    if (reducedSnap.runningAnims !== 0) {
      failures.push(`减动效态仍残留活跃 CSS 动画: ${reducedSnap.runningAnims}`)
    }
    for (const item of reducedSnap.fills) {
      if (Math.abs(item.ratio - item.pct / 100) > 0.03) {
        failures.push(`减动效态 Roll 条比例失真: ${item.pct}% 实测 ${item.ratio}`)
      }
    }

    // 3) 恢复正常态，再测 forced-colors: active 彻底隐藏宿主与零运行动画
    await send('Emulation.setEmulatedMedia', { features: [] }, sessionId)
    await waitForCondition(sessionId, 'window.__POE2_VFX__?.reducedMotion === false', 1200)
    const restoredSnap = await evalJs(
      sessionId,
      `(() => ({
        activeLoops: window.__POE2_VFX__?.activeLoops ?? -1,
        running: Boolean(window.__POE2_VFX__?.running),
        softwareGpu: Boolean(window.__POE2_VFX__?.softwareGpu),
        emberCount: document.querySelectorAll('.vfx-ember').length,
      }))()`,
    )
    if (restoredSnap.activeLoops !== 0) {
      failures.push(`恢复正常态出现非法 rAF 循环: ${JSON.stringify(restoredSnap)}`)
    }
    if (!restoredSnap.softwareGpu && (restoredSnap.emberCount < 8 || !restoredSnap.running)) {
      failures.push(`硬件态恢复后未重建顶带微尘: ${JSON.stringify(restoredSnap)}`)
    }

    await send(
      'Emulation.setEmulatedMedia',
      { features: [{ name: 'forced-colors', value: 'active' }] },
      sessionId,
    )
    await waitForCondition(sessionId, 'window.__POE2_VFX__?.forcedColors === true', 1200)
    const forcedSnap = await evalJs(
      sessionId,
      `(() => {
        const host = document.getElementById('poe2-vfx-host');
        return {
          hostDisplay: host ? getComputedStyle(host).display : 'missing',
          activeLoops: window.__POE2_VFX__?.activeLoops ?? -1,
          emberCount: document.querySelectorAll('.vfx-ember').length,
        };
      })()`,
    )
    if (
      forcedSnap.hostDisplay !== 'none' ||
      forcedSnap.activeLoops !== 0 ||
      forcedSnap.emberCount !== 0
    ) {
      failures.push(`强制色态未隐藏 VFX 宿主或未清微尘: ${JSON.stringify(forcedSnap)}`)
    }

    await send('Target.closeTarget', { targetId })
    return {
      ok: failures.length === 0,
      failures,
      normalSnap,
      reducedSnap,
      restoredSnap,
      forcedSnap,
    }
  }

  const vfxRuntime = await runVfxRuntimeAudit()

  // 5c. 真实 Chromium 焦点环归属防回归巡检（防双框穿刺、防滚动容器裁切、防亮金双框重影、防沿用选中槽丢焦点）
  async function runFocusRingAudit() {
    const failures = []
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    await send('Page.enable', {}, sessionId)
    await send('Runtime.enable', {}, sessionId)
    await send(
      'Emulation.setDeviceMetricsOverride',
      { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false },
      sessionId,
    )

    const tabOnce = async () => {
      await send(
        'Input.dispatchKeyEvent',
        { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
        sessionId,
      )
      await send(
        'Input.dispatchKeyEvent',
        { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
        sessionId,
      )
    }

    const inspectFocused = () =>
      evalJs(
        sessionId,
        `(() => {
          const el = document.activeElement;
          if (!el || el === document.body || el === document.documentElement) return null;
          const desc = (n) =>
            n.tagName.toLowerCase() +
            (n.id ? '#' + n.id : '') +
            (typeof n.className === 'string' && n.className.trim()
              ? '.' + n.className.trim().split(/\\s+/).join('.')
              : '');
          const isHidden = (n) => {
            const s = getComputedStyle(n);
            return (
              (s.clipPath && s.clipPath.includes('50%')) ||
              (parseFloat(s.width) <= 2 && parseFloat(s.height) <= 2 && s.overflow === 'hidden')
            );
          };
          const outlined = [];
          let cur = el;
          while (cur && cur.nodeType === 1) {
            const cs = getComputedStyle(cur);
            const ow = parseFloat(cs.outlineWidth) || 0;
            if (cs.outlineStyle !== 'none' && ow > 0 && !isHidden(cur)) {
              const rect = cur.getBoundingClientRect();
              const off = parseFloat(cs.outlineOffset) || 0;
              let clippedBy = null;
              let p = cur.parentElement;
              const pad = Math.max(0, off + ow);
              while (p && p !== document.documentElement) {
                const ps = getComputedStyle(p);
                const ovX = ps.overflowX;
                const ovY = ps.overflowY;
                if (
                  ['hidden', 'clip', 'auto', 'scroll'].includes(ovX) ||
                  ['hidden', 'clip', 'auto', 'scroll'].includes(ovY)
                ) {
                  const pr = p.getBoundingClientRect();
                  const clipX =
                    ['hidden', 'clip', 'auto', 'scroll'].includes(ovX) &&
                    (rect.left - pad < pr.left - 0.5 || rect.right + pad > pr.right + 0.5);
                  const clipY =
                    ['hidden', 'clip', 'auto', 'scroll'].includes(ovY) &&
                    (rect.top - pad < pr.top - 0.5 || rect.bottom + pad > pr.bottom + 0.5);
                  if (clipX || clipY) {
                    clippedBy = desc(p);
                    break;
                  }
                }
                p = p.parentElement;
              }
              const sameGoldBorder =
                off > 0 &&
                cs.borderTopStyle !== 'none' &&
                parseFloat(cs.borderTopWidth) > 0 &&
                cs.borderTopColor === cs.outlineColor;
              outlined.push({ node: desc(cur), clippedBy, sameGoldBorder });
            }
            cur = cur.parentElement;
          }
          return {
            active: desc(el),
            focusVisible: el.matches(':focus-visible'),
            hiddenSelf: isHidden(el),
            outlined,
          };
        })()`,
      )

    // 1) 首页全 Tab 巡检（含 CoE 搜索复合框与滚动候选按钮）
    await send('Page.navigate', { url: `${base}/` }, sessionId)
    await waitForCondition(
      sessionId,
      'document.readyState === "complete" && Boolean(document.querySelector(".coe-live__input"))',
      6000,
    )
    let sawSearchHost = false
    for (let i = 0; i < 65; i += 1) {
      await tabOnce()
      const snap = await inspectFocused()
      if (!snap) continue
      if (snap.active.includes('coe-live__input')) {
        sawSearchHost =
          snap.outlined.length === 1 && snap.outlined[0].node.includes('coe-live__input-wrap')
      }
      if (snap.outlined.length > 1) {
        failures.push(
          `首页出现双重聚焦框: ${snap.active} -> ${snap.outlined.map((o) => o.node).join(' + ')}`,
        )
      }
      for (const o of snap.outlined) {
        if (o.clippedBy) failures.push(`首页聚焦框被裁切: ${snap.active} 被 ${o.clippedBy} 裁切`)
        if (o.sameGoldBorder) failures.push(`首页聚焦框出现同色亮金双框重影: ${o.node}`)
      }
    }
    if (!sawSearchHost) {
      failures.push('首页搜索框未通过唯一外层 .coe-live__input-wrap 代理聚焦环')
    }

    // 2) 构筑页：导入示例构筑并选中一个沿用槽位，键盘重聚焦验证不丢聚焦环
    await send('Page.navigate', { url: `${base}/build/` }, sessionId)
    await waitForCondition(
      sessionId,
      'document.readyState === "complete" && [...document.querySelectorAll("button")].some(b => b.textContent?.includes("示例构筑"))',
      6000,
    )
    await evalJs(
      sessionId,
      `[...document.querySelectorAll("button")].find(b => b.textContent?.includes("示例构筑"))?.click()`,
    )
    await waitForCondition(
      sessionId,
      'Boolean(document.querySelector(".pd-slot.is-inherited"))',
      6000,
    )
    await evalJs(sessionId, `document.querySelector(".pd-slot.is-inherited")?.click()`)
    await waitForCondition(
      sessionId,
      'Boolean(document.querySelector(".pd-slot.is-inherited.is-selected"))',
      3000,
    )
    // 先把 DOM 焦点放到该沿用且已选中槽位，再 Shift+Tab -> Tab 触发真实键盘 :focus-visible
    await evalJs(sessionId, `document.querySelector(".pd-slot.is-inherited.is-selected")?.focus()`)
    await delay(80)
    await send(
      'Input.dispatchKeyEvent',
      { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 },
      sessionId,
    )
    await send(
      'Input.dispatchKeyEvent',
      { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 },
      sessionId,
    )
    await tabOnce()
    const inheritedSlotSnap = await inspectFocused()
    if (
      !inheritedSlotSnap?.active.includes('is-inherited') ||
      !inheritedSlotSnap.active.includes('is-selected') ||
      inheritedSlotSnap.outlined.length !== 1
    ) {
      failures.push(`沿用选中配装槽键盘聚焦环异常: ${JSON.stringify(inheritedSlotSnap)}`)
    }

    // 3) CoE 滚动候选浮层（l1.css）：选中候选聚焦环须内缩（outline-offset <= -1），防被滚动容器裁切
    await send('Page.navigate', { url: `${base}/__vf__/harness-isolated` }, sessionId)
    await waitForCondition(
      sessionId,
      'document.readyState === "complete" && Boolean(window.__VF?.attachSearch)',
      6000,
    )
    await evalJs(
      sessionId,
      `(() => {
        const { createLexicon, attachSearch } = window.__VF;
        document.body.style.padding = '32px';
        document.body.innerHTML = '<main><div id="searchInput"><input id="coe-scroll-in" style="width:280px;padding:6px" /></div></main>';
        const lex = createLexicon([
          { id: 'c1', en: 'Lightning Resistance', zh: '闪电抗性', domain: 'stat', source: 't', version: 't' },
          { id: 'c2', en: 'Lightning Damage', zh: '闪电伤害', domain: 'stat', source: 't', version: 't' },
          { id: 'c3', en: 'Lightning Penetration', zh: '闪电穿透', domain: 'stat', source: 't', version: 't' },
          { id: 'c4', en: 'Lightning Exposure', zh: '闪电曝露', domain: 'stat', source: 't', version: 't' },
          { id: 'c5', en: 'Added Lightning Damage', zh: '附加闪电伤害', domain: 'stat', source: 't', version: 't' },
          { id: 'c6', en: 'Lightning Skill Level', zh: '闪电技能等级', domain: 'stat', source: 't', version: 't' },
          { id: 'c7', en: 'Maximum Lightning Resistance', zh: '最大闪电抗性', domain: 'stat', source: 't', version: 't' },
        ]);
        attachSearch(document, lex);
        const inp = document.querySelector('#coe-scroll-in');
        inp.focus();
        inp.value = '闪电';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      })()`,
    )
    await waitForCondition(
      sessionId,
      'document.querySelectorAll(\'[data-poe2-l10n="search"] button\').length >= 5',
      4000,
    )
    await send(
      'Input.dispatchKeyEvent',
      { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 },
      sessionId,
    )
    await send(
      'Input.dispatchKeyEvent',
      { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 },
      sessionId,
    )
    await waitForCondition(
      sessionId,
      'Boolean(document.activeElement && document.activeElement.tagName === "BUTTON" && document.querySelector(\'[data-poe2-l10n="search"]\')?.contains(document.activeElement))',
      2000,
    )
    const coeScrollSnap = await evalJs(
      sessionId,
      `(() => {
        const host = document.querySelector('[data-poe2-l10n="search"]');
        const sel = document.activeElement;
        if (!host || !sel || !host.contains(sel)) return null;
        const cs = getComputedStyle(sel);
        const hr = host.getBoundingClientRect();
        const sr = sel.getBoundingClientRect();
        const ow = parseFloat(cs.outlineWidth) || 0;
        const off = parseFloat(cs.outlineOffset) || 0;
        const pad = Math.max(0, off + ow);
        const clipped =
          sr.left - pad < hr.left - 0.5 ||
          sr.right + pad > hr.right + 0.5 ||
          sr.top - pad < hr.top - 0.5 ||
          sr.bottom + pad > hr.bottom + 0.5;
        return {
          focusVisible: sel.matches(':focus-visible'),
          outlineStyle: cs.outlineStyle,
          outlineWidth: ow,
          outlineOffset: off,
          height: Math.round(sr.height),
          clipped,
        };
      })()`,
    )
    if (
      !coeScrollSnap ||
      coeScrollSnap.outlineStyle === 'none' ||
      coeScrollSnap.outlineWidth < 2 ||
      coeScrollSnap.outlineOffset > -1 ||
      coeScrollSnap.clipped
    ) {
      failures.push(`CoE 滚动候选聚焦环未内缩或被裁切: ${JSON.stringify(coeScrollSnap)}`)
    }

    await send('Target.closeTarget', { targetId })
    return { ok: failures.length === 0, failures, sawSearchHost, inheritedSlotSnap, coeScrollSnap }
  }

  const focusRingAudit = await runFocusRingAudit()

  // 6. 输出结构化 JSON 与可读 Markdown 报告（附产物来源与脏工作区指纹）
  const summary = {
    branch,
    commit,
    dirtyCount,
    siteDistMtime,
    extDistMtime,
    buildDigests,
    chromiumBin: path.basename(CHROME),
    outDir: OUT_DIR,
    compares,
    vfxRuntime,
    focusRingAudit,
    totals: {
      surfaces: results.length,
      assertionFailures:
        results.reduce((s, r) => s + r.assertionFailures.length, 0) +
        vfxRuntime.failures.length +
        focusRingAudit.failures.length,
      nativeSelects: results.reduce((s, r) => s + r.nativeSelects.length, 0),
      crampedTextareas: results.reduce((s, r) => s + r.crampedTextareas.length, 0),
      rowBaselineDrifts: results.reduce((s, r) => s + r.rowBaselineDrifts.length, 0),
      flatButtons: results.reduce((s, r) => s + r.flatButtonCount, 0),
      flatCards: results.reduce((s, r) => s + r.flatCardCount, 0),
      overflowSurfaces: results.filter((r) => r.overflowPx > 0).length,
      brokenAriaRefs: results.reduce((s, r) => s + r.brokenRefs.length, 0),
      unnamedInteractive: results.reduce((s, r) => s + r.unnamedInteractiveCount, 0),
      sub115Texts: results.reduce((s, r) => s + r.sub115TextCount, 0),
      overlapIssues: results.reduce((s, r) => s + r.overlapIssueCount, 0),
      ctaProportionIssues: results.reduce((s, r) => s + r.ctaProportionIssues.length, 0),
    },
    results,
  }
  await writeFile(path.join(OUT_DIR, 'report.json'), JSON.stringify(summary, null, 2), 'utf8')

  const mdRows = results.map(
    (r) =>
      `| ${r.label} | ${r.assertionFailures.length} | ${r.nativeSelects.length} | ${r.crampedTextareas.length} | ${r.rowBaselineDrifts.length} | ${r.flatButtonCount}/${r.totalSolidButtons} | ${r.flatCardCount}/${r.totalSolidCards} | ${r.overflowPx}px | ${r.brokenRefs.length} | ${r.unnamedInteractiveCount} | ${r.sub115TextCount} | ${r.overlapIssueCount} | ${r.ctaProportionIssues.length} |`,
  )
  const details = []
  for (const r of results) {
    const flags = []
    if (r.assertionFailures.length)
      flags.push(`状态/视口断言失败: ${JSON.stringify(r.assertionFailures)}`)
    if (r.nativeSelects.length) flags.push(`裸 select: ${JSON.stringify(r.nativeSelects)}`)
    if (r.crampedTextareas.length)
      flags.push(`窄 textarea(<260px): ${JSON.stringify(r.crampedTextareas)}`)
    if (r.rowBaselineDrifts.length)
      flags.push(`同行基线漂移(>4px): ${JSON.stringify(r.rowBaselineDrifts)}`)
    if (r.flatButtonCount)
      flags.push(`纯平无光影按钮(${r.flatButtonCount}): ${JSON.stringify(r.flatButtonSamples)}`)
    if (r.flatCardCount)
      flags.push(`纯平卡片容器(${r.flatCardCount}): ${JSON.stringify(r.flatCardSamples)}`)
    if (r.brokenRefs.length) flags.push(`ARIA IDREF 断链: ${JSON.stringify(r.brokenRefs)}`)
    if (r.overflowPx > 0) flags.push(`水平溢出: ${r.overflowPx}px`)
    if (r.sub115TextCount)
      flags.push(`过小字号(<11.5px, ${r.sub115TextCount}): ${JSON.stringify(r.sub115TextSamples)}`)
    if (r.overlapIssueCount)
      flags.push(`重叠/截断(${r.overlapIssueCount}): ${JSON.stringify(r.overlapIssues)}`)
    if (r.ctaProportionIssues.length)
      flags.push(`主 CTA 比例异常: ${JSON.stringify(r.ctaProportionIssues)}`)
    if (flags.length)
      details.push(`- **${r.label}**（\`${r.screenshot}\`）：\n  - ${flags.join('\n  - ')}`)
  }
  const md = `# 视觉保真防穿帮自动审计报告（\`${branch}@${commit}\`${dirtyCount ? ` · 工作区 ${dirtyCount} 处未提交改动` : ''}）

- **构建溯源**：网站 \`apps/site/dist\`（${siteDistMtime}，home=\`${buildDigests.siteHomeHtml}\` / build=\`${buildDigests.siteBuildHtml}\` / ext=\`${buildDigests.siteExtHtml}\` / craft=\`${buildDigests.siteCraftHtml}\`）· 扩展 \`apps/poe2-extension/dist\`（${extDistMtime}，manifest=\`${buildDigests.extManifest}\` / popup=\`${buildDigests.extPopupHtml}\`）· 侧栏/划词沙盒即时由当前源码编译
- **对比拼图**：${compares.length ? compares.map((c) => `\`${c}\``).join('、') : '无'}
- **告警汇总**：状态断言失败 **${summary.totals.assertionFailures}** · 裸 \`<select>\` **${summary.totals.nativeSelects}** · 窄 \`<textarea>\` **${summary.totals.crampedTextareas}** · 基线错位 **${summary.totals.rowBaselineDrifts}** · 纯平按钮 **${summary.totals.flatButtons}** · 纯平卡片 **${summary.totals.flatCards}** · 溢出页面 **${summary.totals.overflowSurfaces}** · ARIA 断链 **${summary.totals.brokenAriaRefs}** · 未命名控件 **${summary.totals.unnamedInteractive}** · 过小字号 **${summary.totals.sub115Texts}** · 重叠/截断 **${summary.totals.overlapIssues}** · CTA 比例异常 **${summary.totals.ctaProportionIssues}**

| 被测表面 | 断言失败 | 裸 select | 窄 textarea | 基线错位 | 纯平按钮 | 纯平卡片 | 水平溢出 | ARIA 断链 | 未命名控件 | <11.5px | 重叠/截断 | CTA 比例 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
${mdRows.join('\n')}

## 网站 VFX 运行时与退化门禁

${vfxRuntime.ok ? `- 通过：正常桌面态单循环余烬运行（activeLoops=${vfxRuntime.normalSnap.telemetry.activeLoops}，240ms 推进 ${vfxRuntime.normalSnap.frameDelta} 帧，Canvas ${vfxRuntime.normalSnap.canvasCssW}×${vfxRuntime.normalSnap.canvasCssH} 严格位于主标题之后）；减动效态彻底停帧（activeLoops=0，CSS 动画 0，Roll 条比例保真）；恢复后维持单循环；强制色态 \`.vfx-atmosphere\` \`display: none\`。` : `- **失败**：\n  - ${vfxRuntime.failures.join('\n  - ')}`}

## 检出明细

${details.length ? details.join('\n') : '（全部视觉保真防穿帮门禁清零！）'}
`
  await writeFile(path.join(OUT_DIR, 'REPORT.md'), md, 'utf8')
  console.log(JSON.stringify(summary.totals, null, 2))

  const blocking =
    summary.totals.assertionFailures +
    summary.totals.nativeSelects +
    summary.totals.crampedTextareas +
    summary.totals.rowBaselineDrifts +
    summary.totals.flatButtons +
    summary.totals.flatCards +
    summary.totals.overflowSurfaces +
    summary.totals.brokenAriaRefs +
    summary.totals.unnamedInteractive +
    summary.totals.sub115Texts +
    summary.totals.overlapIssues +
    summary.totals.ctaProportionIssues
  if (STRICT && blocking > 0) {
    process.exitCode = 1
  }
} finally {
  ws.close()
  await cleanup()
}
