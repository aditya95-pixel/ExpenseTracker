import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../app.js';
import { prisma } from '../../db.js';

const prefix = `test-${randomUUID().slice(0, 8)}`;
const app = createApp();
const password = 'correct-horse-battery';

let alice: ReturnType<typeof request.agent>;
let bob: ReturnType<typeof request.agent>;
let food: string;
let travel: string;

async function signUp(name: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({ email: `${prefix}-${name}@example.com`, password });
  expect(res.status).toBe(201);
  return agent;
}
const addExpense = (agent: typeof alice, body: object) => agent.post('/api/expenses').send(body);

beforeAll(async () => {
  alice = await signUp('alice');
  bob = await signUp('bob');
  food = (await alice.post('/api/categories').send({ name: 'Food' })).body.category.id;
  travel = (await alice.post('/api/categories').send({ name: 'Travel' })).body.category.id;
});

afterAll(async () => {
  // Cascades to categories and expenses.
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  await prisma.$disconnect();
});

describe('auth required', () => {
  it('rejects unauthenticated access', async () => {
    expect((await request(app).get('/api/expenses')).status).toBe(401);
    expect((await request(app).get('/api/categories')).status).toBe(401);
  });
});

describe('categories', () => {
  it('rejects duplicate names per user but allows the same name for another user', async () => {
    const dup = await alice.post('/api/categories').send({ name: 'Food' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('CATEGORY_EXISTS');
    expect((await bob.post('/api/categories').send({ name: 'Food' })).status).toBe(201);
  });

  it('assigns each new category the least-used palette colour', async () => {
    const dana = await signUp('dana');
    const colors: string[] = [];
    for (const name of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) {
      colors.push((await dana.post('/api/categories').send({ name })).body.category.color);
    }
    expect(new Set(colors.slice(0, 6)).size).toBe(6); // first six are all distinct
    expect(colors[6]).toBe(colors[0]); // the seventh wraps around to the start of the palette
    expect((await dana.get('/api/categories')).body.categories[0].color).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('only lists the caller’s categories, sorted by name', async () => {
    const res = await alice.get('/api/categories');
    expect(res.body.categories.map((c: { name: string }) => c.name)).toEqual(['Food', 'Travel']);
  });

  it('refuses to delete a category that still has expenses', async () => {
    const cat = (await alice.post('/api/categories').send({ name: 'Temp' })).body.category.id;
    await addExpense(alice, { amountCents: 100, categoryId: cat, date: '2026-01-01' });
    const res = await alice.delete(`/api/categories/${cat}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CATEGORY_IN_USE');
  });

  it('cannot modify another user’s category', async () => {
    expect((await bob.patch(`/api/categories/${food}`).send({ name: 'Hacked' })).status).toBe(404);
    expect((await bob.delete(`/api/categories/${food}`)).status).toBe(404);
  });
});

describe('expense CRUD', () => {
  it('creates, reads, updates and deletes', async () => {
    const created = await addExpense(alice, { amountCents: 1999, categoryId: food, date: '2026-03-10', note: 'Lunch' });
    expect(created.status).toBe(201);
    const id = created.body.expense.id;
    expect(created.body.expense).toMatchObject({ amountCents: 1999, currency: 'INR', category: { name: 'Food' } });

    expect((await alice.get(`/api/expenses/${id}`)).body.expense.note).toBe('Lunch');

    const patched = await alice.patch(`/api/expenses/${id}`).send({ amountCents: 2500, categoryId: travel });
    expect(patched.body.expense).toMatchObject({ amountCents: 2500, category: { name: 'Travel' } });

    expect((await alice.delete(`/api/expenses/${id}`)).status).toBe(204);
    expect((await alice.get(`/api/expenses/${id}`)).status).toBe(404);
  });

  it('validates input', async () => {
    const bad = await addExpense(alice, { amountCents: 12.5, categoryId: 'nope', date: 'not-a-date' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual([
      'amountCents',
      'categoryId',
      'date',
    ]);
    expect((await addExpense(alice, { amountCents: -5, categoryId: food, date: '2026-01-01' })).status).toBe(400);
    expect((await alice.patch(`/api/expenses/${randomUUID()}`).send({})).status).toBe(400);
  });
});

describe('ownership isolation', () => {
  it('hides and protects other users’ expenses with 404', async () => {
    const id = (await addExpense(alice, { amountCents: 500, categoryId: food, date: '2026-02-01' })).body.expense.id;
    expect((await bob.get(`/api/expenses/${id}`)).status).toBe(404);
    expect((await bob.patch(`/api/expenses/${id}`).send({ amountCents: 1 })).status).toBe(404);
    expect((await bob.delete(`/api/expenses/${id}`)).status).toBe(404);
    expect((await alice.get(`/api/expenses/${id}`)).status).toBe(200);
  });

  it('rejects using another user’s category', async () => {
    const res = await addExpense(bob, { amountCents: 500, categoryId: food, date: '2026-02-01' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_CATEGORY');
  });
});

describe('listing', () => {
  // A fresh user so counts are exact. Six expenses; two share a date to exercise the id tiebreaker.
  const dates = ['2026-05-05', '2026-05-04', '2026-05-04', '2026-05-03', '2026-05-02', '2026-05-01'];
  let carol: typeof alice;
  let carolFood: string;
  let carolTravel: string;

  beforeAll(async () => {
    carol = await signUp('carol');
    carolFood = (await carol.post('/api/categories').send({ name: 'Food' })).body.category.id;
    carolTravel = (await carol.post('/api/categories').send({ name: 'Travel' })).body.category.id;
    for (const [i, date] of dates.entries()) {
      await addExpense(carol, { amountCents: 100 + i, categoryId: i % 2 ? carolTravel : carolFood, date });
    }
  });

  it('pages through everything exactly once, newest first', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res: request.Response = await carol.get('/api/expenses').query({ limit: 2, ...(cursor && { cursor }) });
      expect(res.status).toBe(200);
      seen.push(...res.body.items.map((e: { id: string }) => e.id));
      cursor = res.body.nextCursor;
      pages++;
    } while (cursor);

    expect(pages).toBe(3);
    expect(new Set(seen).size).toBe(6);
    const all = (await carol.get('/api/expenses')).body.items;
    expect(seen).toEqual(all.map((e: { id: string }) => e.id));
    const times = all.map((e: { date: string }) => Date.parse(e.date));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it('returns no cursor on the last page', async () => {
    const res = await carol.get('/api/expenses').query({ limit: 6 });
    expect(res.body.items).toHaveLength(6);
    expect(res.body.nextCursor).toBeNull();
  });

  it('filters by category and by date range', async () => {
    const byCat = await carol.get('/api/expenses').query({ categoryId: carolTravel });
    expect(byCat.body.items).toHaveLength(3);

    const byDate = await carol.get('/api/expenses').query({ from: '2026-05-03', to: '2026-05-04T23:59:59Z' });
    expect(byDate.body.items).toHaveLength(3);
  });

  it('rejects bad cursors, bad limits and inverted ranges', async () => {
    expect((await carol.get('/api/expenses').query({ cursor: 'garbage' })).body.error.code).toBe('INVALID_CURSOR');
    expect((await carol.get('/api/expenses').query({ limit: 1000 })).status).toBe(400);
    expect((await carol.get('/api/expenses').query({ from: '2026-06-01', to: '2026-01-01' })).status).toBe(400);
  });

  it('never leaks other users’ expenses into a list', async () => {
    const res = await bob.get('/api/expenses');
    expect(res.body.items).toEqual([]);
  });
});

describe('subcategories', () => {
  const today = '2026-11-27';
  let home: string;
  let groceries: string;
  let cabs: string; // belongs to `travel`, used to test mismatches

  beforeAll(async () => {
    home = (await alice.post('/api/categories').send({ name: 'Home' })).body.category.id;
    groceries = (await alice.post(`/api/categories/${home}/subcategories`).send({ name: 'Groceries' })).body.subcategory.id;
    cabs = (await alice.post(`/api/categories/${travel}/subcategories`).send({ name: 'Cabs' })).body.subcategory.id;
  });

  it('lists subcategories nested under their category, sorted by name', async () => {
    await alice.post(`/api/categories/${home}/subcategories`).send({ name: 'Electricity bill' });
    const cat = (await alice.get('/api/categories')).body.categories.find((c: { id: string }) => c.id === home);
    expect(cat.subcategories.map((s: { name: string }) => s.name)).toEqual(['Electricity bill', 'Groceries']);
  });

  it('rejects duplicate names within a category but allows them across categories', async () => {
    const dup = await alice.post(`/api/categories/${home}/subcategories`).send({ name: 'Groceries' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('SUBCATEGORY_EXISTS');
    expect((await alice.post(`/api/categories/${food}/subcategories`).send({ name: 'Groceries' })).status).toBe(201);
  });

  it("hides other users' categories and subcategories (404)", async () => {
    expect((await bob.post(`/api/categories/${home}/subcategories`).send({ name: 'x' })).status).toBe(404);
    expect((await bob.patch(`/api/categories/${home}/subcategories/${groceries}`).send({ name: 'x' })).status).toBe(404);
    expect((await bob.delete(`/api/categories/${home}/subcategories/${groceries}`)).status).toBe(404);
  });

  it('stores an optional subcategory on an expense and returns it', async () => {
    const withSub = await addExpense(alice, { amountCents: 500, categoryId: home, subcategoryId: groceries, date: today });
    expect(withSub.status).toBe(201);
    expect(withSub.body.expense.subcategory).toEqual({ id: groceries, name: 'Groceries' });
    const without = await addExpense(alice, { amountCents: 500, categoryId: home, date: today });
    expect(without.body.expense.subcategory).toBeNull();
  });

  it('rejects a subcategory from another category or another user', async () => {
    const wrongCat = await addExpense(alice, { amountCents: 500, categoryId: home, subcategoryId: cabs, date: today });
    expect(wrongCat.status).toBe(400);
    expect(wrongCat.body.error.code).toBe('INVALID_SUBCATEGORY');
    const bobHome = (await bob.post('/api/categories').send({ name: 'Home' })).body.category.id;
    const crossUser = await addExpense(bob, { amountCents: 500, categoryId: bobHome, subcategoryId: groceries, date: today });
    expect(crossUser.status).toBe(400);
  });

  it('validates on update, clears with null, and drops the old one when the category changes', async () => {
    const id = (await addExpense(alice, { amountCents: 500, categoryId: home, subcategoryId: groceries, date: today })).body.expense.id;
    // A bad pairing against the existing category is rejected.
    expect((await alice.patch(`/api/expenses/${id}`).send({ subcategoryId: cabs })).status).toBe(400);
    // Changing only the category clears the now-foreign subcategory.
    const moved = await alice.patch(`/api/expenses/${id}`).send({ categoryId: travel });
    expect(moved.body.expense.subcategory).toBeNull();
    // Changing both together works, and null clears it explicitly.
    const both = await alice.patch(`/api/expenses/${id}`).send({ categoryId: travel, subcategoryId: cabs });
    expect(both.body.expense.subcategory.id).toBe(cabs);
    const cleared = await alice.patch(`/api/expenses/${id}`).send({ subcategoryId: null });
    expect(cleared.body.expense.subcategory).toBeNull();
  });

  it('refuses to delete a subcategory that still has expenses, then allows it once unused', async () => {
    const sub = (await alice.post(`/api/categories/${home}/subcategories`).send({ name: 'Temp' })).body.subcategory.id;
    const exp = (await addExpense(alice, { amountCents: 100, categoryId: home, subcategoryId: sub, date: today })).body.expense.id;
    const blocked = await alice.delete(`/api/categories/${home}/subcategories/${sub}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('SUBCATEGORY_IN_USE');
    await alice.delete(`/api/expenses/${exp}`);
    expect((await alice.delete(`/api/categories/${home}/subcategories/${sub}`)).status).toBe(204);
  });
});
