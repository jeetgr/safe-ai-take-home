import { describe, expect, it } from 'vitest'
import rawUsage from '../../../service-usage.json'
import { cleanUsage, KNOWN_SERVICES } from './clean.ts'
import type { RawUsageRow } from './clean.ts'

function usageDay(date = '2026-10-19'): RawUsageRow[] {
  return KNOWN_SERVICES.map((service) => ({
    date,
    service,
    region: 'ap-south-1',
    requests: 100,
    errors: 2,
    p95_ms: 150,
    cost_usd: 12.346,
  }))
}

describe('cleanUsage', () => {
  it('keeps one copy of an exact duplicate and rounds cost to cents', () => {
    const raw = usageDay()
    const duplicate = { ...raw[0] }

    const { rows, issues } = cleanUsage([...raw, duplicate])

    expect(rows.filter(({ service }) => service === duplicate.service)).toEqual([
      {
        date: duplicate.date,
        service: duplicate.service,
        region: duplicate.region,
        requests: 100,
        errors: 2,
        p95Ms: 150,
        costCents: 1235,
      },
    ])
    expect(issues).toMatchObject([
      { id: 'duplicate:2026-10-19:auth-api', kind: 'duplicate', action: 'Dropped' },
    ])
  })

  it('quarantines the unknown case variant without changing the known service row', () => {
    const raw = usageDay('2026-11-03').filter(({ service }) => service !== 'ledger')
    const search = raw.find(({ service }) => service === 'search')!
    const { rows, issues } = cleanUsage([{ ...search, service: 'Search', requests: 900 }, ...raw])

    expect(rows).toEqual(cleanUsage(raw).rows)
    expect(issues.find(({ kind }) => kind === 'unknown-service')).toMatchObject({
      id: 'unknown-service:2026-11-03:Search',
      action: 'Quarantined',
      detail: "Excluded 'Search' (a case variant of search, which already has a row that day) from all totals without merging or reassigning it, with ledger (no row that day) listed as a possible match.",
    })
  })

  it('keeps the first row when another row for the service-day conflicts', () => {
    const raw = usageDay()
    const first = raw[0]
    const { rows, issues } = cleanUsage([...raw, { ...first, requests: 900 }])

    expect(rows).toEqual(cleanUsage(raw).rows)
    expect(issues).toMatchObject([
      { id: 'conflict:2026-10-19:auth-api', kind: 'conflict', action: 'Kept first row' },
    ])
  })

  it('leaves a missing service-day empty and sorts the observed rows', () => {
    const { rows, issues } = cleanUsage([
      ...usageDay('2026-10-20'),
      ...usageDay().filter(({ service }) => service !== 'web-gateway'),
      ...usageDay('2026-10-18'),
    ])

    expect(rows.filter(({ service }) => service === 'web-gateway').map(({ date }) => date))
      .toEqual(['2026-10-18', '2026-10-20'])
    const keys = rows.map(({ date, service }) => `${date}:${service}`)
    expect(keys).toEqual([...keys].sort())
    expect(issues).toMatchObject([
      { id: 'missing-day:2026-10-19:web-gateway', kind: 'missing-day', action: 'Left a gap' },
    ])
  })

  it('keeps the row and its other metrics when p95 is null', () => {
    const raw = usageDay().map((row) =>
      row.service === 'auth-api' ? { ...row, p95_ms: null } : row,
    )
    const { rows, issues } = cleanUsage(raw)

    expect(rows.find(({ service }) => service === 'auth-api')).toMatchObject({
      p95Ms: null, requests: 100, errors: 2, costCents: 1235,
    })
    expect(issues).toMatchObject([
      { id: 'null-p95:2026-10-19:auth-api', kind: 'null-p95', action: 'Kept row' },
    ])
  })

  it('excludes negative cost from spend and records the original amount', () => {
    const raw = usageDay().map((row) =>
      row.service === 'search' ? { ...row, cost_usd: -12.34 } : row,
    )
    const { rows, issues } = cleanUsage(raw)

    expect(rows.find(({ service }) => service === 'search')).toMatchObject({
      p95Ms: 150, requests: 100, errors: 2, costCents: null,
    })
    expect(issues).toMatchObject([
      {
        id: 'negative-cost:2026-10-19:search',
        kind: 'negative-cost',
        action: 'Excluded from spend',
        detail: 'Excluded the -12.34 USD charge from spend and marked it "needs billing check".',
      },
    ])
  })

  it('cleans the full usage file', () => {
    const { rows, issues } = cleanUsage(rawUsage)

    expect(rows).toHaveLength(239)
    expect(issues.map(({ id }) => id).sort()).toEqual([
      'duplicate:2026-10-12:payments-api',
      'missing-day:2026-10-19:web-gateway',
      'negative-cost:2026-10-09:search',
      'null-p95:2026-10-05:media-resize',
      'null-p95:2026-10-15:auth-api',
      'unknown-service:2026-10-19:Payments-API',
    ])
    expect(rows.find(({ date, service }) => date === '2026-10-09' && service === 'search'))
      .toMatchObject({ costCents: null })
    expect(rows.some(({ service }) => service === 'Payments-API')).toBe(false)
  })
})
