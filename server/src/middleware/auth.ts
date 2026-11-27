import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { AppError } from '../errors.js';

export const COOKIE_NAME = 'token';

declare module 'express-serve-static-core' {
  interface Request {
    userId?: string;
  }
}

// Reads the JWT from the httpOnly cookie and attaches req.userId. Reused by every protected route.
export const requireAuth: RequestHandler = (req, _res, next) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) throw new AppError(401, 'Not authenticated', 'UNAUTHENTICATED');
  try {
    const payload = jwt.verify(token, config.JWT_SECRET) as jwt.JwtPayload;
    req.userId = payload.sub as string;
    next();
  } catch {
    throw new AppError(401, 'Invalid or expired session', 'UNAUTHENTICATED');
  }
};
