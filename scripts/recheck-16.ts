// 16 条历史开发回归小样的 guide-v9 极小新账本复测脚本。
// 默认仅执行离线 --dry-run 预检；必须显式传入 --live 且设置 DEEPSEEK_API_KEY 才会发起真实请求。
// 硬上限：最多 6 次请求、累计输入+输出（缺 usage 按保守上界计）不超过 30,000 tokens、零自动重试、不读取封存盲测集。
import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { redact, streamChat } from '../apps/poe2-extension/src/guide/engines/openai'
import {
  DEEPSEEK,
  estimateTokens,
  REQUEST_PARAMS,
} from '../apps/poe2-extension/src/guide/engines/presets'
import {
  acceptTranslation,
  buildMessages,
  CHECK_VERSION,
  type ChatMessage,
  chunkBlocks,
  createMatcher,
  createTagSplitter,
  type GuideBlock,
  type GuideDictionary,
  type Issue,
  PROMPT_VERSION,
  type PreparedBlock,
  prepareGuideBlocks,
  sendable,
} from '../packages/guide-core/src/index'
import { createGameLexicon, type Term } from '../packages/l10n-core/src/index'

const execFileAsync = promisify(execFile)

export const MAX_REQUESTS = 6
export const MAX_TOKENS = 30_000
export const DEFAULT_OUTPUT_TOKENS = 2048

const DEFAULT_CASES_PATH =
  'docs/superpowers/validation/2026-11-14-current-baseline/semantic-development-16.json'
const DEFAULT_ARCHIVE_PATH =
  'docs/superpowers/worktree-archive/2026-10-22-merge-main/translation-bridge.tar.gz'
const ARCHIVE_DEV_MEMBER =
  'docs/superpowers/research/2026-10-20-translation-bridge/development.json'
const DEFAULT_OUT_DIR = 'docs/superpowers/validation/2026-12-03-guide-v9-recheck16'

export interface RecheckCase {
  doc: string
  id: string
  kind?: GuideBlock['kind']
  source_text: string
  source_text_sha256_utf8: string
  initial_severity?: { baseline?: string | null; candidate?: string | null }
  independent_review_severity?: { baseline?: string | null; candidate?: string | null }
  manual_review_focus: string
}

export interface RecheckJob {
  key: string
  document: string
  ids: string[]
  targets: PreparedBlock[]
  messages: ChatMessage[]
  maxTokens: number
  upperTokens: number
}

export interface RecheckPlan {
  schema: 1
  promptVersion: string
  checkVersion: string
  model: string
  caseCount: number
  usedArchiveContext: boolean
  jobs: RecheckJob[]
  totalUpperTokens: number
}

export interface LedgerEntry {
  key: string
  document: string
  ids: string[]
  upperTokens: number
  chargedTokens: number
  status: 'reserved' | 'complete' | 'failed'
  usage: { prompt: number; completion: number } | null
  error?: string
  at: string
}

export interface RecheckLedger {
  schema: 1
  maxRequests: number
  maxTokens: number
  promptVersion: string
  checkVersion: string
  model: string
  halted: boolean
  haltReason?: string
  entries: LedgerEntry[]
}

export interface RecheckRow {
  doc: string
  id: string
  source: string
  focus: string
  oldCandidateSeverity: string | null
  accepted: boolean
  text: string | null
  rejectReason?: string
  issues: Issue[]
  finishReason: string | null
}

export interface TransportResponse {
  raw: string
  finishReason: string | null
  usage: { prompt: number; completion: number } | null
}

export type Transport = (job: RecheckJob) => Promise<TransportResponse>

interface ArchivedDoc {
  name: string
  blocks: GuideBlock[]
}

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')

/** 保守估算单次请求的输入+输出 token 上界（用于先预留后按实耗结算）。 */
export function estimateJobUpperTokens(
  messages: readonly ChatMessage[],
  maxTokens: number,
): number {
  const promptChars = messages.reduce((sum, m) => sum + estimateTokens(m.content), 0)
  // 留出 1.35 倍安全系数 + 256 协议余量，避免中英混排低估。
  return Math.ceil(promptChars * 1.35) + 256 + maxTokens
}

