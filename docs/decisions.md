# Design decisions

Short ADR-style notes: what was chosen, why, and the trade-off. Useful interview talking points.

## 1. Money as integer cents
Floats cannot represent most decimal amounts exactly (0.1 + 0.2). `amountCents Int` keeps sums exact; formatting happens
only in the UI. Trade-off: currencies with different minor units need a per-currency exponent (stored `currency` column).

## 2. JWT in an httpOnly cookie (not localStorage)
JS cannot read the cookie, so an XSS bug cannot exfiltrate the token. `sameSite=lax` blocks cross-site POSTs (CSRF),
`secure` in production. Trade-off: stateless JWTs cannot be revoked before expiry; mitigated by a 7-day lifetime.
Next step if needed: short-lived access token plus a refresh-token table.

## 3. Login does not reveal which emails exist
Wrong password and unknown email return the identical 401, and a bcrypt compare against a dummy hash runs for unknown
emails so response timing matches. Registration still reveals duplicates (409), an accepted UX trade-off.

## 4. Unique constraint as the source of truth for duplicate emails
Registration relies on the DB unique index and maps Prisma `P2002` to 409, instead of check-then-insert, which races
under concurrent sign-ups.

## 5. In-memory rate limiter
`express-rate-limit` default store, fine for one instance. With multiple instances each has its own counters, so the
effective limit multiplies; move to a Redis store at that point.

## 6. Pooled vs direct Postgres URLs
Neon's pooler (PgBouncer) serves app traffic and suits serverless connection limits. Migrations need a direct
connection, hence `DATABASE_URL` and `DIRECT_URL`.

## 7. Keyset (cursor) pagination instead of OFFSET
`OFFSET n` scans and discards n rows, so deep pages get slower, and inserts during scrolling cause skipped or
duplicated rows. We order by `(date desc, id desc)`; the id breaks ties on same-day expenses so order is total and
deterministic. The cursor encodes the last row's `(date, id)` and the next page is
`date < d OR (date = d AND id < i)`, served by the `(userId, date desc)` index. We fetch `limit + 1` rows to know if
another page exists without a COUNT. Trade-off: no jump-to-page-N, which an infinite-scroll expense list doesn't need.

## 8. Ownership enforced inside the query, 404 for foreign rows
Mutations use `updateMany/deleteMany({ where: { id, userId } })` so the ownership check and the write are one atomic
statement (no check-then-act race). Foreign ids return 404 rather than 403 so attackers can't tell which ids exist.
A client-supplied `categoryId` is verified to belong to the caller, which stops attaching expenses to another user's
category (an IDOR through a foreign key).

## 9. Category delete: explicit check plus FK RESTRICT
Deleting a category with expenses is blocked (409) instead of cascading, because silently deleting financial history is
the worse failure. The service checks first for a clean error and the database FK is the backstop for races.

## 10. Analytics aggregated in SQL, not in JavaScript
Totals, per-category breakdowns and monthly series use `GROUP BY` through `$queryRaw`, so Postgres returns a handful
of rows instead of the server loading every expense and reducing in memory. Values are bound with `Prisma.sql`
parameters (no string concatenation, so no SQL injection). Monthly uses `generate_series` + `LEFT JOIN` so months
with no spending come back as zero and charts have no gaps.
Gotchas: Prisma binds JS numbers as `bigint` (needed an `::int` cast for `make_interval`), and `SUM()` returns BigInt.

## 11. Aggregations are per currency
Summing INR and USD together is meaningless, so analytics filter to a single `currency` (default INR) instead of
pretending to convert. Real multi-currency support would need stored FX rates per date.

## 12. OpenAPI generated from the Zod schemas, plus contract tests
Hand-written API docs go stale. Request schemas in the spec are the same Zod objects the routes validate with
(`@asteasolutions/zod-to-openapi`), and response schemas live in `server/src/openapi/schemas.ts`. A contract test then
parses real responses from every endpoint against those schemas and checks each status code is documented, and a second
test calls every documented operation to prove the route still exists. Docs can therefore only drift if CI goes red.
Trade-off: the reverse (a new route nobody documented) is not detected automatically; that needs a router-introspection
test or a code-first framework.

## 13. Strict date and currency input (found while generating the docs)
Generating the spec exposed that `z.coerce.date()` runs `new Date(x)` on anything: `null`, `0`, `true` and `false` all
became 1970-01-01 and an expense dated 1970 was accepted, as was `from=0` in a filter. Dates are now an ISO date or
datetime string validated first, then converted (`isoDateInput`). Currency was any 3 characters, but the client formats
with `Intl.NumberFormat`, which throws on a malformed code and would crash the dashboard, so it is now exactly 3 letters,
upper-cased. Lesson: coercion is convenient but is a validation bypass when the input is untrusted.

