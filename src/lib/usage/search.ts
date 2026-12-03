import { z } from 'zod'
import { KNOWN_SERVICES } from './clean.ts'
import { shiftDate } from './dates.ts'

export const usageSearchSchema = z.object({
  service: z.enum(KNOWN_SERVICES, 'Choose a known service.').optional(),
  from: z.iso.date('Use a valid calendar date in YYYY-MM-DD format.').optional(),
  to: z.iso.date('Use a valid calendar date in YYYY-MM-DD format.').optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  path: ['to'],
  message: 'End date must be on or after the start date.',
})

export type UsageSearch = z.infer<typeof usageSearchSchema>

export function resolveUsageSearch(search: UsageSearch, latestDate: string) {
  const from = search.from ?? shiftDate(latestDate, -6)
  const to = search.to ?? latestDate
  const result = usageSearchSchema.safeParse({ ...search, from, to })
  if (!result.success) return result
  return { success: true as const, data: { ...result.data, from, to } }
}

export function usageSearchMessages(error: z.ZodError): string[] {
  return error.issues.map(({ path, message }) =>
    path.length ? `${path.join('.')}: ${message}` : message,
  )
}
