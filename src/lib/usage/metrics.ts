import { KNOWN_SERVICES } from './clean.ts'
import type { UsageRow } from './clean.ts'
import { shiftDate } from './dates.ts'

export function summarizeRows(rows: readonly UsageRow[]) {
  let requests = 0
  let errors = 0
  let worstP95: number | null = null
  let worstP95Source: Pick<UsageRow, 'service' | 'date'> | null = null
  let spendCents: number | null = null
  let requestsWithCost = 0

  for (const row of rows) {
    requests += row.requests
    errors += row.errors
    if (row.p95Ms !== null && (worstP95 === null || row.p95Ms > worstP95)) {
      worstP95 = row.p95Ms
      worstP95Source = { service: row.service, date: row.date }
    }
    if (row.costCents !== null) {
      spendCents = (spendCents ?? 0) + row.costCents
      requestsWithCost += row.requests
    }
  }

  return {
    requests,
    errors,
    daysWithData: new Set(rows.map(({ date }) => date)).size,
    errorRate: requests > 0 ? (100 * errors) / requests : null,
    worstP95,
    worstP95Source,
    spendCents,
    costPer1kCents: spendCents !== null && requestsWithCost > 0
      ? (1_000 * spendCents) / requestsWithCost
      : null,
  }
}

export function summarizeUsage(rows: readonly UsageRow[]) {
  const services = [...new Set(rows.map(({ service }) => service))].sort()
  return {
    overall: summarizeRows(rows),
    byService: services.map((service) => ({
      service,
      ...summarizeRows(rows.filter((row) => row.service === service)),
    })),
  }
}

export function latestUsageDate(rows: readonly UsageRow[]): string | null {
  return rows.reduce<string | null>(
    (latest, { date }) => latest === null || date > latest ? date : latest,
    null,
  )
}

type SignalStatus = 'worsening' | 'stable' | 'insufficient data'

function compareSignal(
  recent: number | null,
  previous: number | null,
  recentDays: number,
  previousDays: number,
  worsened: (recent: number, previous: number) => boolean,
) {
  let status: SignalStatus = 'insufficient data'
  if (recent !== null && previous !== null && recentDays >= 6 && previousDays >= 6) {
    status = worsened(recent, previous) ? 'worsening' : 'stable'
  }
  return { recent, previous, recentDays, previousDays, status }
}

function countDays(rows: readonly UsageRow[], usable: (row: UsageRow) => boolean) {
  return new Set(rows.filter(usable).map(({ date }) => date)).size
}

function atLeast(value: number, threshold: number) {
  // Allow for floating-point noise at an otherwise inclusive boundary.
  return value >= threshold
    || threshold - value <= Number.EPSILON * Math.max(1, Math.abs(threshold))
}

function compareService(service: string, recentRows: UsageRow[], previousRows: UsageRow[]) {
  const recent = summarizeRows(recentRows)
  const previous = summarizeRows(previousRows)
  const errorRate = compareSignal(
    recent.errorRate,
    previous.errorRate,
    countDays(recentRows, ({ requests }) => requests > 0),
    countDays(previousRows, ({ requests }) => requests > 0),
    (recentRate, previousRate) =>
      atLeast(recentRate - previousRate, 0.5) && atLeast(recentRate, 1.5 * previousRate),
  )
  const worstP95 = compareSignal(
    recent.worstP95,
    previous.worstP95,
    countDays(recentRows, ({ p95Ms }) => p95Ms !== null),
    countDays(previousRows, ({ p95Ms }) => p95Ms !== null),
    (current, baseline) => current - baseline >= 100 && current >= 1.5 * baseline,
  )

  const reasons: Array<'error-rate' | 'worst-p95'> = []
  if (errorRate.status === 'worsening') reasons.push('error-rate')
  if (worstP95.status === 'worsening') reasons.push('worst-p95')

  const status: SignalStatus = reasons.length > 0
    ? 'worsening'
    : errorRate.status === 'insufficient data' || worstP95.status === 'insufficient data'
      ? 'insufficient data'
      : 'stable'
  return { service, status, reasons, errorRate, worstP95 }
}

export function calculateAttention(rows: readonly UsageRow[]) {
  const latestDate = latestUsageDate(rows)
  if (latestDate === null) {
    return { latestDate: null, windows: null, services: [] }
  }

  const recent = { from: shiftDate(latestDate, -6), to: latestDate }
  const previous = { from: shiftDate(latestDate, -13), to: shiftDate(latestDate, -7) }
  const recentRows = rows.filter(({ date }) => date >= recent.from && date <= recent.to)
  const previousRows = rows.filter(({ date }) => date >= previous.from && date <= previous.to)
  const services = KNOWN_SERVICES.map((service) => compareService(
    service,
    recentRows.filter((row) => row.service === service),
    previousRows.filter((row) => row.service === service),
  ))
  services.sort((a, b) => b.reasons.length - a.reasons.length)
  return { latestDate, windows: { recent, previous }, services }
}
