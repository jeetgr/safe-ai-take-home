# Service usage

This is the page an operations lead opens first to see which services need attention. It compares the latest week with the week before, then shows reliability, latency, spend, and data issues for eight services using the bundled usage snapshot.

## Run

Use Node.js 24 or run on Node.js 22.12+ within the 22.x line. Node.js 26 also works. Run from the repository root.

```sh
npm install && npm start
```

Open [localhost:3000](http://localhost:3000). The app reads the bundled `service-usage.json` snapshot and requires no database, Docker, or environment variables.

- `npm run dev` starts the development server.
- `npm test` runs the Vitest suite.

## API

`GET /api/usage` accepts optional `service`, `from`, and `to` parameters. Omit `service` for all eight services or use a known lowercase label. Dates are inclusive and must use `YYYY-MM-DD`. Missing bounds default to the start or end of the latest seven-day window, respectively.

```text
GET /api/usage?service=search&from=2026-10-24&to=2026-10-30
```

The response includes resolved filters, the latest data date, attention comparisons, range metrics, and all data issues. Money values include cents and formatted USD strings. Invalid services, invalid dates, and reversed ranges return HTTP 400 with an `errors` array of readable messages. A valid range with no rows returns HTTP 200 with an empty service summary.

## What the numbers mean

| Number | Meaning and decision |
|---|---|
| Needs attention | Compare the latest seven calendar days with the preceding seven. Flag error rate if it rises by at least **0.5 percentage points** and reaches **1.5×** its prior value. From a zero baseline, use the percentage-point threshold alone. Flag worst daily p95 if it rises by at least **100 ms** and reaches **1.5×** its prior value. Either signal can flag a service. Each signal requires **six usable days in each window**. A usable day has positive requests for error rate or a recorded p95 for latency. Use the flag to decide which service to investigate first. |
| Error rate | Total errors divided by total requests in the selected range. Weighting by traffic keeps low-volume days from dominating the rate. Use the result to judge reliability and the highest-rate service to choose where to look next. |
| Worst daily p95 | The highest recorded daily p95 in the range, with its service and date. The maximum points to the worst observed day. Averaging daily percentiles can hide a spike and cannot recover the range p95. Use the source to find traces to inspect. |
| Spend | Sum of valid costs in the selected range. Use it to identify which services account for the most recorded spend. |
| Cost per 1,000 requests | Valid cost divided by the requests on those same rows, multiplied by 1,000. Use it to compare service costs after accounting for traffic. |

## Data issues

The 241 source records yield 239 usage rows and six issues. The issue panel always covers the full file.

| Issue | What the app does and why |
|---|---|
| Oct 12 `payments-api` duplicate | Keeps one copy so its activity counts once. |
| Oct 19 `Payments-API` label | Quarantines the row and excludes it from all totals. `payments-api` already has a row that day, and the missing `web-gateway` row is only a possible match. |
| Oct 19 `web-gateway` gap | Leaves the service-day missing so an absent measurement never counts as zero usage. |
| Missing p95 on Oct 5 (`media-resize`) and Oct 15 (`auth-api`) | Skips the missing values for latency and keeps the rest of each row. |
| Negative Oct 9 `search` cost | Flags the −$130.28 charge for a billing check and excludes it from spend. Its requests still count for reliability and traffic, and are excluded from the unit-cost denominator. |
| Conflicting service-day rows (none in this file) | Keeps the first record and flags the later conflicting record so the service-day counts once. |

## Assumptions

- “Today” is the latest date in the data. The attention windows stay anchored there when the selected date range changes.
- Each service maps to one region, so the data has one row per service per day.
- Source dates are calendar days with no timezone or reporting cutoff specified.

## Where I stopped

The app uses a bundled snapshot. Once data arrives daily, I’d switch the loader to PostgreSQL via Prisma. I’d add a daily trend chart, use real latency histograms to calculate a range p95, and confirm the identity of the `Payments-API` row with the data owner.
