import { describe, expect, it } from 'vitest'
import rawUsage from '../../../service-usage.json'
import { cleanUsage } from './clean.ts'
import type { UsageRow } from './clean.ts'
import { shiftDate } from './dates.ts'
import { calculateAttention, summarizeUsage } from './metrics.ts'

function usageRow(overrides: Partial<UsageRow> = {}): UsageRow {
  return {
    date: '2026-10-01',
    service: 'search',
    region: 'ap-southeast-1',
    requests: 1_000,
    errors: 10,
    p95Ms: 200,
    costCents: 500,
    ...overrides,
  }
}

function week(start: string, overrides: Partial<UsageRow> = {}) {
  return Array.from({ length: 7 }, (_, day) => usageRow({
    ...overrides,
    date: shiftDate(start, day),
  }))
}

describe('summarizeUsage', () => {
  it('weights rates by requests and uses only cost-bearing requests for unit cost', () => {
    const summary = summarizeUsage([
      usageRow(),
      usageRow({ date: '2026-10-02', requests: 3_000, errors: 70, costCents: null, p95Ms: 250 }),
      usageRow({ service: 'reports', requests: 1_000, errors: 20, costCents: 200, p95Ms: null }),
    ])

    expect(summary.overall).toMatchObject({
      errorRate: 2,
      worstP95: 250,
      worstP95Source: { service: 'search', date: '2026-10-02' },
      spendCents: 700,
      costPer1kCents: 350,
    })
    expect(summary.byService).toMatchObject([
      { service: 'reports', errorRate: 2, worstP95: null, spendCents: 200, costPer1kCents: 200 },
      { service: 'search', errorRate: 2, worstP95: 250, spendCents: 500, costPer1kCents: 500 },
    ])
  })

  it('returns unavailable for zero denominators and preserves known zero spend', () => {
    const { overall, byService } = summarizeUsage([
      usageRow({ requests: 0, errors: 0, costCents: 0, p95Ms: null }),
      usageRow({ service: 'reports', requests: 0, errors: 0, costCents: null, p95Ms: null }),
    ])

    expect(overall).toMatchObject({ errorRate: null, worstP95: null, spendCents: 0, costPer1kCents: null })
    expect(byService[0]).toMatchObject({ service: 'reports', spendCents: null, costPer1kCents: null })
    expect(summarizeUsage([]).overall).toMatchObject({
      errorRate: null, worstP95: null, spendCents: null, costPer1kCents: null,
    })
  })
})

describe('calculateAttention', () => {
  it('flags worsening at the inclusive thresholds and returns both reasons', () => {
    const { windows, services } = calculateAttention([
      ...week('2026-10-08', { errors: 14, p95Ms: 300 }),
      ...week('2026-10-01', { errors: 9, p95Ms: 200 }),
    ])

    expect(windows).toEqual({
      recent: { from: '2026-10-08', to: '2026-10-14' },
      previous: { from: '2026-10-01', to: '2026-10-07' },
    })
    expect(services[0]).toMatchObject({
      service: 'search',
      status: 'worsening',
      reasons: ['error-rate', 'worst-p95'],
      errorRate: { recent: 1.4, previous: 0.9, recentDays: 7, previousDays: 7 },
      worstP95: { recent: 300, previous: 200 },
    })
  })

  it('does not flag a change below the relative thresholds', () => {
    const { services } = calculateAttention([
      ...week('2026-10-01', { errors: 15, p95Ms: 300 }),
      ...week('2026-10-08', { errors: 20, p95Ms: 400 }),
    ])

    expect(services.find(({ service }) => service === 'search'))
      .toMatchObject({ status: 'stable', reasons: [] })
  })

  it('requires six usable days per signal and uses the dataset-wide latest date', () => {
    const current = week('2026-10-08', { errors: 50, p95Ms: 500 }).slice(0, 6)
    current[0] = { ...current[0], requests: 0, errors: 0 }
    current[1] = { ...current[1], p95Ms: null }
    const { windows, services } = calculateAttention([
      ...week('2026-10-01'),
      ...current,
      usageRow({ date: '2026-10-14', service: 'reports' }),
    ])

    expect(windows?.recent.to).toBe('2026-10-14')
    expect(services.find(({ service }) => service === 'search')).toMatchObject({
      status: 'insufficient data',
      reasons: [],
      errorRate: { status: 'insufficient data', recentDays: 5, previousDays: 7 },
      worstP95: { status: 'insufficient data', recentDays: 5, previousDays: 7 },
    })
  })

  it('flags error rate from a zero baseline even if p95 has insufficient data', () => {
    const { services } = calculateAttention([
      ...week('2026-10-01', { errors: 0, p95Ms: null }),
      ...week('2026-10-08', { errors: 5, p95Ms: null }),
    ])

    expect(services[0]).toMatchObject({
      service: 'search',
      status: 'worsening',
      reasons: ['error-rate'],
      errorRate: { recent: 0.5, previous: 0 },
      worstP95: { status: 'insufficient data' },
    })
  })

  it('flags search on the real file', () => {
    const { latestDate, services } = calculateAttention(cleanUsage(rawUsage).rows)

    expect(latestDate).toBe('2026-10-30')
    expect(services.filter(({ reasons }) => reasons.length > 0)).toMatchObject([
      { service: 'search', reasons: ['error-rate', 'worst-p95'] },
    ])
  })
})
