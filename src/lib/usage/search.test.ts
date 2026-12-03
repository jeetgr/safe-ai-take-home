import { describe, expect, it } from 'vitest'
import { resolveUsageSearch, usageSearchSchema } from './search.ts'

describe('usageSearchSchema', () => {
  it('accepts optional filters, a known service, and a valid leap day', () => {
    expect(usageSearchSchema.parse({})).toEqual({})
    expect(usageSearchSchema.parse({
      service: 'search', from: '2024-02-29', to: '2024-02-29',
    })).toEqual({ service: 'search', from: '2024-02-29', to: '2024-02-29' })
  })

  it.each([
    { service: 'Payments-API' },
    { service: 'unknown' },
    { from: '2026-10-1' },
    { from: '2026-02-29' },
    { to: '2026-04-31' },
    { to: '2026-10-30T00:00:00Z' },
    { from: '2026-10-30', to: '2026-10-29' },
  ])('rejects invalid filters %j', (search) => {
    expect(usageSearchSchema.safeParse(search).success).toBe(false)
  })
})

describe('resolveUsageSearch', () => {
  it('defaults to the last seven calendar days in the dataset', () => {
    expect(resolveUsageSearch({}, '2026-11-03'))
      .toEqual({ success: true, data: { from: '2026-10-28', to: '2026-11-03' } })
  })

  it('preserves explicit dates and validates the range after applying defaults', () => {
    const historical = { from: '2026-10-01', to: '2026-10-10' }
    expect(resolveUsageSearch(historical, '2026-10-30'))
      .toEqual({ success: true, data: historical })
    expect(resolveUsageSearch({ from: '2026-10-28' }, '2026-10-30'))
      .toEqual({ success: true, data: { from: '2026-10-28', to: '2026-10-30' } })
    expect(resolveUsageSearch({ to: '2026-10-05' }, '2026-10-30')).toMatchObject({
      success: false,
      error: { issues: [{ path: ['to'], message: 'End date must be on or after the start date.' }] },
    })
  })
})
