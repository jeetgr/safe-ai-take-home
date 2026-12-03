import { createFileRoute } from '@tanstack/react-router'
import { Dashboard, FilterError } from '#/components/usage-dashboard'
import { getUsageDashboard } from '#/lib/usage/dashboard'
import { usageSearchMessages, usageSearchSchema } from '#/lib/usage/search'
import type { UsageSearch } from '#/lib/usage/search'

type DashboardSearch = UsageSearch & { validationErrors?: string[] }

export const Route = createFileRoute('/')({
  validateSearch: (search): DashboardSearch => {
    const result = usageSearchSchema.safeParse(search)
    return result.success
      ? { ...result.data, validationErrors: undefined }
      : { validationErrors: usageSearchMessages(result.error) }
  },
  loaderDeps: ({ search: { service, from, to, validationErrors } }) => ({
    filters: { service, from, to },
    validationErrors,
  }),
  loader: ({ deps }) => deps.validationErrors
    ? { ok: false as const, messages: deps.validationErrors }
    : getUsageDashboard({ data: deps.filters }),
  component: Home,
})

function Home() {
  const result = Route.useLoaderData()
  const navigate = Route.useNavigate()

  if (!result.ok) return <FilterError messages={result.messages} />
  return <Dashboard data={result.data} onFilter={(search) => void navigate({ search })} />
}
