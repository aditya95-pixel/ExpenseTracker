import { Router, type Response } from 'express';
import { config } from '../../config.js';
import { COOKIE_NAME, requireAuth } from '../../middleware/auth.js';
import { authLimiter } from '../../middleware/rateLimit.js';
import { credentialsSchema } from './auth.schemas.js';
import * as service from './auth.service.js';

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: config.NODE_ENV === 'production',
};

function setSession(res: Response, userId: string) {
  res.cookie(COOKIE_NAME, service.signToken(userId), { ...cookieOptions, maxAge: service.SESSION_MS });
}

export const authRouter = Router();

authRouter.post('/register', authLimiter, async (req, res) => {
  const user = await service.register(credentialsSchema.parse(req.body));
  setSession(res, user.id);
  res.status(201).json({ user });
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const user = await service.login(credentialsSchema.parse(req.body));
  setSession(res, user.id);
  res.json({ user });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME, cookieOptions);
  res.status(204).end();
});

authRouter.get('/me', requireAuth, async (req, res) => {
  res.json({ user: await service.getUser(req.userId!) });
});