/** 校验并生成 16 条小样的分组请求计划；超出次数或 token 上限立即拒绝。 */
export async function buildRecheck16Plan(opts: {
  cases: readonly RecheckCase[]
  dict: GuideDictionary
  stats: { hash: string; ruleVersion: string; terms: Term[] }
  archivedDocs?: readonly ArchivedDoc[]
  maxRequests?: number
  maxTokens?: number
  outputTokensCap?: number
  delimiterFactory?: () => string
}): Promise<RecheckPlan> {
  const maxRequests = opts.maxRequests ?? MAX_REQUESTS
  const maxTokens = opts.maxTokens ?? MAX_TOKENS
  const outputCap = opts.outputTokensCap ?? DEFAULT_OUTPUT_TOKENS
  const nextDelimiter = opts.delimiterFactory ?? (() => randomBytes(8).toString('hex'))

  const seenIds = new Set<string>()
  for (const item of opts.cases) {
    if (!item.id || seenIds.has(item.id)) throw new Error(`样本 ID 无效或重复：${item.id}`)
    seenIds.add(item.id)
    const actualSha = sha256(item.source_text)
    if (actualSha !== item.source_text_sha256_utf8) {
      throw new Error(`样本 ${item.id} 原文 SHA-256 校验不通过`)
    }
  }

  const archivedByName = new Map((opts.archivedDocs ?? []).map((d) => [d.name, d]))
  const byDoc = new Map<string, RecheckCase[]>()
  for (const item of opts.cases) {
    const list = byDoc.get(item.doc) ?? []
    list.push(item)
    byDoc.set(item.doc, list)
  }

  const matcher = createMatcher(opts.dict)
  const lexicon = createGameLexicon(opts.stats.terms)
  const jobs: RecheckJob[] = []
  let usedArchiveContext = false

  for (const [docName, docCases] of byDoc) {
    const wantedIds = new Set(docCases.map((c) => c.id))
    const archived = archivedByName.get(docName)
    let blocks: GuideBlock[]
    if (archived) {
      // 核对归档文档中的目标块与 16 条清单逐字节一致，再保留原文档结构与实体标记构造语境。
      const byId = new Map(archived.blocks.map((b) => [b.id, b]))
      for (const item of docCases) {
        const hit = byId.get(item.id)
        if (!hit || sha256(hit.text) !== item.source_text_sha256_utf8) {
          throw new Error(`归档文档 ${docName} 缺少或篡改了样本 ${item.id}`)
        }
      }
      blocks = archived.blocks
      usedArchiveContext = true
    } else {
      blocks = docCases.map((c) => ({
        id: c.id,
        kind: c.kind ?? 'paragraph',
        text: c.source_text,
      }))
    }

    const prepared = await prepareGuideBlocks(blocks, matcher, {
      hash: opts.stats.hash,
      ruleVersion: opts.stats.ruleVersion,
      resolve: lexicon.resolveStat,
    })
    const targets = prepared.filter((b) => wantedIds.has(b.id) && sendable(b))
    for (const chunk of chunkBlocks(targets)) {
      const messages = buildMessages(chunk, nextDelimiter())
      const chunkMaxTokens = Math.min(
        REQUEST_PARAMS.max_tokens,
        Math.max(512, Math.min(outputCap, chunk.length * 400)),
      )
      const upperTokens = estimateJobUpperTokens(messages, chunkMaxTokens)
      const ids = chunk.map((b) => b.id)
      const key = sha256(JSON.stringify([PROMPT_VERSION, CHECK_VERSION, docName, ids, messages]))
      jobs.push({
        key,
        document: docName,
        ids,
        targets: chunk,
        messages,
        maxTokens: chunkMaxTokens,
        upperTokens,
      })
    }
  }

  const covered = new Set(jobs.flatMap((j) => j.ids))
  if (covered.size !== opts.cases.length) {
    const missing = opts.cases.filter((c) => !covered.has(c.id)).map((c) => c.id)
    throw new Error(`计划未覆盖全部样本：缺少 ${missing.join('、')}`)
  }
  if (jobs.length > maxRequests) {
    throw new Error(`计划请求数 ${jobs.length} 超出硬上限 ${maxRequests}`)
  }
  const totalUpperTokens = jobs.reduce((sum, j) => sum + j.upperTokens, 0)
  if (totalUpperTokens > maxTokens) {
    throw new Error(`计划保守 token 上界 ${totalUpperTokens} 超出硬上限 ${maxTokens}`)
  }

  return {
    schema: 1,
    promptVersion: PROMPT_VERSION,
    checkVersion: CHECK_VERSION,
    model: DEEPSEEK.model,
    caseCount: opts.cases.length,
    usedArchiveContext,
    jobs,
    totalUpperTokens,
  }
}

