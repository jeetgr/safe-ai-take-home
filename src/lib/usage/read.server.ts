import { readFile } from 'node:fs/promises'
import { cleanUsage } from './clean.ts'
import type { CleanUsageResult, RawUsageRow } from './clean.ts'

let snapshot: Promise<CleanUsageResult> | undefined

export function readUsage(): Promise<CleanUsageResult> {
  snapshot ??= readFile('service-usage.json', 'utf8').then((source) => {
    const rows: RawUsageRow[] = JSON.parse(source)
    return cleanUsage(rows)
  })

  return snapshot
}
