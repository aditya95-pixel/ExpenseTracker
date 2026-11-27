import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { Validator } from '@seriousme/openapi-schema-validator';
import { createApp } from '../app.js';
import { prisma } from '../db.js';
import { spec } from './spec.js';
import {
  CategoryEnvelope,
  CategoryListEnvelope,
  CategoryTotalsSchema,
  ErrorSchema,
  ExpenseEnvelope,
  ExpensePageSchema,
  HealthSchema,
  MonthlyTotalsSchema,
  SummarySchema,
  UserEnvelope,
} from './schemas.js';

const prefix = `test-${randomUUID().slice(0, 8)}`;
const app = createApp();
const password = 'correct-horse-battery';
const paths = spec.paths as Record<string, Record<string, { responses: Record<string, unknown> }>>;

let agent: ReturnType<typeof request.agent>;
let categoryId: string;

// Asserts the status code we got back is one the spec documents for that operation.
function documented(method: string, template: string, status: number) {
  const op = paths[template]?.[method.toLowerCase()];
  expect(op, `${method} ${template} is not in the spec`).toBeDefined();
  expect(Object.keys(op.responses), `${method} ${template} returned undocumented status ${status}`).toContain(String(status));
}

beforeAll(async () => {
  agent = request.agent(app);
  await agent.post('/api/auth/register').send({ email: `${prefix}@example.com`, password });
  categoryId = (await agent.post('/api/categories').send({ name: 'Food' })).body.category.id;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  await prisma.$disconnect();
});

describe('the spec itself', () => {
  it('is a valid OpenAPI 3.1 document', async () => {
    const result = await new Validator().validate(JSON.parse(JSON.stringify(spec)));
    expect(result.valid, JSON.stringify(result.errors)).toBe(true);
  });

  it('documents the cookie security scheme and marks protected operations', () => {
    expect((spec as any).components.securitySchemes.cookieAuth).toMatchObject({ type: 'apiKey', in: 'cookie', name: 'token' });
    const secured = (p: string, m: string) => (paths[p][m] as any).security;
    expect(secured('/api/expenses', 'get')).toEqual([{ cookieAuth: [] }]);
    expect(secured('/api/auth/login', 'post')).toEqual([]);
  });

  it('every documented operation exists on the server (docs cannot describe routes that are gone)', async () => {
    // Own session: the loop below calls POST /auth/logout, which would otherwise sign out the shared agent.
    const probe = request.agent(app);
    await probe.post('/api/auth/register').send({ email: `${prefix}-probe@example.com`, password });

    for (const [template, ops] of Object.entries(paths)) {
      for (const method of Object.keys(ops)) {
        const url = template.replace('{id}', randomUUID());
        const res = await (probe as any)[method](url).send({});
        // An unknown route returns the router-level 404; a real route returns anything else (400/404 for the id, etc.).
        expect(res.body?.error?.message, `${method.toUpperCase()} ${template}`).not.toBe('Route not found');
      }
    }
  });
});