async function writeAtomicJson(filePath: string, data: unknown) {
  await mkdir(path.dirname(filePath), { recursive: true })
  const tmp = `${filePath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  await writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  await rename(tmp, filePath)
}

/** 按独立新账本逐批执行计划：先原子预留、零自动重试、缺 usage 保留保守上界、越界即停。 */
export async function runRecheck16Ledger(opts: {
  plan: RecheckPlan
  cases: readonly RecheckCase[]
  ledgerPath: string
  transport: Transport
  maxRequests?: number
  maxTokens?: number
}): Promise<{ ledger: RecheckLedger; rows: RecheckRow[] }> {
  const maxRequests = opts.maxRequests ?? MAX_REQUESTS
  const maxTokens = opts.maxTokens ?? MAX_TOKENS
  const caseById = new Map(opts.cases.map((c) => [c.id, c]))

  const ledger: RecheckLedger = {
    schema: 1,
    maxRequests,
    maxTokens,
    promptVersion: opts.plan.promptVersion,
    checkVersion: opts.plan.checkVersion,
    model: opts.plan.model,
    halted: false,
    entries: [],
  }
  await writeAtomicJson(opts.ledgerPath, ledger)

  const rows: RecheckRow[] = []

  for (const job of opts.plan.jobs) {
    const usedRequests = ledger.entries.length
    const chargedSoFar = ledger.entries.reduce((sum, e) => sum + e.chargedTokens, 0)
    if (usedRequests + 1 > maxRequests) {
      ledger.halted = true
      ledger.haltReason = `请求数达到硬上限 ${maxRequests}`
      await writeAtomicJson(opts.ledgerPath, ledger)
      break
    }
    if (chargedSoFar + job.upperTokens > maxTokens) {
      ledger.halted = true
      ledger.haltReason = `剩余 token 预算不足（已计 ${chargedSoFar} + 本批预留 ${job.upperTokens} > ${maxTokens}）`
      await writeAtomicJson(opts.ledgerPath, ledger)
      break
    }

    const entry: LedgerEntry = {
      key: job.key,
      document: job.document,
      ids: job.ids,
      upperTokens: job.upperTokens,
      chargedTokens: job.upperTokens,
      status: 'reserved',
      usage: null,
      at: new Date().toISOString(),
    }
    ledger.entries.push(entry)
    await writeAtomicJson(opts.ledgerPath, ledger)

    try {
      const response = await opts.transport(job)
      const validUsage =
        response.usage !== null &&
        Number.isSafeInteger(response.usage.prompt) &&
        response.usage.prompt >= 0 &&
        Number.isSafeInteger(response.usage.completion) &&
        response.usage.completion >= 0
      entry.status = 'complete'
      entry.usage = validUsage ? response.usage : null
      entry.chargedTokens =
        validUsage && response.usage
          ? response.usage.prompt + response.usage.completion
          : job.upperTokens
      await writeAtomicJson(opts.ledgerPath, ledger)

      const parsed = new Map<string, string>()
      const splitter = createTagSplitter(job.ids, (id, text) => {
        parsed.set(id, text)
      })
      splitter.push(response.raw)
      splitter.end()

      for (const block of job.targets) {
        const meta = caseById.get(block.id)
        const rawBlock = parsed.get(block.id)
        const oldSeverity =
          meta?.independent_review_severity?.candidate ?? meta?.initial_severity?.candidate ?? null
        if (rawBlock === undefined) {
          rows.push({
            doc: job.document,
            id: block.id,
            source: block.source,
            focus: meta?.manual_review_focus ?? '',
            oldCandidateSeverity: oldSeverity,
            accepted: false,
            text: null,
            rejectReason: '模型输出缺少对应段号',
            issues: [{ kind: 'block-missing', detail: '模型未返回本段' }],
            finishReason: response.finishReason,
          })
          continue
        }
        const verdict = acceptTranslation(block, rawBlock, response.finishReason)
        if (verdict.accepted) {
          rows.push({
            doc: job.document,
            id: block.id,
            source: block.source,
            focus: meta?.manual_review_focus ?? '',
            oldCandidateSeverity: oldSeverity,
            accepted: true,
            text: verdict.text,
            issues: verdict.issues,
            finishReason: response.finishReason,
          })
        } else {
          rows.push({
            doc: job.document,
            id: block.id,
            source: block.source,
            focus: meta?.manual_review_focus ?? '',
            oldCandidateSeverity: oldSeverity,
            accepted: false,
            text: null,
            rejectReason: verdict.reason,
            issues: [],
            finishReason: response.finishReason,
          })
        }
      }
    } catch (error) {
      entry.status = 'failed'
      entry.error = error instanceof Error ? error.message : String(error)
      ledger.halted = true
      ledger.haltReason = `请求失败，按零自动重试策略中止：${entry.error}`
      await writeAtomicJson(opts.ledgerPath, ledger)
      break
    }
  }

  return { ledger, rows }
}

/** 生成面向人工逐条审读的 Markdown 对照报告。 */
export function formatRecheck16Markdown(
  ledger: RecheckLedger,
  rows: readonly RecheckRow[],
): string {
  const totalCharged = ledger.entries.reduce((sum, e) => sum + e.chargedTokens, 0)
  const acceptedCount = rows.filter((r) => r.accepted).length
  const withIssues = rows.filter((r) => r.issues.length > 0).length
  const lines: string[] = [
    `# guide-v9 十六条历史回归小样实测报告`,
    '',
    `- 提示词版本：\`${ledger.promptVersion}\` / 核对规则：\`${ledger.checkVersion}\``,
    `- 模型：\`${ledger.model}\`（非思考模式，temperature=${REQUEST_PARAMS.temperature}）`,
    `- 账本用量：${ledger.entries.length} / ${ledger.maxRequests} 次请求，计账 ${totalCharged} / ${ledger.maxTokens} tokens${ledger.halted ? `（已停止：${ledger.haltReason ?? '触及停止线'}）` : ''}`,
    `- 结构与自动检查：返回 ${rows.length} 条，接收 ${acceptedCount} 条，触发待核对提示 ${withIssues} 条`,
    '',
  ]
  for (const row of rows) {
    const issueText = row.issues.length
      ? row.issues.map((i) => `[${i.kind}] ${i.detail}`).join('；')
      : row.accepted
        ? '无自动告警'
        : `拒收：${row.rejectReason ?? '未知原因'}`
    lines.push(`## ${row.id}（${row.doc}｜旧候选：${row.oldCandidateSeverity ?? '—'}）`)
    lines.push('')
    lines.push(`- **核对焦点**：${row.focus}`)
    lines.push(`- **原文**：\n\n> ${row.source.replace(/\n/g, '\n> ')}`)
    lines.push('')
    lines.push(
      `- **新译文（${ledger.promptVersion}）**：\n\n> ${(row.text ?? '（未生成）').replace(/\n/g, '\n> ')}`,
    )
    lines.push('')
    lines.push(`- **自动核对**：${issueText}`)
    lines.push('')
  }
  return `${lines.join('\n')}\n`
}

