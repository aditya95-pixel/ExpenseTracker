import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import { config } from '../../config.js';
import { AppError } from '../../errors.js';
import type { Credentials } from './auth.schemas.js';

const BCRYPT_ROUNDS = 12;
// Compared against when the email is unknown so login timing doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

export const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

export function signToken(userId: string) {
  return jwt.sign({}, config.JWT_SECRET, { subject: userId, expiresIn: SESSION_MS / 1000 });
}

const publicUser = { id: true, email: true, createdAt: true } as const;

export async function register({ email, password }: Credentials) {
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    return await prisma.user.create({ data: { email, passwordHash }, select: publicUser });
  } catch (e) {
    // The unique index is the source of truth; this also covers concurrent duplicate sign-ups.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new AppError(409, 'Email already registered', 'EMAIL_TAKEN');
    }
    throw e;
  }
}

export async function login({ email, password }: Credentials) {
  const user = await prisma.user.findUnique({ where: { email } });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  return { id: user.id, email: user.email, createdAt: user.createdAt };
}

export async function getUser(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, select: publicUser });
  if (!user) throw new AppError(401, 'Not authenticated', 'UNAUTHENTICATED');
  return user;
}
