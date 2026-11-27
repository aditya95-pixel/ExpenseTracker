# Expense Tracker

A full-stack expense tracker with authentication, categorised spending, cursor-paginated history, SQL-backed
analytics and a light/dark UI.

| Dark | Light |
|---|---|
| ![Dashboard in dark mode](docs/images/dashboard-dark.png) | ![Dashboard in light mode](docs/images/dashboard-light.png) |

## Features

- Sign up / log in with an httpOnly-cookie session (JWT), bcrypt-hashed passwords, rate-limited auth endpoints
- Expense CRUD with categories, notes and dates; filter by category and date range; "load more" pagination
- Dashboard: total, count, average, top category, 6-month trend and per-category breakdown for a chosen period
- Light and dark themes (persisted, follows the OS by default, no flash on load)
- Responsive down to phone width

## Tech stack

| Layer | Tech |
|---|---|
| Client | React 19, TypeScript, Vite, Tailwind CSS v4, React Router, TanStack Query, Recharts |
| Server | Node.js, Express 5, TypeScript, Zod, Prisma, JWT, bcryptjs, helmet |
| Database | PostgreSQL (Neon in development) |
| Testing | Vitest + Supertest (API integration), Vitest + Testing Library (UI), Playwright (end-to-end) |
| CI | GitHub Actions: server, client and end-to-end jobs, each with a throwaway Postgres container |

## Architecture

```mermaid
flowchart LR
  Browser["React SPA<br/>(TanStack Query)"] -- "/api, httpOnly cookie" --> API["Express API"]
  subgraph API_internals [Server]
    direction TB
    MW["helmet, CORS, rate limit,<br/>requireAuth"] --> Routes["routes<br/>(Zod validation)"] --> Services["services<br/>(business rules)"] --> Prisma["Prisma Client"]
  end
  API --- MW
  Prisma --> DB[("PostgreSQL")]
```

- **Layering:** `routes` validate input and call `services`; only services talk to the database. Errors are thrown as
  `AppError` and rendered by one central handler, so every failure has the same JSON shape.
- **Ownership:** every query includes the caller's `userId` in its `WHERE`, so one user can never read or change
  another's rows. Foreign ids return 404.
- **Money** is stored as integer cents, never floats.
- **Pagination** is keyset-based on `(date, id)`, backed by a composite index.
- **Analytics** are computed with SQL `GROUP BY` / `generate_series`, not in JavaScript.

The reasoning behind these (and the trade-offs) is written up in [docs/decisions.md](docs/decisions.md).

## Getting started

Requirements: Node 22+ and a PostgreSQL database (a free [Neon](https://neon.tech) project works well).

```bash
# 1. Server
cd server
cp .env.example .env        # fill in DATABASE_URL, DIRECT_URL, JWT_SECRET
npm install
npx prisma migrate deploy   # apply migrations
npm run dev                 # API on http://localhost:4000

# 2. Client (new terminal)
cd client
npm install
npm run dev                 # http://localhost:5173 (proxies /api to :4000)
```

### Scripts

| Where | Command | What it does |
|---|---|---|
| `server/` | `npm run dev` / `build` / `start` | Watch mode / compile / run compiled |
| `server/` | `npm test` / `npm run typecheck` | Integration tests / type check |
| `server/` | `npm run db:migrate` | Create and apply a dev migration |
| `client/` | `npm run dev` / `build` / `preview` | Dev server / production build / preview |
| `client/` | `npm test` / `npm run typecheck` | Unit and component tests / type check |

### End-to-end tests

```bash
cd e2e
npm install
npx playwright install chromium   # one-time browser download
npm test                          # starts its own API (:4100) and client (:5273), then runs the browser tests
```

The suite drives a real browser through sign-up/login, the expense lifecycle (including the dashboard updating),
filtering, "Load more" pagination, category rules, cross-user data isolation, theming and the phone layout.
It uses separate ports and `NODE_ENV=test` (which disables the auth rate limiter), so it can run next to your normal dev
servers. Every account it creates has an `e2e-` email prefix and is deleted when the run finishes.

### Unit and integration tests

The server tests run against the database in `DATABASE_URL`. Each test file tags its rows with a random prefix and
deletes only those rows afterwards. Prefer pointing `DATABASE_URL` at a dev or branch database, not production data.

## API overview

All routes except `/api/health` and `/api/auth/register|login` require the session cookie. Errors look like
`{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [...] } }`.

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/register`, `/login`, `/logout` | Sets or clears the session cookie |
| GET | `/api/auth/me` | Current user |
| GET, POST | `/api/categories` | List / create (colour auto-assigned) |
| PATCH, DELETE | `/api/categories/:id` | Rename / delete (409 if it still has expenses) |
| GET | `/api/expenses` | `limit`, `cursor`, `categoryId`, `from`, `to` → `{ items, nextCursor }` |
| POST | `/api/expenses` | `{ amountCents, categoryId, date, note? }` |
| GET, PATCH, DELETE | `/api/expenses/:id` | One expense |
| GET | `/api/analytics/summary`, `/by-category` | `from`, `to`, `currency` |
| GET | `/api/analytics/monthly` | `months` (1–24), gap-filled |

## Project layout

```
client/   React app (pages, components, lib/ for API hooks, theme, auth)
server/   Express API (src/modules/<feature>/{routes,schemas,service,test}), Prisma schema + migrations
e2e/      Playwright end-to-end tests (+ a screenshot helper in tools/)
docs/     Design decisions and screenshots
```

## Roadmap

Budgets and alerts, recurring expenses, CSV import/export, idempotency keys on create, Redis-backed rate limiting,
OpenAPI docs, deployment.
