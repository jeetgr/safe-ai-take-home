export const KNOWN_SERVICES = [
  'auth-api',
  'payments-api',
  'search',
  'notifications',
  'reports',
  'media-resize',
  'web-gateway',
  'ledger',
] as const

const knownServices = new Set<string>(KNOWN_SERVICES)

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
  | 'conflict'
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

export function cleanUsage(raw: readonly RawUsageRow[]): CleanUsageResult {
  const rows: UsageRow[] = []
  const issues = new Map<UsageIssue['id'], UsageIssue>()
  const seenRecords = new Set<string>()
  const observedDays = new Set<string>()
  const unknownRows: RawUsageRow[] = []

  function recordIssue(
    kind: UsageIssueKind,
    date: string,
    serviceLabel: string,
    action: string,
    detail: string,
  ) {
    const id = `${kind}:${date}:${serviceLabel}` as const
    issues.set(id, { id, kind, date, serviceLabel, action, detail })
  }

  for (const row of raw) {
    const { date, service, region, requests, errors, p95_ms, cost_usd } = row
    const recordKey = JSON.stringify([date, service, region, requests, errors, p95_ms, cost_usd])
    if (seenRecords.has(recordKey)) {
      recordIssue('duplicate', date, service, 'Dropped', 'Dropped an extra copy of an exact duplicate.')
      continue
    }
    seenRecords.add(recordKey)

    if (!knownServices.has(service)) {
      unknownRows.push(row)
      continue
    }

    const serviceDay = `${date}:${service}`
    if (observedDays.has(serviceDay)) {
      recordIssue('conflict', date, service, 'Kept first row', 'Dropped a later non-identical row for the same service-day.')
      continue
    }

    if (p95_ms === null) {
      recordIssue('null-p95', date, service, 'Kept row', 'Excluded the null p95 from latency calculations.')
    }
    if (cost_usd < 0) {
      recordIssue('negative-cost', date, service, 'Excluded from spend', `Original amount: ${cost_usd} USD, needs billing check.`)
    }

    rows.push({
      date,
      service,
      region,
      requests,
      errors,
      p95Ms: p95_ms,
      costCents: cost_usd < 0 ? null : Math.round(cost_usd * 100),
    })
    observedDays.add(serviceDay)
  }

  for (const { date, service } of unknownRows) {
    const detail = ['unknown service label']
    const lowercase = service.toLowerCase()
    if (knownServices.has(lowercase)) {
      const hasRow = observedDays.has(`${date}:${lowercase}`)
      detail.push(
        `case variant of ${lowercase} (${hasRow ? 'already has a row that day' : 'no row that day'})`,
      )
    }
    for (const candidate of KNOWN_SERVICES) {
      if (!observedDays.has(`${date}:${candidate}`)) {
        detail.push(`possible match: ${candidate} (no row that day)`)
      }
    }
    detail.push('not merged or reassigned')
    recordIssue('unknown-service', date, service, 'Quarantined', detail.join('. '))
  }

  const dates = raw.map(({ date }) => date).sort()
  const firstDate = dates[0]
  const lastDate = dates.at(-1)
  if (firstDate && lastDate) {
    const lastDay = new Date(lastDate)
    for (const day = new Date(firstDate); day <= lastDay; day.setUTCDate(day.getUTCDate() + 1)) {
      const date = day.toISOString().slice(0, 10)
      for (const service of KNOWN_SERVICES) {
        if (!observedDays.has(`${date}:${service}`)) {
          recordIssue('missing-day', date, service, 'Left a gap', 'No usage row was created for the missing service-day.')
        }
      }
    }
  }

  rows.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service))
  return { rows, issues: [...issues.values()] }
}
