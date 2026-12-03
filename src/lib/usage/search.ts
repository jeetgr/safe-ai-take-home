import { z } from 'zod'
import { KNOWN_SERVICES } from './clean.ts'
import { shiftDate } from './dates.ts'

export const usageSearchSchema = z.object({
  service: z.enum(KNOWN_SERVICES).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  path: ['to'],
  message: 'End date must be on or after the start date.',
})

export type UsageSearch = z.infer<typeof usageSearchSchema>

export function resolveUsageSearch(search: UsageSearch, latestDate: string) {
  const from = search.from ?? shiftDate(latestDate, -6)
  const to = search.to ?? latestDate
  usageSearchSchema.parse({ ...search, from, to })
  return { ...search, from, to }
}
