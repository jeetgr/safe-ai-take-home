import { Link } from '@tanstack/react-router'
import type { FormEvent } from 'react'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Input } from '#/components/ui/input'
import { NativeSelect, NativeSelectOption } from '#/components/ui/native-select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#/components/ui/table'
import { KNOWN_SERVICES } from '#/lib/usage/clean'
import type { readUsageDashboard } from '#/lib/usage/read.server'
import type { UsageSearch } from '#/lib/usage/search'

type DashboardData = Extract<ReturnType<typeof readUsageDashboard>, { ok: true }>['data']

const number = new Intl.NumberFormat('en-US')
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const percent = new Intl.NumberFormat('en-US', {
  style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2,
})

function formatRate(rate: number | null) {
  return rate === null ? '—' : percent.format(rate / 100)
}

function formatP95(value: number | null) {
  return value === null ? '—' : `${number.format(value)} ms`
}

export function FilterError({ messages }: { messages: string[] }) {
  return (
    <main className="min-h-screen bg-slate-50 px-5 py-12 text-slate-950">
      <div className="mx-auto max-w-xl space-y-5">
        <h1 className="text-3xl font-semibold tracking-tight">Service usage</h1>
        <Alert variant="destructive">
          <AlertTitle>Check the URL filters</AlertTitle>
          <AlertDescription>
            <ul className="list-disc space-y-1 pl-4">
              {messages.map((message) => <li key={message}>{message}</li>)}
            </ul>
          </AlertDescription>
        </Alert>
        <Link to="/" search={{}} className="font-medium text-teal-800 underline underline-offset-4">
          Reset filters
        </Link>
      </div>
    </main>
  )
}

