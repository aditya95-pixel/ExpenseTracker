import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../app.js';
import { prisma } from '../../db.js';

// Integration tests hit the real database. Every email carries this unique prefix so the
// cleanup below only ever deletes rows created by this run.
const prefix = `test-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${prefix}-${n}@example.com`;
const password = 'correct-horse-battery';
const app = createApp();

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  await prisma.$disconnect();
});

describe('auth', () => {
  it('registers, sets an httpOnly cookie, and never returns the hash', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: email('a'), password });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe(email('a'));
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    expect(res.headers['set-cookie'][0]).toMatch(/token=.*HttpOnly/i);
  });

  it('normalizes email case and rejects duplicates with 409', async () => {
    await request(app).post('/api/auth/register').send({ email: email('b'), password });
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: email('b').toUpperCase(), password });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('rejects invalid input with 400 and field details', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'nope', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual(['email', 'password']);
  });

  it('logs in and reaches /me with the session cookie', async () => {
    await request(app).post('/api/auth/register').send({ email: email('c'), password });
    const agent = request.agent(app);
    const login = await agent.post('/api/auth/login').send({ email: email('c'), password });
    expect(login.status).toBe(200);
    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(email('c'));
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    await request(app).post('/api/auth/register').send({ email: email('d'), password });
    const wrong = await request(app).post('/api/auth/login').send({ email: email('d'), password: 'wrong-password' });
    const unknown = await request(app).post('/api/auth/login').send({ email: email('nobody'), password });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('protects /me without a cookie and rejects a tampered token', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const res = await request(app).get('/api/auth/me').set('Cookie', 'token=garbage');
    expect(res.status).toBe(401);
  });

  it('logout clears the session', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({ email: email('e'), password });
    expect((await agent.post('/api/auth/logout')).status).toBe(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('returns a JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
