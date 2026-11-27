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