describe('contract: real responses match the documented schemas', () => {
  it('system health probes', async () => {
    const live = await request(app).get('/api/health');
    documented('get', '/api/health', live.status);
    expect(HealthSchema.parse(live.body).status).toBe('ok');

    const ready = await request(app).get('/api/health/ready'); // hits the real database
    documented('get', '/api/health/ready', ready.status);
    expect(HealthSchema.parse(ready.body).status).toBe('ok');
  });

  it('auth', async () => {
    const a = request.agent(app);
    const reg = await a.post('/api/auth/register').send({ email: `${prefix}-auth@example.com`, password });
    documented('post', '/api/auth/register', reg.status);
    UserEnvelope.parse(reg.body);

    const me = await a.get('/api/auth/me');
    documented('get', '/api/auth/me', me.status);
    UserEnvelope.parse(me.body);

    const login = await a.post('/api/auth/login').send({ email: `${prefix}-auth@example.com`, password });
    documented('post', '/api/auth/login', login.status);
    UserEnvelope.parse(login.body);

    const out = await a.post('/api/auth/logout');
    documented('post', '/api/auth/logout', out.status);
  });

  it('categories', async () => {
    const created = await agent.post('/api/categories').send({ name: 'Travel' });
    documented('post', '/api/categories', created.status);
    CategoryEnvelope.parse(created.body);

    const list = await agent.get('/api/categories');
    documented('get', '/api/categories', list.status);
    CategoryListEnvelope.parse(list.body);

    const renamed = await agent.patch(`/api/categories/${created.body.category.id}`).send({ name: 'Trips' });
    documented('patch', '/api/categories/{id}', renamed.status);
    CategoryEnvelope.parse(renamed.body);

    const del = await agent.delete(`/api/categories/${created.body.category.id}`);
    documented('delete', '/api/categories/{id}', del.status);
  });

  it('expenses', async () => {
    const created = await agent.post('/api/expenses').send({ categoryId, amountCents: 4200, date: '2026-03-01', note: 'x' });
    documented('post', '/api/expenses', created.status);
    const { expense } = ExpenseEnvelope.parse(created.body);

    const list = await agent.get('/api/expenses').query({ limit: 1 });
    documented('get', '/api/expenses', list.status);
    ExpensePageSchema.parse(list.body);

    const one = await agent.get(`/api/expenses/${expense.id}`);
    documented('get', '/api/expenses/{id}', one.status);
    ExpenseEnvelope.parse(one.body);

    const patched = await agent.patch(`/api/expenses/${expense.id}`).send({ amountCents: 5000 });
    documented('patch', '/api/expenses/{id}', patched.status);
    expect(ExpenseEnvelope.parse(patched.body).expense.amountCents).toBe(5000);

    const del = await agent.delete(`/api/expenses/${expense.id}`);
    documented('delete', '/api/expenses/{id}', del.status);
  });

  it('analytics', async () => {
    await agent.post('/api/expenses').send({ categoryId, amountCents: 1000, date: new Date().toISOString() });

    const summary = await agent.get('/api/analytics/summary');
    documented('get', '/api/analytics/summary', summary.status);
    SummarySchema.parse(summary.body);

    const byCat = await agent.get('/api/analytics/by-category');
    documented('get', '/api/analytics/by-category', byCat.status);
    expect(CategoryTotalsSchema.parse(byCat.body).categories.length).toBeGreaterThan(0);

    const monthly = await agent.get('/api/analytics/monthly').query({ months: 3 });
    documented('get', '/api/analytics/monthly', monthly.status);
    expect(MonthlyTotalsSchema.parse(monthly.body).months).toHaveLength(3);
  });

  it('error responses all use the documented error shape and documented status codes', async () => {
    const cases: [string, string, request.Test, number][] = [
      ['post', '/api/auth/register', request(app).post('/api/auth/register').send({ email: 'bad', password: 'x' }), 400],
      ['get', '/api/auth/me', request(app).get('/api/auth/me'), 401],
      ['get', '/api/expenses/{id}', agent.get(`/api/expenses/${randomUUID()}`), 404],
      ['post', '/api/categories', agent.post('/api/categories').send({ name: 'Food' }), 409],
      ['get', '/api/expenses', agent.get('/api/expenses').query({ cursor: 'garbage' }), 400],
    ];
    for (const [method, template, pending, status] of cases) {
      const res = await pending;
      expect(res.status, `${method} ${template}`).toBe(status);
      ErrorSchema.parse(res.body);
      documented(method, template, res.status);
    }
  });
});

describe('input validation matches what the docs promise', () => {
  const base = () => ({ categoryId, amountCents: 100 });

  it('rejects dates that are not ISO strings (null/0/true used to silently become 1970-01-01)', async () => {
    for (const date of [null, 0, true, false, '0', 'tomorrow', '27/11/2026', 20261127]) {
      const res = await agent.post('/api/expenses').send({ ...base(), date });
      expect(res.status, `date=${JSON.stringify(date)}`).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('accepts ISO dates and datetimes (including offsets)', async () => {
    for (const date of ['2026-03-01', '2026-03-01T10:30:00Z', '2026-03-01T10:30:00.123Z', '2026-03-01T10:30:00+05:30']) {
      const res = await agent.post('/api/expenses').send({ ...base(), date });
      expect(res.status, `date=${date}`).toBe(201);
    }
  });

  it('rejects non-ISO values in date query filters', async () => {
    for (const q of [{ from: '0' }, { from: 'garbage' }, { to: '12345' }]) {
      expect((await agent.get('/api/expenses').query(q)).status, JSON.stringify(q)).toBe(400);
      expect((await agent.get('/api/analytics/summary').query(q)).status, JSON.stringify(q)).toBe(400);
    }
  });

  it('only accepts 3-letter currency codes, normalised to upper case', async () => {
    for (const currency of ['123', 'US', 'USDX', 'U$D', '']) {
      const res = await agent.post('/api/expenses').send({ ...base(), date: '2026-01-01', currency });
      expect(res.status, `currency=${currency}`).toBe(400);
    }
    const ok = await agent.post('/api/expenses').send({ ...base(), date: '2026-01-01', currency: 'usd' });
    expect(ok.status).toBe(201);
    expect(ok.body.expense.currency).toBe('USD');
    expect((await agent.get('/api/analytics/summary').query({ currency: '1ab' })).status).toBe(400);
  });
});

describe('documentation endpoints', () => {
  it('serves the raw spec as JSON', async () => {
    const res = await request(app).get('/api/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(Object.keys(res.body.paths)).toEqual(Object.keys(paths));
  });

  it('serves Swagger UI, without weakening the CSP on API routes', async () => {
    const ui = await request(app).get('/api/docs/');
    expect(ui.status).toBe(200);
    expect(ui.headers['content-type']).toMatch(/text\/html/);
    expect(ui.text).toContain('swagger-ui');

    // The docs skip helmet (Swagger UI needs inline scripts); real API routes must still get it.
    const health = await request(app).get('/api/health');
    expect(health.headers['content-security-policy']).toBeDefined();
    expect(ui.headers['content-security-policy']).toBeUndefined();
  });
});
