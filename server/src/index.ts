import { createApp } from './app.js';
import { config } from './config.js';
import { prisma } from './db.js';
import { logger } from './logger.js';

const server = createApp().listen(config.PORT, () => {
  logger.info({ port: config.PORT, env: config.NODE_ENV, staticDir: config.STATIC_DIR ?? null }, 'API listening');
});

// Graceful shutdown: hosts send SIGTERM on every deploy. Stop accepting connections, let in-flight requests finish,
// release database connections, then exit. The timer is a safety net so a stuck connection can't block the deploy.
function shutdown(signal: string) {
  logger.info({ signal }, 'shutting down');
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
