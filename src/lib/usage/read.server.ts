import rawUsage from '../../../service-usage.json'
import { cleanUsage } from './clean.ts'
import type { CleanUsageResult } from './clean.ts'

const snapshot = cleanUsage(rawUsage)

export function readUsage(): CleanUsageResult {
  return snapshot
}