function Filters({ filters, onFilter }: {
  filters: DashboardData['filters']
  onFilter: (search: UsageSearch) => void
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    onFilter({
      service: KNOWN_SERVICES.find((service) => fields.get('service') === service),
      from: String(fields.get('from') ?? '') || undefined,
      to: String(fields.get('to') ?? '') || undefined,
    })
  }

  return (
    <form
      key={JSON.stringify(filters)}
      onSubmit={submit}
      aria-label="Filter usage"
      className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap"
    >
      <label className="col-span-2 grid gap-1.5 text-sm font-medium">
        Service
        <NativeSelect name="service" defaultValue={filters.service ?? ''} className="w-full sm:w-44">
          <NativeSelectOption value="">All services</NativeSelectOption>
          {KNOWN_SERVICES.map((service) => (
            <NativeSelectOption key={service} value={service}>{service}</NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        From
        <Input name="from" type="date" defaultValue={filters.from ?? ''} className="min-w-0 bg-white sm:w-37" />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        To
        <Input name="to" type="date" defaultValue={filters.to ?? ''} className="min-w-0 bg-white sm:w-37" />
      </label>
      <Button type="submit" className="col-span-2 bg-teal-800 text-white hover:bg-teal-900">
        Apply filters
      </Button>
    </form>
  )
}

function Attention({ attention }: { attention: DashboardData['attention'] }) {
  const { windows, services } = attention
  const flagged = services.filter(({ reasons }) => reasons.length > 0)
  const stable = services.filter(({ status }) => status === 'stable')
  const incomplete = services.filter(({ errorRate, worstP95 }) =>
    errorRate.status === 'insufficient data' || worstP95.status === 'insufficient data',
  )

  return (
    <section aria-labelledby="attention-heading">
      <Card className="gap-4 border-slate-200 shadow-sm">
        <CardHeader>
          <h2 id="attention-heading" className="text-xl font-semibold tracking-tight">Needs attention</h2>
          {windows && (
            <p className="text-sm text-slate-600">
              {windows.recent.from} – {windows.recent.to} vs. {windows.previous.from} – {windows.previous.to}
            </p>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {flagged.length > 0 ? (
            <ul className="space-y-2">
              {flagged.map(({ service, errorRate, worstP95, reasons }) => (
                <li key={service} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
                  <span className="font-semibold text-slate-950">{service}</span>
                  <Badge className="bg-amber-100 text-amber-950">Worsening</Badge>
                  <span className={reasons.includes('error-rate') ? 'text-sm font-medium text-amber-950' : 'text-sm text-slate-700'}>
                    Error rate {formatRate(errorRate.previous)} → {formatRate(errorRate.recent)}
                  </span>
                  <span className={reasons.includes('worst-p95') ? 'text-sm font-medium text-amber-950' : 'text-sm text-slate-700'}>
                    Worst p95 {worstP95.previous === null ? '—' : number.format(worstP95.previous)} → {formatP95(worstP95.recent)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-700">No services crossed the attention thresholds.</p>
          )}
          {stable.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-sm font-medium text-slate-700">Stable</span>
              {stable.map(({ service }) => <Badge key={service} variant="secondary">{service}</Badge>)}
            </div>
          )}
          {incomplete.map(({ service, errorRate, worstP95 }) => (
            <p key={service} className="text-sm text-slate-700">
              <strong>{service}</strong> has insufficient data
              {errorRate.status === 'insufficient data' && (
                <> for error rate ({errorRate.recentDays} vs. {errorRate.previousDays} usable days)</>
              )}
              {worstP95.status === 'insufficient data' && (
                <>{errorRate.status === 'insufficient data' ? ' and' : ''} for p95 ({worstP95.recentDays} vs. {worstP95.previousDays} usable days)</>
              )}.
            </p>
          ))}
        </CardContent>
      </Card>
    </section>
  )
}

function RangeSummary({ summary, filters }: {
  summary: DashboardData['summary']
  filters: DashboardData['filters']
}) {
  const { overall, byService } = summary
  const peak = overall.worstP95Source
  const highestErrorRate = overall.highestErrorRateService
  const cards = [
    {
      title: 'Error rate',
      value: formatRate(overall.errorRate),
      detail: highestErrorRate
        ? `Highest service rate · ${highestErrorRate.service} (${formatRate(highestErrorRate.errorRate)})`
        : null,
    },
    {
      title: 'Worst daily p95',
      value: formatP95(overall.worstP95),
      detail: peak ? `${peak.service} · ${shortDate.format(new Date(peak.date))}` : null,
    },
    { title: 'Spend', value: overall.spendFormatted ?? '—' },
  ]

  return (
    <section aria-labelledby="range-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="range-heading" className="text-xl font-semibold tracking-tight">Selected range</h2>
        {filters.from && filters.to && <p className="text-sm text-slate-600">{filters.from} – {filters.to}</p>}
      </div>
      {byService.length === 0 ? (
        <Alert>
          <AlertTitle>No usage in this range</AlertTitle>
          <AlertDescription>Choose a different date range or service.</AlertDescription>
        </Alert>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {cards.map(({ title, value, detail }) => (
              <Card key={title} className="gap-2 border-slate-200 py-4 shadow-sm">
                <CardHeader><CardTitle className="text-sm font-medium text-slate-600">{title}</CardTitle></CardHeader>
                <CardContent>
                  <p className="text-3xl font-semibold tracking-tight tabular-nums text-slate-950">{value}</p>
                  {detail && <p className="mt-1 text-sm text-slate-600">{detail}</p>}
                </CardContent>
              </Card>
            ))}
          </div>
          <Card className="gap-3 border-slate-200 shadow-sm">
            <CardHeader><h3 id="service-table-heading" className="font-semibold">Per-service usage</h3></CardHeader>
            <CardContent>
              <Table aria-labelledby="service-table-heading">
                <TableHeader>
                  <TableRow>
                    <TableHead>Service</TableHead>
                    {['Requests', 'Error rate', 'Worst p95', 'Spend', 'Cost per 1k requests', 'Days of data'].map((column) => (
                      <TableHead key={column} className="text-right">{column}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {byService.map((row) => (
                    <TableRow key={row.service} className="tabular-nums">
                      <TableCell className="font-medium">{row.service}</TableCell>
                      <TableCell className="text-right">{number.format(row.requests)}</TableCell>
                      <TableCell className="text-right">{formatRate(row.errorRate)}</TableCell>
                      <TableCell className="text-right">{formatP95(row.worstP95)}</TableCell>
                      <TableCell className="text-right">{row.spendFormatted ?? '—'}</TableCell>
                      <TableCell className="text-right">{row.costPer1kFormatted ?? '—'}</TableCell>
                      <TableCell className="text-right">{row.daysWithData}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </section>
  )
}

const issueLabels = {
  duplicate: 'Duplicate',
  'unknown-service': 'Unknown label',
  'missing-day': 'Missing day',
  'null-p95': 'Missing p95',
  'negative-cost': 'Negative cost',
  conflict: 'Conflict',
} satisfies Record<DashboardData['issues'][number]['kind'], string>

function Issues({ issues }: { issues: DashboardData['issues'] }) {
  return (
    <section aria-labelledby="issues-heading">
      <Card className="gap-4 border-slate-200 shadow-sm">
        <CardHeader>
          <h2 id="issues-heading" className="text-xl font-semibold tracking-tight">Data issues handled</h2>
        </CardHeader>
        <CardContent>
          {issues.length === 0 ? <p className="text-sm text-slate-600">No data issues found.</p> : (
            <ul className="divide-y divide-slate-200">
              {issues.map(({ id, kind, date, serviceLabel, detail }) => (
                <li key={id} className="grid gap-2 py-3 first:pt-0 last:pb-0 md:grid-cols-[7rem_6rem_8rem_1fr] md:items-baseline md:gap-3">
                  <Badge variant="secondary">{issueLabels[kind]}</Badge>
                  <time dateTime={date} className="text-sm tabular-nums text-slate-600">{date}</time>
                  <span className="text-sm font-medium">{serviceLabel}</span>
                  <p className="text-sm text-slate-700">{detail}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  )
}

export function Dashboard({ data, onFilter }: {
  data: DashboardData
  onFilter: (search: UsageSearch) => void
}) {
  return (
    <main className="min-h-screen border-t-4 border-teal-800 bg-slate-50 text-slate-950">
      <div className="mx-auto max-w-6xl space-y-7 px-4 py-7 sm:px-6 sm:py-9">
        <header className="flex flex-wrap items-end justify-between gap-5 border-b border-slate-200 pb-5">
          <div className="space-y-1">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Service usage</h1>
            <p className="text-sm text-slate-600">
              {data.latestDate ? <>Data as of <time dateTime={data.latestDate}>{data.latestDate}</time></> : 'No usage data'}
            </p>
          </div>
          <Filters filters={data.filters} onFilter={onFilter} />
        </header>
        <Attention attention={data.attention} />
        <RangeSummary filters={data.filters} summary={data.summary} />
        <Issues issues={data.issues} />
      </div>
    </main>
  )
}
