import rawUsage from '../../../service-usage.json'
import { cleanUsage } from './clean.ts'
import type { CleanUsageResult } from './clean.ts'
import { calculateAttention, summarizeUsage } from './metrics.ts'
import { resolveUsageSearch, usageSearchMessages, usageSearchSchema } from './search.ts'

const snapshot = cleanUsage(rawUsage)
const attention = calculateAttention(snapshot.rows)

const dollarFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

function withFormattedMoney<T extends { spendCents: number | null; costPer1kCents: number | null }>(
  metrics: T,
) {
  return {
    ...metrics,
    spendFormatted: metrics.spendCents === null ? null : dollarFormat.format(metrics.spendCents / 100),
    costPer1kFormatted: metrics.costPer1kCents === null ? null : dollarFormat.format(metrics.costPer1kCents / 100),
  }
}

export function readUsage(): CleanUsageResult {
  return snapshot
}

export function readUsageDashboard(query: unknown) {
  const parsed = usageSearchSchema.safeParse(query)
  if (!parsed.success) {
    return { ok: false as const, messages: usageSearchMessages(parsed.error) }
  }

  const { rows, issues } = readUsage()
  const { latestDate } = attention
  const resolved = latestDate === null ? null : resolveUsageSearch(parsed.data, latestDate)
  if (resolved?.success === false) {
    return { ok: false as const, messages: usageSearchMessages(resolved.error) }
  }

  const filters = resolved?.data ?? { ...parsed.data, from: parsed.data.from ?? null, to: parsed.data.to ?? null }
  const selectedRows = rows.filter(({ date, service }) =>
    (filters.from === null || date >= filters.from)
    && (filters.to === null || date <= filters.to)
    && (!filters.service || service === filters.service),
  )
  const { overall, byService } = summarizeUsage(selectedRows)
  let highestErrorRateService: { service: string; errorRate: number } | null = null
  for (const { service, errorRate } of byService) {
    if (errorRate !== null && (!highestErrorRateService || errorRate > highestErrorRateService.errorRate)) {
      highestErrorRateService = { service, errorRate }
    }
  }

  return {
    ok: true as const,
    data: {
      filters,
      latestDate,
      attention: {
        windows: attention.windows,
        services: attention.services.filter(({ service }) => !filters.service || service === filters.service),
      },
      summary: {
        overall: { ...withFormattedMoney(overall), highestErrorRateService },
        byService: byService.map(withFormattedMoney),
      },
      issues,
    },
  }
}
