import { createServerFn } from '@tanstack/react-start'
import { readUsageDashboard } from './read.server.ts'
import type { UsageSearch } from './search.ts'

export const getUsageDashboard = createServerFn({ method: 'GET' })
  .validator((query: UsageSearch) => query)
  .handler(({ data }) => readUsageDashboard(data))
