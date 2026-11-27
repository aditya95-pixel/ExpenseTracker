import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import { loggerOptions } from './logger.js';

// Uses the REAL redaction config, but writes to memory (and forces the level on) so we can inspect what would be logged.
function capture() {
  const lines: string[] = [];
  const logger = pino({ ...loggerOptions, level: 'info' }, { write: (s: string) => void lines.push(s) });
  return { lines, logger };
}

describe('request logging', () => {
  it('never writes session cookies, auth headers or Set-Cookie values to the logs', async () => {
    const { lines, logger } = capture();
    const app = express();
    app.use(pinoHttp({ logger }));
    app.get('/x', (_req, res) => {
      res.setHeader('Set-Cookie', 'token=SECRET-RESPONSE-TOKEN; HttpOnly');
      res.json({ ok: true });
    });

    await request(app).get('/x').set('Cookie', 'token=SECRET-SESSION-TOKEN').set('Authorization', 'Bearer SECRET-BEARER');

    const log = lines.join('\n');
    expect(log).toContain('"url":"/x"'); // it did log the request...
    for (const secret of ['SECRET-SESSION-TOKEN', 'SECRET-BEARER', 'SECRET-RESPONSE-TOKEN']) {
      expect(log, secret).not.toContain(secret); // ...but not the secrets
    }
    expect(log).toContain('[redacted]');
  });

  it('is silent under test so test output stays clean', () => {
    expect(loggerOptions.level).toBe('silent');
  });
});
