import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { credentialsSchema } from '../modules/auth/auth.schemas.js';
import { categorySchema, idParam, subcategorySchema, subIdParam } from '../modules/categories/categories.schemas.js';
import { createExpenseSchema, listQuerySchema, updateExpenseSchema } from '../modules/expenses/expenses.schemas.js';
import { monthlyQuerySchema, rangeQuerySchema } from '../modules/analytics/analytics.schemas.js';
import {
  CategoryEnvelope,
  CategoryListEnvelope,
  CategoryTotalsSchema,
  SubcategoryEnvelope,
  ErrorSchema,
  ExpenseEnvelope,
  ExpensePageSchema,
  HealthSchema,
  MonthlyTotalsSchema,
  SummarySchema,
  UserEnvelope,
} from './schemas.js';

// The request schemas below are the SAME Zod objects the routes validate with, so documented inputs
// cannot drift from enforced inputs. Response schemas live in ./schemas.ts and are checked by contract tests.

const registry = new OpenAPIRegistry();
registry.registerComponent('securitySchemes', 'cookieAuth', { type: 'apiKey', in: 'cookie', name: 'token' });

const json = <T extends z.ZodType>(schema: T) => ({ 'application/json': { schema } });

const ERRORS = {
  400: 'Validation failed (`VALIDATION_ERROR`) or a malformed value (e.g. `INVALID_CURSOR`, `INVALID_CATEGORY`, `INVALID_SUBCATEGORY`).',
  401: 'Missing, invalid or expired session (`UNAUTHENTICATED`), or wrong credentials (`INVALID_CREDENTIALS`).',
  404: 'The resource does not exist or belongs to another user (`NOT_FOUND`).',
  409: 'Conflicts with existing data (`EMAIL_TAKEN`, `CATEGORY_EXISTS`, `CATEGORY_IN_USE`, `SUBCATEGORY_EXISTS`, `SUBCATEGORY_IN_USE`).',
  429: 'Too many attempts; try again later (`RATE_LIMITED`).',
} as const;

const errors = (...codes: (keyof typeof ERRORS)[]) =>
  Object.fromEntries(codes.map((c) => [c, { description: ERRORS[c], content: json(ErrorSchema) }]));

type Op = {
  method: 'get' | 'post' | 'patch' | 'delete';
  path: string;
  tag: string;
  summary: string;
  description?: string;
  auth?: boolean;
  request?: Parameters<OpenAPIRegistry['registerPath']>[0]['request'];
  ok: { status: 200 | 201 | 204; description: string; schema?: z.ZodType };
  errors: (keyof typeof ERRORS)[];
};

function route(op: Op) {
  registry.registerPath({
    method: op.method,
    path: op.path,
    tags: [op.tag],
    summary: op.summary,
    description: op.description,
    security: op.auth === false ? [] : [{ cookieAuth: [] }],
    request: op.request,
    responses: {
      [op.ok.status]: { description: op.ok.description, ...(op.ok.schema && { content: json(op.ok.schema) }) },
      ...errors(...(op.auth === false ? op.errors : [...new Set<keyof typeof ERRORS>([401, ...op.errors])])),
    },
  });
}

// The example sits on the media type (not the schema) so request schemas stay untouched and import-order independent.
const body = (schema: z.ZodType, example?: unknown) => ({
  body: { required: true, content: { 'application/json': { schema, ...(example !== undefined && { example }) } } },
});

const credentialsExample = { email: 'you@example.com', password: 'correct-horse-battery' };

// ---- System ------------------------------------------------------------------------------------
registry.registerPath({
  method: 'get', path: '/api/health', tags: ['System'], security: [],
  summary: 'Liveness probe',
  description: 'The process is up. No dependencies are checked, so a database outage never fails this (no restart loops).',
  responses: { 200: { description: 'Alive.', content: json(HealthSchema) } },
});
registry.registerPath({
  method: 'get', path: '/api/health/ready', tags: ['System'], security: [],
  summary: 'Readiness probe',
  description: 'Checks that the database is reachable (`SELECT 1`). Use this for monitoring; 503 means not ready to serve.',
  responses: {
    200: { description: 'Ready.', content: json(HealthSchema) },
    503: { description: 'The database is unreachable.', content: json(HealthSchema) },
  },
});