/** 仅流式读取归档中的 development.json（绝不解压回主工作区、绝不接触封存盲测文件）。 */
export async function loadArchivedDevBlocks(
  archivePath: string,
): Promise<ArchivedDoc[] | undefined> {
  try {
    const { stdout } = await execFileAsync('tar', ['-xOzf', archivePath, ARCHIVE_DEV_MEMBER], {
      maxBuffer: 16 * 1024 * 1024,
    })
    const parsed = JSON.parse(stdout) as { documents?: ArchivedDoc[] }
    return Array.isArray(parsed.documents) ? parsed.documents : undefined
  } catch {
    return undefined
  }
}

export interface LiveDeepSeekConfig {
  baseUrl: string
  model: string
  apiKey: string
  keySource: 'env' | 'ai-dev-secret'
}

export function parseProvidersEnv(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let val = line.slice(eq + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1)
    }
    if (key) out[key] = val
  }
  return out
}

/** 按 ~/.config/ai-dev/README.md 约定仅在 --live 进程内按需读取单个目标密钥文件，拒绝同名配置冲突。 */
export async function loadLiveDeepSeekConfig(options?: {
  env?: NodeJS.ProcessEnv
  configDir?: string
}): Promise<LiveDeepSeekConfig> {
  const env = options?.env ?? process.env
  const configDir = options?.configDir ?? path.join(homedir(), '.config', 'ai-dev')

  let providers: Record<string, string> = {}
  try {
    providers = parseProvidersEnv(await readFile(path.join(configDir, 'providers.env'), 'utf8'))
  } catch {
    providers = {}
  }

  const baseUrl = providers.DEEPSEEK_BASE_URL?.trim() || DEEPSEEK.baseUrl
  const model = providers.DEEPSEEK_MODEL?.trim() || DEEPSEEK.model

  const envKey = env.DEEPSEEK_API_KEY?.trim() || ''
  let fileKey = ''
  try {
    fileKey = (await readFile(path.join(configDir, 'secrets', 'DEEPSEEK_API_KEY'), 'utf8')).trim()
  } catch {
    fileKey = ''
  }

  if (envKey && fileKey) {
    throw new Error('DEEPSEEK_API_KEY 同时存在于环境变量与本机密钥文件，已按规范拒绝冲突配置')
  }
  if (!envKey && !fileKey) {
    throw new Error('缺少 DEEPSEEK_API_KEY')
  }

  return {
    baseUrl,
    model,
    apiKey: envKey || fileKey,
    keySource: envKey ? 'env' : 'ai-dev-secret',
  }
}

