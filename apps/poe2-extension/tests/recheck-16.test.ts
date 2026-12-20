// @vitest-environment node
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { type GuideDictionary, PROMPT_VERSION } from '@poe2-tools/guide-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildRecheck16Plan,
  formatRecheck16Markdown,
  loadLiveDeepSeekConfig,
  MAX_REQUESTS,
  MAX_TOKENS,
  parseProvidersEnv,
  type RecheckCase,
  runRecheck16Ledger,
} from '../../../scripts/recheck-16'

const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex')

const makeCase = (doc: string, id: string, text: string, focus = '核对要点'): RecheckCase => ({
  doc,
  id,
  kind: 'paragraph',
  source_text: text,
  source_text_sha256_utf8: sha(text),
  independent_review_severity: { candidate: 'major' },
  manual_review_focus: focus,
})

const dict: GuideDictionary = {
  schemaVersion: 1,
  locale: 'zh-CN',
  hash: 'synthetic-dict',
  entries: [
    {
      id: 'jg:exalt',
      en: 'Exalted Orb',
      zh: '崇高石',
      kind: 'jargon',
      tier: 'manual',
      aliasesEn: ['exalt'],
    },
  ],
  abbreviations: [],
}

const stats = { hash: 'synthetic-stats', ruleVersion: '1', terms: [] }

const tempDirs: string[] = []
afterEach(async () => {
  for (const d of tempDirs.splice(0)) await rm(d, { recursive: true, force: true })
})