// ---- Auth --------------------------------------------------------------------------------------
route({
  method: 'post', path: '/api/auth/register', tag: 'Auth', auth: false,
  summary: 'Create an account',
  description: 'Creates the user and signs them in by setting an httpOnly `token` cookie. Rate limited.',
  request: body(credentialsSchema, credentialsExample),
  ok: { status: 201, description: 'Account created and signed in.', schema: UserEnvelope },
  errors: [400, 409, 429],
});
route({
  method: 'post', path: '/api/auth/login', tag: 'Auth', auth: false,
  summary: 'Log in',
  description: 'Sets the httpOnly `token` cookie. Wrong password and unknown email return the same 401. Rate limited.',
  request: body(credentialsSchema, credentialsExample),
  ok: { status: 200, description: 'Signed in.', schema: UserEnvelope },
  errors: [400, 401, 429],
});
route({
  method: 'post', path: '/api/auth/logout', tag: 'Auth', auth: false,
  summary: 'Log out',
  description: 'Clears the session cookie. Safe to call when already logged out.',
  ok: { status: 204, description: 'Signed out.' },
  errors: [],
});
route({
  method: 'get', path: '/api/auth/me', tag: 'Auth',
  summary: 'Current user',
  ok: { status: 200, description: 'The signed-in user.', schema: UserEnvelope },
  errors: [],
});

// ---- Categories --------------------------------------------------------------------------------
route({
  method: 'get', path: '/api/categories', tag: 'Categories',
  summary: 'List categories',
  description: "The caller's categories, sorted by name.",
  ok: { status: 200, description: 'Categories.', schema: CategoryListEnvelope },
  errors: [],
});
route({
  method: 'post', path: '/api/categories', tag: 'Categories',
  summary: 'Create a category',
  description: 'The server assigns the least-used colour from its palette.',
  request: body(categorySchema),
  ok: { status: 201, description: 'Created.', schema: CategoryEnvelope },
  errors: [400, 409],
});
route({
  method: 'patch', path: '/api/categories/{id}', tag: 'Categories',
  summary: 'Rename a category',
  request: { params: idParam, ...body(categorySchema) },
  ok: { status: 200, description: 'Renamed.', schema: CategoryEnvelope },
  errors: [400, 404, 409],
});
route({
  method: 'delete', path: '/api/categories/{id}', tag: 'Categories',
  summary: 'Delete a category',
  description: 'Refused with 409 `CATEGORY_IN_USE` while any expense still uses it, so financial history is never silently deleted.',
  request: { params: idParam },
  ok: { status: 204, description: 'Deleted.' },
  errors: [400, 404, 409],
});

route({
  method: 'post', path: '/api/categories/{id}/subcategories', tag: 'Categories',
  summary: 'Create a subcategory',
  description: 'Name must be unique within the category (409 `SUBCATEGORY_EXISTS`).',
  request: { params: idParam, ...body(subcategorySchema) },
  ok: { status: 201, description: 'Created.', schema: SubcategoryEnvelope },
  errors: [400, 404, 409],
});
route({
  method: 'patch', path: '/api/categories/{id}/subcategories/{subId}', tag: 'Categories',
  summary: 'Rename a subcategory',
  request: { params: subIdParam, ...body(subcategorySchema) },
  ok: { status: 200, description: 'Renamed.', schema: SubcategoryEnvelope },
  errors: [400, 404, 409],
});
route({
  method: 'delete', path: '/api/categories/{id}/subcategories/{subId}', tag: 'Categories',
  summary: 'Delete a subcategory',
  description: 'Refused with 409 `SUBCATEGORY_IN_USE` while any expense still uses it.',
  request: { params: subIdParam },
  ok: { status: 204, description: 'Deleted.' },
  errors: [400, 404, 409],
});

