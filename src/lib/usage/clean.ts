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
      recordIssue('duplicate', date, service, 'Dropped', 'Kept one copy of the identical records so usage counts only once.')
      continue
    }
    seenRecords.add(recordKey)

    if (!knownServices.has(service)) {
      unknownRows.push(row)
      continue
    }

    const serviceDay = `${date}:${service}`
    if (observedDays.has(serviceDay)) {
      recordIssue('conflict', date, service, 'Kept first row', 'Kept the first record and excluded the later conflicting record for the same service and day.')
      continue
    }

    if (p95_ms === null) {
      recordIssue('null-p95', date, service, 'Kept row', 'Kept requests, errors, and spend while excluding the missing reading from latency calculations.')
    }
    if (cost_usd < 0) {
      recordIssue('negative-cost', date, service, 'Excluded from spend', `Excluded the ${cost_usd} USD charge from spend and marked it "needs billing check".`)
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
    const lowercase = service.toLowerCase()
    let variant = ''
    if (knownServices.has(lowercase)) {
      const hasRow = observedDays.has(`${date}:${lowercase}`)
      variant = ` (a case variant of ${lowercase}, which ${hasRow ? 'already has' : 'does not have'} a row that day)`
    }
    const candidates = KNOWN_SERVICES
      .filter((candidate) => !observedDays.has(`${date}:${candidate}`))
      .map((candidate) => `${candidate} (no row that day)`)
    const matchNote = candidates.length
      ? `, with ${candidates.join(', ')} listed as ${candidates.length === 1 ? 'a possible match' : 'possible matches'}`
      : ''
    recordIssue('unknown-service', date, service, 'Quarantined',
      `Excluded '${service}'${variant} from all totals without merging or reassigning it${matchNote}.`,
    )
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
          recordIssue('missing-day', date, service, 'Left a gap', 'Left the missing service-day as a gap so it does not count as zero usage.')
        }
      }
    }
  }

  rows.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service))
  return { rows, issues: [...issues.values()] }
}