function createDeepSeekTransport(config: LiveDeepSeekConfig): Transport {
  return async (job) => {
    let raw = ''
    try {
      const result = await streamChat(
        {
          provider: 'deepseek',
          baseUrl: config.baseUrl,
          model: config.model,
          apiKey: config.apiKey,
          extraBody: { max_tokens: job.maxTokens },
        },
        job.messages,
        {
          signal: AbortSignal.timeout(90_000),
          onText: (delta) => {
            raw += delta
          },
        },
      )
      return { raw, finishReason: result.finishReason, usage: result.usage }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      throw new Error(redact(msg, config.apiKey))
    }
  }
}

async function main() {
  const args = new Set(process.argv.slice(2))
  const live = args.has('--live')
  const root = fileURLToPath(new URL('..', import.meta.url))
  const casesPath = path.resolve(root, DEFAULT_CASES_PATH)
  const archivePath = path.resolve(root, DEFAULT_ARCHIVE_PATH)
  const outDir = path.resolve(root, DEFAULT_OUT_DIR)
  const dictPath = path.resolve(root, 'apps/poe2-extension/dist/assets/guide-dictionary.json')
  const statsPath = path.resolve(root, 'apps/poe2-extension/dist/assets/guide-stats.json')

  const [cases, dict, stats, archivedDocs] = await Promise.all([
    readFile(casesPath, 'utf8').then((s) => JSON.parse(s) as RecheckCase[]),
    readFile(dictPath, 'utf8').then((s) => JSON.parse(s) as GuideDictionary),
    readFile(statsPath, 'utf8').then(
      (s) => JSON.parse(s) as { hash: string; ruleVersion: string; terms: Term[] },
    ),
    loadArchivedDevBlocks(archivePath),
  ])

  const plan = await buildRecheck16Plan({
    cases,
    dict,
    stats,
    ...(archivedDocs ? { archivedDocs } : {}),
  })
  const summary = {
    mode: live ? 'live' : 'dry-run',
    promptVersion: plan.promptVersion,
    checkVersion: plan.checkVersion,
    model: plan.model,
    caseCount: plan.caseCount,
    usedArchiveContext: plan.usedArchiveContext,
    requestCount: plan.jobs.length,
    maxRequests: MAX_REQUESTS,
    totalUpperTokens: plan.totalUpperTokens,
    maxTokens: MAX_TOKENS,
    jobs: plan.jobs.map((j) => ({
      document: j.document,
      ids: j.ids,
      maxTokens: j.maxTokens,
      upperTokens: j.upperTokens,
    })),
  }

  if (!live) {
    console.log(JSON.stringify(summary, null, 2))
    return
  }

  const liveConfig = await loadLiveDeepSeekConfig()

  const ledgerPath = path.join(outDir, 'ledger.json')
  const { ledger, rows } = await runRecheck16Ledger({
    plan,
    cases,
    ledgerPath,
    transport: createDeepSeekTransport(liveConfig),
  })
  await writeAtomicJson(path.join(outDir, 'results.json'), { summary, ledger, rows })
  await writeFile(path.join(outDir, 'report.md'), formatRecheck16Markdown(ledger, rows), 'utf8')
  console.log(
    JSON.stringify(
      {
        outDir,
        requests: ledger.entries.length,
        chargedTokens: ledger.entries.reduce((s, e) => s + e.chargedTokens, 0),
        halted: ledger.halted,
        haltReason: ledger.haltReason ?? null,
        rows: rows.length,
        accepted: rows.filter((r) => r.accepted).length,
        withIssues: rows.filter((r) => r.issues.length > 0).length,
      },
      null,
      2,
    ),
  )
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  })
}
