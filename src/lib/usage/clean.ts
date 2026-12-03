export type RawUsageRow = {
  date: string
  service: string
  region: string
  requests: number
  errors: number
  p95_ms: number | null
  cost_usd: number
}

export type UsageRow = Omit<RawUsageRow, 'p95_ms' | 'cost_usd'> & {
  p95Ms: number | null
  costCents: number | null
}

type UsageIssueKind =
  | 'duplicate'
  | 'unknown-service'
  | 'missing-day'
  | 'null-p95'
  | 'negative-cost'

export type UsageIssue = {
  id: `${UsageIssueKind}:${string}:${string}`
  kind: UsageIssueKind
  date: string
  serviceLabel: string
  action: string
  detail: string
}

export type CleanUsageResult = {
  rows: UsageRow[]
  issues: UsageIssue[]
}

export function cleanUsage(_raw: readonly RawUsageRow[]): CleanUsageResult {
  return { rows: [], issues: [] }
}
