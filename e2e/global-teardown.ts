import { createRequire } from 'node:module';
import path from 'node:path';

// Every account the suite creates has an `e2e-` email prefix; delete them all (cascades to categories/expenses).
export default async function globalTeardown() {
  const serverDir = path.resolve(import.meta.dirname, '../server');
  const require = createRequire(path.join(serverDir, 'package.json'));

  // Locally the DB URL lives in server/.env; in CI it is already in the environment.
  if (!process.env.DATABASE_URL) require('dotenv').config({ path: path.join(serverDir, '.env') });

  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const { count } = await prisma.user.deleteMany({ where: { email: { startsWith: 'e2e-' } } });
    console.log(`e2e teardown: removed ${count} test user(s)`);
  } finally {
    await prisma.$disconnect();
  }
}
