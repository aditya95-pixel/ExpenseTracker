# Deployment guide

The app deploys as **one Docker container on Render**, talking to **Neon Postgres**. The container runs the Express API
and also serves the built React app, so the browser sees a single origin (no CORS, and the httpOnly session cookie just
works).

```mermaid
flowchart LR
  U["Browser"] -- "HTTPS" --> R
  subgraph R ["Render web service (Docker)"]
    direction TB
    E["Express<br/>/api/* → API<br/>everything else → React app"]
  end
  R -- "pooled connection (app)<br/>direct connection (migrations)" --> N[("Neon Postgres<br/>production branch")]
  GH["GitHub: push to main"] -- "CI passes" --> R
```

**Delivery flow:** push to `main` → GitHub Actions runs server, client, end-to-end and Docker jobs → if all pass, Render
builds the image and deploys it (`autoDeployTrigger: checksPass` in [render.yaml](../render.yaml)). On start, the container
applies pending database migrations, then boots. Failing checks mean nothing ships.

## What was verified locally vs. what the first deploy will prove

| Verified on a dev machine | Only provable on GitHub / Render |
|---|---|
| Compiled server in `NODE_ENV=production` with the real DB: secure cookies, strict CSP, SPA deep links, JSON 404s, rate limiting per client IP, log redaction | The `Dockerfile` itself (Docker is not installed locally): the **Docker** CI job builds and smoke-tests it on every push |
| Full browser suite against the single-origin server (26 tests) | Graceful SIGTERM shutdown (not testable on Windows): the Docker CI job checks it |
| Refuses to boot with a missing or weak `JWT_SECRET` | Render-specific behaviour (Blueprint, health checks, TLS, cold starts) |

If the first Render deploy fails, open **Logs** in Render and compare with *Troubleshooting* below.

## One-time setup

### 1. Separate your databases (important)

Until now everything used a single Neon database, including the test suites, which create and delete rows. Production
should never share a database with tests.

1. In the [Neon console](https://console.neon.tech) open your project → **Branches**. The default branch (called
   `production`) will be the live database.
2. **Create a branch** named `dev` from it.
3. For each branch, copy two connection strings from **Connect**: the **pooled** one (host contains `-pooler`) and the
   **direct** one (toggle *Connection pooling* off).
4. Put the **`dev`** strings in your local `server/.env` (`DATABASE_URL` = pooled, `DIRECT_URL` = direct). Keep the
   **`production`** strings for Render in step 3. Never paste either into chat, a commit or an issue.

### 2. Push the repository to GitHub

Make sure the **CI** workflow is green on `main` (all four jobs). `CLAUDE.md` is gitignored by your choice, so it stays local.

### 3. Create the Render service from the Blueprint

1. [Render dashboard](https://dashboard.render.com) → **New** → **Blueprint** → connect your GitHub repository.
2. Render reads [render.yaml](../render.yaml) and shows one web service, `expense-tracker`.
3. It asks for the values marked `sync: false`. Enter the **production** branch strings:
   - `DATABASE_URL`: pooled connection string
   - `DIRECT_URL`: direct connection string
4. `JWT_SECRET` is generated for you. **Apply**. The first build takes a few minutes (it compiles the client and API).
5. When it shows **Live**, open the `https://expense-tracker-xxxx.onrender.com` URL Render gives you.

> The free plan sleeps the service after ~15 minutes without traffic; the next request takes roughly 30-60 seconds.
> To avoid that, point a free uptime monitor (e.g. UptimeRobot) at `/api/health` every 5 minutes.

### 4. Verify the deployment

Replace `$URL` with your Render URL.

| Check | Expected |
|---|---|
| `$URL/api/health` | `{"status":"ok"}` |
| `$URL/api/health/ready` | `{"status":"ok"}` (proves the database connection and migrations) |
| `$URL/` | The app loads; refreshing on `/expenses` works |
| Register, add a category and an expense | Dashboard updates; stay logged in after a refresh |
| `$URL/api/docs/` | Swagger UI |
| Browser dev tools → Application → Cookies | `token` is `HttpOnly`, `Secure`, `SameSite=Lax` |

## Day-to-day

- **Deploy:** merge/push to `main`. Pull requests run CI but never deploy.
- **Rollback:** Render → the service → **Events**/**Deploys** → pick the previous successful deploy → **Rollback**.
  Migrations are forward-only, so keep schema changes backward compatible (add columns/tables first, remove them in a
  later release) or a rolled-back app may meet a newer schema.
- **Logs:** Render → **Logs**. They are JSON lines; filter on `"level":50` for errors. Cookies and auth headers are
  redacted, and `/api/health` is not logged.
- **Schema changes:** create a migration locally (`npm run db:migrate` against the `dev` branch), commit the generated
  folder in `server/prisma/migrations/`. The container applies it on the next deploy.
- **Rotate `JWT_SECRET`:** change it in Render's environment. Everyone is logged out, which is the intended effect.
- **Backups:** Neon keeps a short point-in-time restore window on the free plan; check your plan's retention and export
  important data (`pg_dump` against the *direct* URL) if you care about it.

## Environment variables

| Variable | Where | Notes |
|---|---|---|
| `NODE_ENV` | `render.yaml` | `production`: enables fail-fast config, secure cookies, trusted proxy |
| `DATABASE_URL` | Render dashboard | Neon **pooled** URL. Required in production |
| `DIRECT_URL` | Render dashboard | Neon **direct** URL, used only by `prisma migrate deploy` |
| `JWT_SECRET` | generated | ≥ 32 chars and not the dev default, otherwise the app refuses to start |
| `TRUST_PROXY` | `render.yaml` | `1`: one proxy (Render) sits in front; needed so rate limits see real client IPs |
| `PORT` | injected by Render | The app listens on it (fallback 4000) |
| `STATIC_DIR` | `Dockerfile` | Where the built React app lives in the image (`/app/public`) |
| `LOG_LEVEL` | optional | `info` by default |

## Run the production image locally (needs Docker)

```bash
docker build -t expense-tracker .
docker run --rm -p 4000:4000 \
  -e DATABASE_URL="<dev pooled url>" -e DIRECT_URL="<dev direct url>" \
  -e JWT_SECRET="$(openssl rand -hex 32)" expense-tracker
# open http://localhost:4000
```

Without Docker you can still run the same shape: `cd client && npm run build`, then
`cd server && npm run build && NODE_ENV=production STATIC_DIR=../client/dist JWT_SECRET=<32+ chars> node dist/index.js`.

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| Deploy fails with `Invalid environment configuration` | A required variable is missing or weak. The message names it (usually `DATABASE_URL` or `JWT_SECRET`) |
| `P1001: Can't reach database server` | Wrong host or missing `?sslmode=require`; copy the string again from Neon's **Connect** dialog |
| Migration step hangs or fails on locks | `DIRECT_URL` points at the **pooled** host; it must be the direct one (no `-pooler`) |
| Health check fails, deploy rolls back | Check Logs for the boot error; `healthCheckPath` is `/api/health` and the app must listen on Render's `PORT` |
| Logged out immediately / cookie missing | You are on `http://`; the cookie is `Secure` and only works over HTTPS (Render's URL is HTTPS) |
| Blank page + `Content Security Policy` errors in the console | Something loads an external or inline script. The CSP is intentionally strict; self-host the asset (see `client/public/theme-init.js`) |
| First request after idle takes ~1 minute | Free-tier cold start (see the uptime-monitor tip above) |