// ---- Expenses ----------------------------------------------------------------------------------
route({
  method: 'get', path: '/api/expenses', tag: 'Expenses',
  summary: 'List expenses (cursor pagination)',
  description:
    'Newest first, ordered by `(date desc, id desc)`. Pass the returned `nextCursor` as `cursor` to get the next page; ' +
    'it is `null` on the last page. Cursors are opaque; do not construct them.',
  request: { query: listQuerySchema },
  ok: { status: 200, description: 'A page of expenses.', schema: ExpensePageSchema },
  errors: [400],
});
route({
  method: 'post', path: '/api/expenses', tag: 'Expenses',
  summary: 'Create an expense',
  description: '`categoryId` must belong to the caller. Optional `subcategoryId` must belong to that category (400 `INVALID_SUBCATEGORY`); send `null` on update to clear it. `amountCents` is an integer in minor units.',
  request: body(createExpenseSchema, {
    amountCents: 123456,
    categoryId: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    date: '2026-11-27',
    note: 'Weekly groceries',
  }),
  ok: { status: 201, description: 'Created.', schema: ExpenseEnvelope },
  errors: [400],
});
route({
  method: 'get', path: '/api/expenses/{id}', tag: 'Expenses',
  summary: 'Get one expense',
  request: { params: idParam },
  ok: { status: 200, description: 'The expense.', schema: ExpenseEnvelope },
  errors: [400, 404],
});
route({
  method: 'patch', path: '/api/expenses/{id}', tag: 'Expenses',
  summary: 'Update an expense',
  description: 'Send only the fields to change; at least one is required.',
  request: { params: idParam, ...body(updateExpenseSchema) },
  ok: { status: 200, description: 'Updated.', schema: ExpenseEnvelope },
  errors: [400, 404],
});
route({
  method: 'delete', path: '/api/expenses/{id}', tag: 'Expenses',
  summary: 'Delete an expense',
  request: { params: idParam },
  ok: { status: 204, description: 'Deleted.' },
  errors: [400, 404],
});

// ---- Analytics ---------------------------------------------------------------------------------
route({
  method: 'get', path: '/api/analytics/summary', tag: 'Analytics',
  summary: 'Spending summary',
  description: 'Total, count and average for one currency, optionally within a date range. Aggregated in SQL.',
  request: { query: rangeQuerySchema },
  ok: { status: 200, description: 'Summary.', schema: SummarySchema },
  errors: [400],
});
route({
  method: 'get', path: '/api/analytics/by-category', tag: 'Analytics',
  summary: 'Spending by category',
  description: 'Biggest category first, with each category\'s share of the total.',
  request: { query: rangeQuerySchema },
  ok: { status: 200, description: 'Per-category totals.', schema: CategoryTotalsSchema },
  errors: [400],
});
route({
  method: 'get', path: '/api/analytics/monthly', tag: 'Analytics',
  summary: 'Monthly spending series',
  description: 'The last `months` calendar months (UTC), oldest first. Months with no spending are included with zero totals.',
  request: { query: monthlyQuerySchema },
  ok: { status: 200, description: 'Monthly totals.', schema: MonthlyTotalsSchema },
  errors: [400],
});

// ---- Document ----------------------------------------------------------------------------------
export function buildSpec() {
  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'Expense Tracker API',
      version: '1.0.0',
      description: [
        'REST API for the Expense Tracker.',
        '',
        '**Authentication:** sessions use an httpOnly `token` cookie. Call `POST /api/auth/login` (or register) first;',
        'the browser then sends the cookie automatically, so "Try it out" works on every other endpoint from this page.',
        '',
        '**Errors** always use the shape `{ "error": { "code", "message", "details?" } }`.',
        '',
        '**Money** is integer minor units (`amountCents`). Dates are ISO 8601; expense dates are stored as UTC midnight.',
      ].join('\n'),
    },
    servers: [{ url: '/', description: 'Same origin' }],
    tags: [
      { name: 'System', description: 'Health probes for hosts and monitoring' },
      { name: 'Auth', description: 'Accounts and sessions' },
      { name: 'Categories', description: 'Per-user spending categories' },
      { name: 'Expenses', description: 'Expense records with cursor pagination' },
      { name: 'Analytics', description: 'SQL-aggregated spending insights' },
    ],
  });
}

export const spec = buildSpec();
