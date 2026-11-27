import { describe, it, expect, afterAll, vi } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApp } from './app.js';
import { DEV_JWT_SECRET, parseConfig } from './config.js';
import { prisma } from './db.js';

describe('config', () => {
  const prod = { NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:p@host/db', JWT_SECRET: 'x'.repeat(32) };

  it('gives development and test convenient defaults', () => {
    for (const NODE_ENV of ['development', 'test', undefined]) {
      const c = parseConfig({ NODE_ENV } as NodeJS.ProcessEnv);
      expect(c.PORT).toBe(4000);
      expect(c.JWT_SECRET).toBe(DEV_JWT_SECRET);
    }
  });

  it('accepts a complete production config and coerces numbers', () => {
    const c = parseConfig({ ...prod, PORT: '10000', TRUST_PROXY: '1' } as NodeJS.ProcessEnv);
    expect(c).toMatchObject({ NODE_ENV: 'production', PORT: 10000, TRUST_PROXY: 1 });
  });

  it('refuses to boot in production without a database URL or secret, naming what is missing', () => {
    expect(() => parseConfig({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toThrow(/DATABASE_URL[\s\S]*JWT_SECRET/);
  });

  it('refuses a weak or default JWT secret in production', () => {
    expect(() => parseConfig({ ...prod, JWT_SECRET: 'short' } as NodeJS.ProcessEnv)).toThrow(/JWT_SECRET.*32/);
    expect(() => parseConfig({ ...prod, JWT_SECRET: DEV_JWT_SECRET } as NodeJS.ProcessEnv)).toThrow(/development default/);
  });

  it('rejects invalid values', () => {
    expect(() => parseConfig({ NODE_ENV: 'staging' } as NodeJS.ProcessEnv)).toThrow(/NODE_ENV/);
    expect(() => parseConfig({ PORT: '99999' } as NodeJS.ProcessEnv)).toThrow(/PORT/);
  });
});

describe('serving the built SPA (single-origin deployment)', () => {
  // A throwaway "build output": <tmp>/secret.txt sits OUTSIDE the served directory <tmp>/dist.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spa-'));
  const dist = path.join(tmp, 'dist');
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><div id="root"></div><script src="/assets/app-abc123.js"></script>');
  fs.writeFileSync(path.join(dist, 'assets', 'app-abc123.js'), 'console.log("hi")');
  fs.writeFileSync(path.join(dist, 'favicon.svg'), '<svg/>');
  fs.writeFileSync(path.join(tmp, 'secret.txt'), 'TOPSECRET');
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const app = createApp({ staticDir: dist });

  it('serves index.html at / and always revalidates it', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('<div id="root">');
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('falls back to index.html for client-side routes (refreshing /expenses must work)', async () => {
    for (const url of ['/expenses', '/categories', '/some/deep/link']) {
      const res = await request(app).get(url);
      expect(res.status, url).toBe(200);
      expect(res.text, url).toContain('<div id="root">');
    }
  });

  it('caches fingerprinted assets forever but not other static files', async () => {
    const asset = await request(app).get('/assets/app-abc123.js');
    expect(asset.status).toBe(200);
    expect(asset.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect((await request(app).get('/favicon.svg')).headers['cache-control']).not.toContain('immutable');
  });

  it('keeps /api for the API: JSON errors, never index.html', async () => {
    const unknown = await request(app).get('/api/nope');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/health')).body).toEqual({ status: 'ok' });
  });

  it('does not treat unknown non-GET requests as pages', async () => {
    const res = await request(app).post('/definitely-not-a-route').send({});
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('sends the strict security headers with the app shell', async () => {
    const res = await request(app).get('/');
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('cannot be tricked into serving files outside the build directory', async () => {
    for (const url of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/assets/../../secret.txt']) {
      const res = await request(app).get(url);
      expect(res.text, url).not.toContain('TOPSECRET');
    }
  });

  it('does not serve the SPA when no build is present or no directory is configured', async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'empty-'));
    try {
      for (const a of [createApp({ staticDir: empty }), createApp({ staticDir: undefined })]) {
        const res = await request(a).get('/');
        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
      }
    } finally {
      fs.rmSync(empty, { recursive: true, force: true });
    }
  });
});

describe('failure handling', () => {
  const prefix = `test-${randomUUID().slice(0, 8)}`;
  const app = createApp();
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
    await prisma.$disconnect();
  });

  it('readiness reports 503 (not a crash) when the database is unreachable', async () => {
    const spy = vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('connection refused'));
    const res = await request(app).get('/api/health/ready');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'unavailable' });
    spy.mockRestore();
    expect((await request(app).get('/api/health/ready')).status).toBe(200);
  });

  it('turns unexpected errors into a generic 500 without leaking internals', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({ email: `${prefix}@example.com`, password: 'correct-horse-battery' });

    const spy = vi.spyOn(prisma.user, 'findUnique').mockRejectedValueOnce(new Error('relation "User" secret-db-detail'));
    const res = await agent.get('/api/auth/me');
    spy.mockRestore();

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL', message: 'Something went wrong' } });
    expect(JSON.stringify(res.body)).not.toContain('secret-db-detail');
  });
});
