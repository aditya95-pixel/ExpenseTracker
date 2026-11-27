import { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import type { MonthlyQuery, RangeQuery } from './analytics.schemas.js';

// All aggregation happens in Postgres: only the small result set crosses the wire, never every expense row.
// Values are always bound as parameters via Prisma.sql, never string-concatenated.
// SUM() of integers is BIGINT in Postgres (returned as BigInt by Prisma); cents totals fit safely in a JS number.

function rangeFilter(userId: string, q: RangeQuery) {
  const parts = [Prisma.sql`e."userId" = ${userId}`, Prisma.sql`e."currency" = ${q.currency}`];
  if (q.from) parts.push(Prisma.sql`e."date" >= ${q.from}`);
  if (q.to) parts.push(Prisma.sql`e."date" <= ${q.to}`);
  return Prisma.join(parts, ' AND ');
}

export async function summary(userId: string, q: RangeQuery) {
  const [row] = await prisma.$queryRaw<{ total: bigint; count: bigint }[]>`
    SELECT COALESCE(SUM(e."amountCents"), 0) AS total, COUNT(*) AS count
    FROM "Expense" e
    WHERE ${rangeFilter(userId, q)}`;
  const total = Number(row.total);
  const count = Number(row.count);
  return { currency: q.currency, totalCents: total, count, averageCents: count ? Math.round(total / count) : 0 };
}

export async function byCategory(userId: string, q: RangeQuery) {
  const rows = await prisma.$queryRaw<{ id: string; name: string; color: string; total: bigint; count: bigint }[]>`
    SELECT c."id", c."name", c."color", SUM(e."amountCents") AS total, COUNT(*) AS count
    FROM "Expense" e
    JOIN "Category" c ON c."id" = e."categoryId"
    WHERE ${rangeFilter(userId, q)}
    GROUP BY c."id", c."name", c."color"
    ORDER BY total DESC, c."name" ASC`;
  const grand = rows.reduce((s, r) => s + Number(r.total), 0);
  return {
    currency: q.currency,
    categories: rows.map((r) => ({
      categoryId: r.id,
      name: r.name,
      color: r.color,
      totalCents: Number(r.total),
      count: Number(r.count),
      share: grand ? Number((Number(r.total) / grand).toFixed(4)) : 0,
    })),
  };
}

// generate_series produces every month in the window, so months with no spending come back as 0
// and the chart never has gaps. Months are calendar months in UTC (dates are stored without a timezone).
export async function monthly(userId: string, q: MonthlyQuery) {
  const rows = await prisma.$queryRaw<{ month: string; total: bigint; count: bigint }[]>`
    WITH months AS (
      SELECT generate_series(
        date_trunc('month', now() AT TIME ZONE 'UTC') - make_interval(months => (${q.months - 1})::int),
        date_trunc('month', now() AT TIME ZONE 'UTC'),
        interval '1 month'
      ) AS m
    )
    SELECT to_char(months.m, 'YYYY-MM') AS month,
           COALESCE(SUM(e."amountCents"), 0) AS total,
           COUNT(e."id") AS count
    FROM months
    LEFT JOIN "Expense" e
      ON e."userId" = ${userId}
     AND e."currency" = ${q.currency}
     AND e."date" >= months.m
     AND e."date" < months.m + interval '1 month'
    GROUP BY months.m
    ORDER BY months.m ASC`;
  return {
    currency: q.currency,
    months: rows.map((r) => ({ month: r.month, totalCents: Number(r.total), count: Number(r.count) })),
  };
}