## 14. Docs mounted before helmet
Swagger UI needs inline scripts, which helmet's default Content-Security-Policy blocks. Rather than loosening the policy
globally, only the two read-only documentation routes are mounted ahead of helmet; every API route keeps the strict
policy, and a test asserts both (docs have no CSP header, `/api/health` does).

## 15. E2E tests run against the production build
A Vite dev server compiles modules on first request, so a cold start with several parallel browsers made lazy-loaded
routes slow enough to fail 5-second assertions (7 of 20 tests, only on a cold cache). The suite now serves `vite build`
output with `vite preview`: faster, deterministic, and it tests the bundle that actually ships.

## 16. One container serves the API and the SPA (single origin)
The Express app also serves the built React app, with `index.html` as the fallback for client-side routes. One origin
means no CORS configuration, no cross-site cookie rules (`SameSite=None`) and no second deployment to keep in sync with
the API version. Trade-off: static files are served by Node instead of a CDN, and the client and API cannot scale
independently. For this app's traffic that is the right simplicity; the first thing to change at scale is a CDN in front.

## 17. Production config has no defaults for secrets
Development gets a convenient default `JWT_SECRET`; production gets none, and the app **refuses to boot** if
`DATABASE_URL` is missing or `JWT_SECRET` is short or equals the development default (32 characters, so a length check
alone would have accepted it; found while writing the test). A misconfigured deploy fails loudly at startup instead of
running with a guessable signing key.

## 18. Trust exactly one proxy hop
Behind Render's load balancer the socket address is the proxy's, so without `trust proxy` the rate limiter would count
all visitors as one client and lock everyone out together. `trust proxy` is set to `1` (not `true`, which would let a
client spoof its address with its own `X-Forwarded-For`). Verified against the compiled server: 20 requests from one
forwarded IP, then 429; 22 different forwarded IPs, no 429.

## 19. Liveness and readiness are different probes
`/api/health` only proves the process is up and is what the host restarts on, so a database blip cannot cause a restart
loop. `/api/health/ready` runs `SELECT 1` and returns 503 when the database is unreachable; it is for monitoring and
checks that migrations/credentials work after a deploy.

## 20. Migrations run when the container starts
`prisma migrate deploy` runs before the server starts, so schema and code always ship together and the repo is the single
source of truth. Prisma takes an advisory lock, so two instances starting together do not corrupt each other. Trade-offs:
a bad migration delays boot (the health check then fails and the old version keeps serving), and rollbacks need
backward-compatible migrations (expand, then contract) because migrations only go forward. This is also why `prisma` (the
CLI) is a production dependency.

## 21. Strict CSP in production, so no inline scripts
Helmet's default policy sends `script-src 'self'`. The theme bootstrap (which prevents a light/dark flash) used to be an
inline script and would have been blocked, silently breaking the theme in production but not in development. It is now
an external same-origin file that is still render-blocking. Browser tests that run against the single-origin server fail on
any CSP violation, and reintroducing the inline script makes them fail with the browser's own error.

## 22. Verifying a Dockerfile without Docker installed
The dev machine has no Docker, so a CI job builds the image on every push, runs it exactly as Render does
(`NODE_ENV=production`, migrations at start) against a Postgres service, and smoke-tests it: health, readiness, the SPA,
deep links, JSON 404s, security headers, non-root user, a real write, refusal to boot with a weak secret, and a clean
SIGTERM shutdown. The shutdown path cannot be tested on Windows (no SIGTERM delivery to Node), so CI is its only check.

## 23. Subcategories as a separate table, optional on expenses
A subcategory (Home -> Electricity bill) is its own `Subcategory` row owned by a category, with a unique name per category,
and `Expense.subcategoryId` is nullable. Considered a self-referencing `Category.parentId`, but that allows unlimited depth,
makes "category" queries and analytics ambiguous (is a parent's total its own or its children's?), and weakens the
`(userId, name)` uniqueness. A separate table keeps exactly two levels and leaves every existing category aggregate
untouched. Ownership has no `userId` column: it is derived through the parent category, so every query filters on
`category: { userId }`. The invariant "the subcategory belongs to the expense's category" is enforced in the service on
create and update (moving an expense to another category without picking a subcategory clears the old one), with a
Restrict foreign key as the backstop, mirroring how categories with expenses cannot be deleted. The migration is purely
additive (a new table and a nullable column), so it is safe for the expand-then-contract deploy flow.
