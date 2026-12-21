// 工具栏只取计数和本次操作的标识，不读取网页正文、服务地址或凭据。
export type Scope = 'start' | 'retry' | 'added' | 'force' | 'kept'
export interface Estimate {
  count: number
  chars: number
  stamp: string
  approved?: boolean
}
export type ReaderRequest = Estimate & { provider: string; action: string }
export interface PopupState {
  ok: boolean
  disabled?: boolean
  loading?: boolean
  active?: boolean
  paused?: boolean
  ending?: boolean
  original?: boolean
  settled?: boolean
  localOnly?: boolean
  missingService?: boolean
  orbHidden?: boolean
  consent?: boolean
  error?: string
  wait?: string
  provider?: string
  done?: number
  total?: number
  failed?: number
  remaining?: number
  cached?: number
  local?: number
  preservedNames?: number
  used?: number
  limit?: number
  offer?: Estimate & { ticket: number; provider: string; retryCount?: number }
  plans?: Partial<Record<Scope, Estimate>>
}

export function offerText({
  count,
  chars,
  retryCount,
  provider,
}: NonNullable<PopupState['offer']>) {
  const scope = !retryCount
    ? `追加发送 ${count} 段`
    : retryCount === count
      ? `重发未译完的 ${count} 段`
      : `发送 ${count} 段，其中 ${retryCount} 段需要重试`
  return `将向 ${provider} ${scope}，最多 ${chars.toLocaleString('en-US')} 字符，可能产生费用。`
}

interface Row {
  id: string
  local: boolean
  text: string
  context?: string | undefined
  estimatedChars?: number
  estimateGroup?: string | undefined
  value?: string
  origin?: string
  skip?: boolean
  error?: string
  refresh?: string
  sent?: boolean
}

export function estimatedChars(row: Pick<Row, 'estimatedChars' | 'text' | 'context'>) {
  return row.estimatedChars ?? row.text.length + (row.context?.length ?? 0)
}

export function popupPlans(
  rows: Map<string, Row>,
  baseline: Set<string> | undefined,
  session: string,
  canRewrite: boolean,
) {
  const plans: NonNullable<PopupState['plans']> = {}
  const ids: Partial<Record<Scope, string[]>> = {}
  const groups: Partial<Record<Scope, Set<string>>> = {}
  const add = (name: Scope, row: Row) => {
    plans[name] ??= { count: 0, chars: 0, stamp: '' }
    const item = plans[name]
    if (name === 'retry') item.approved = (item.approved ?? true) && !!row.sent
    ids[name] ??= []
    ids[name].push(row.id)
    // 所有位置仍参与确认和目标选择，只有预计发送量按动作合并。
    if (row.estimateGroup) {
      groups[name] ??= new Set<string>()
      if (groups[name].has(row.estimateGroup)) return
      groups[name].add(row.estimateGroup)
    }
    item.count++
    item.chars += estimatedChars(row)
  }
  for (const [key, row] of rows) {
    if (row.skip || row.local || row.origin === 'dictionary') continue
    if (canRewrite) add('force', row)
    if (row.refresh === 'kept') add('kept', row)
    if (row.value && !row.error) continue
    add('start', row)
    if (row.error) add('retry', row)
    else if (baseline && !baseline.has(key)) add('added', row)
  }
  for (const name of Object.keys(plans) as Scope[]) {
    const plan = plans[name]
    if (plan) plan.stamp = session + ':' + name + ':' + ids[name]?.join(',')
  }
  return { plans, ids }
}
