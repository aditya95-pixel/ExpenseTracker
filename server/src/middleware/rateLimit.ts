import rateLimit from 'express-rate-limit';
import { config } from '../config.js';

// Brute-force protection for credential endpoints. In-memory store is fine for a single
// instance; swap for a Redis store when running multiple instances (see docs/decisions.md).
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => config.NODE_ENV === 'test',
  handler: (_req, res) => {
    res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many attempts, try again later' } });
  },
});