describe('recheck-16 极小新账本复测脚本（全离线自造测试）', () => {
  it('校验样本哈希、按文档分组、并严格拦截超出次数或 token 上限的计划', async () => {
    const cases = [
      makeCase('doc-a', 'A1', 'Stage 5-mod rare T15s before using exalt.'),
      makeCase('doc-b', 'B1', 'Path the destination rare-density farm after exalt.'),
    ]
    const plan = await buildRecheck16Plan({
      cases,
      dict,
      stats,
      delimiterFactory: () => 'FIXED',
    })
    expect(plan.promptVersion).toBe(PROMPT_VERSION)
    expect(plan.checkVersion).toBe('guide-check-v4')
    expect(plan.jobs).toHaveLength(2)
    expect(plan.totalUpperTokens).toBeLessThanOrEqual(MAX_TOKENS)

    await expect(buildRecheck16Plan({ cases, dict, stats, maxRequests: 1 })).rejects.toThrow(
      /请求数.*硬上限/,
    )

    await expect(buildRecheck16Plan({ cases, dict, stats, maxTokens: 500 })).rejects.toThrow(
      /token 上界.*硬上限/,
    )

    const firstCase = cases[0]
    if (!firstCase) throw new Error('expected first case')
    const tampered = [{ ...firstCase, source_text_sha256_utf8: '0'.repeat(64) }]
    await expect(buildRecheck16Plan({ cases: tampered, dict, stats })).rejects.toThrow(/SHA-256/)
  })

  it('正常结算按实耗计账，并把 guide-check-v4 护栏告警写入报告', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'recheck-16-'))
    tempDirs.push(dir)
    const cases = [
      makeCase(
        'doc-a',
        'A1',
        'Path the destination rare-density farm after exalt.',
        '区分密度与稀有度',
      ),
    ]
    const plan = await buildRecheck16Plan({ cases, dict, stats, delimiterFactory: () => 'D1' })
    const ledgerPath = path.join(dir, 'ledger.json')

    const { ledger, rows } = await runRecheck16Ledger({
      plan,
      cases,
      ledgerPath,
      transport: async () => ({
        raw: '<t id="A1">用崇高石后点出目的地稀有度刷取。</t>',
        finishReason: 'stop',
        usage: { prompt: 420, completion: 38 },
      }),
    })

    expect(ledger.halted).toBe(false)
    expect(ledger.entries).toHaveLength(1)
    expect(ledger.entries[0]?.chargedTokens).toBe(458)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.accepted).toBe(true)
    expect(rows[0]?.issues).toEqual([
      { kind: 'term-missing', detail: expect.stringMatching(/density.*密度/) },
    ])

    const md = formatRecheck16Markdown(ledger, rows)
    expect(md.startsWith(`# ${plan.promptVersion} `)).toBe(true)
    expect(formatRecheck16Markdown({ ...ledger, promptVersion: 'prior' }, rows)).toMatch(
      /^# prior /,
    )
    expect(md).toContain('A1')
    expect(md).toContain('区分密度与稀有度')
  })

  it('缺 usage 时保留保守上界，剩余预算不足覆盖下一批即零新增请求停止', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'recheck-16-'))
    tempDirs.push(dir)
    const cases = [
      makeCase('doc-a', 'A1', 'Stage 5-mod rare T15s.'),
      makeCase('doc-b', 'B1', 'Stage backup flasks.'),
    ]
    const plan = await buildRecheck16Plan({ cases, dict, stats, delimiterFactory: () => 'D2' })
    const ledgerPath = path.join(dir, 'ledger.json')
    const firstUpper = plan.jobs[0]?.upperTokens
    if (firstUpper === undefined) throw new Error('expected first job')
    const transport = vi.fn(async () => ({
      raw: '<t id="A1">先备好 5 词缀稀有 T15。</t>',
      finishReason: 'stop',
      usage: null,
    }))

    const { ledger } = await runRecheck16Ledger({
      plan,
      cases,
      ledgerPath,
      transport,
      maxTokens: firstUpper + 10,
    })

    expect(transport).toHaveBeenCalledTimes(1)
    expect(ledger.halted).toBe(true)
    expect(ledger.entries).toHaveLength(1)
    expect(ledger.entries[0]?.chargedTokens).toBe(firstUpper)
    const saved = JSON.parse(await readFile(ledgerPath, 'utf8'))
    expect(saved.halted).toBe(true)
  })

  it('单次请求失败立即中止且零自动重试', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'recheck-16-'))
    tempDirs.push(dir)
    const cases = [
      makeCase('doc-a', 'A1', 'Stage 5-mod rare T15s.'),
      makeCase('doc-b', 'B1', 'Stage backup flasks.'),
    ]
    const plan = await buildRecheck16Plan({ cases, dict, stats, delimiterFactory: () => 'D3' })
    const ledgerPath = path.join(dir, 'ledger.json')
    const transport = vi.fn(async () => {
      throw new Error('HTTP 429 rate limit')
    })

    const { ledger, rows } = await runRecheck16Ledger({
      plan,
      cases,
      ledgerPath,
      transport,
    })

    expect(transport).toHaveBeenCalledTimes(1)
    expect(ledger.halted).toBe(true)
    expect(ledger.entries[0]?.status).toBe('failed')
    expect(rows).toEqual([])
    expect(MAX_REQUESTS).toBe(6)
    expect(MAX_TOKENS).toBe(30_000)
  })

  it('按 ai-dev 单文件规范读取 providers.env 与单目标密钥文件，冲突拒绝、缺项仅报变量名', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'recheck-16-cfg-'))
    tempDirs.push(dir)
    await mkdir(path.join(dir, 'secrets'), { recursive: true })
    await writeFile(
      path.join(dir, 'providers.env'),
      '# comment\nDEEPSEEK_BASE_URL=https://api.deepseek.com\nDEEPSEEK_MODEL=deepseek-flash\n',
      'utf8',
    )
    expect(parseProvidersEnv('DEEPSEEK_MODEL="deepseek-flash"\n# skip')).toEqual({
      DEEPSEEK_MODEL: 'deepseek-flash',
    })

    // 缺项仅报变量名
    await expect(loadLiveDeepSeekConfig({ env: {}, configDir: dir })).rejects.toThrow(
      '缺少 DEEPSEEK_API_KEY',
    )

    // 仅单文件存在
    await writeFile(path.join(dir, 'secrets', 'DEEPSEEK_API_KEY'), 'synthetic-file-key\n', 'utf8')
    const fromFile = await loadLiveDeepSeekConfig({ env: {}, configDir: dir })
    expect(fromFile).toEqual({
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      apiKey: 'synthetic-file-key',
      keySource: 'ai-dev-secret',
    })

    // 环境变量与单文件同时存在时拒绝冲突
    await expect(
      loadLiveDeepSeekConfig({ env: { DEEPSEEK_API_KEY: 'synthetic-env-key' }, configDir: dir }),
    ).rejects.toThrow(/拒绝冲突/)
  })
})
