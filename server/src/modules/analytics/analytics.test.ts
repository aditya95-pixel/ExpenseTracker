import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../app.js';
import { prisma } from '../../db.js';

const prefix = `test-${randomUUID().slice(0, 8)}`;
const app = createApp();
const password = 'correct-horse-battery';

let user: ReturnType<typeof request.agent>;
let other: ReturnType<typeof request.agent>;

// Dates relative to "now" (UTC mid-month) so the monthly window assertions hold whenever the suite runs.
const now = new Date();
const monthsAgo = (n: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - n, 15)).toISOString();
const ym = (iso: string) => iso.slice(0, 7);

async function signUp(name: string) {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({ email: `${prefix}-${name}@example.com`, password });
  return agent;
}

beforeAll(async () => {
  user = await signUp('user');
  other = await signUp('other');
  const food = (await user.post('/api/categories').send({ name: 'Food' })).body.category.id;
  const rent = (await user.post('/api/categories').send({ name: 'Rent' })).body.category.id;
  const otherCat = (await other.post('/api/categories').send({ name: 'Misc' })).body.category.id;

  const add = (agent: typeof user, categoryId: string, amountCents: number, date: string, currency?: string) =>
    agent.post('/api/expenses').send({ categoryId, amountCents, date, ...(currency && { currency }) });

  await add(user, food, 1000, monthsAgo(0));
  await add(user, food, 500, monthsAgo(0));
  await add(user, rent, 20000, monthsAgo(2));
  await add(user, food, 999, monthsAgo(0), 'USD'); // different currency: excluded from INR totals
  await add(other, otherCat, 777777, monthsAgo(0)); // other user's data must never leak in
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  await prisma.$disconnect();
});

describe('analytics', () => {
  it('requires auth', async () => {
    expect((await request(app).get('/api/analytics/summary')).status).toBe(401);
  });

  it('summarizes only the caller’s expenses in the requested currency', async () => {
    const res = await user.get('/api/analytics/summary');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ currency: 'INR', totalCents: 21500, count: 3, averageCents: 7167 });

    const usd = await user.get('/api/analytics/summary').query({ currency: 'usd' });
    expect(usd.body).toMatchObject({ currency: 'USD', totalCents: 999, count: 1 });
  });

  it('respects the date range', async () => {
    const res = await user.get('/api/analytics/summary').query({ from: monthsAgo(1) });
    expect(res.body).toMatchObject({ totalCents: 1500, count: 2 });
  });

  it('returns an empty summary instead of null for a user with no data', async () => {
    const empty = await signUp('empty');
    const res = await empty.get('/api/analytics/summary');
    expect(res.body).toEqual({ currency: 'INR', totalCents: 0, count: 0, averageCents: 0 });
  });

  it('groups by category, biggest first, with shares', async () => {
    const res = await user.get('/api/analytics/by-category');
    expect(res.body.categories.map((c: { name: string }) => c.name)).toEqual(['Rent', 'Food']);
    expect(res.body.categories[0]).toMatchObject({ totalCents: 20000, count: 1 });
    expect(res.body.categories[0].color).toMatch(/^#[0-9a-f]{6}$/);
    expect(res.body.categories[1]).toMatchObject({ totalCents: 1500, count: 2 });
    const shares = res.body.categories.map((c: { share: number }) => c.share);
    expect(shares[0] + shares[1]).toBeCloseTo(1, 3);
  });

  it('returns a gap-free monthly series, oldest first', async () => {
    const res = await user.get('/api/analytics/monthly').query({ months: 3 });
    expect(res.body.months).toEqual([
      { month: ym(monthsAgo(2)), totalCents: 20000, count: 1 },
      { month: ym(monthsAgo(1)), totalCents: 0, count: 0 },
      { month: ym(monthsAgo(0)), totalCents: 1500, count: 2 },
    ]);
  });

  it('validates query params', async () => {
    expect((await user.get('/api/analytics/monthly').query({ months: 100 })).status).toBe(400);
    expect((await user.get('/api/analytics/summary').query({ currency: 'RUPEES' })).status).toBe(400);
    expect((await user.get('/api/analytics/summary').query({ from: '2026-06-01', to: '2026-01-01' })).status).toBe(400);
  });
});
