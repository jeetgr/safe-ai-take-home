import { createFileRoute } from '@tanstack/react-router'
import { readUsageDashboard } from '#/lib/usage/read.server.ts'

export const Route = createFileRoute('/api/usage')({
  server: {
    handlers: {
      GET: ({ request }) => {
        const result = readUsageDashboard(Object.fromEntries(new URL(request.url).searchParams))
        return result.ok
          ? Response.json(result.data)
          : Response.json({ errors: result.messages }, { status: 400 })
      },
    },
  },
})
