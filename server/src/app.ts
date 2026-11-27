import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { config } from './config.js';
import { prisma } from './db.js';
import { errorHandler, notFound } from './errors.js';
import { logger } from './logger.js';
import { docsRouter } from './openapi/docs.js';
import { analyticsRouter } from './modules/analytics/analytics.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { categoriesRouter } from './modules/categories/categories.routes.js';
import { expensesRouter } from './modules/expenses/expenses.routes.js';

type Options = { staticDir?: string };

// App is built separately from listen() so tests can import it without opening a port.
export function createApp({ staticDir = config.STATIC_DIR }: Options = {}) {
  const app = express();

  // Behind a reverse proxy (Render) the socket address is the proxy's. Trusting exactly N hops makes req.ip the real
  // client, which the rate limiter keys on; without it every visitor would share one limit.
  app.set('trust proxy', config.TRUST_PROXY ?? (config.NODE_ENV === 'production' ? 1 : false));

  // Mounted BEFORE helmet on purpose: Swagger UI needs inline scripts/styles that helmet's strict default CSP blocks.
  // Only these two read-only documentation routes skip it; every API route below keeps the full helmet policy.
  app.use('/api', docsRouter);

  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/api/health' } }));
  app.use(helmet());
  app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true }));
  app.use(express.json());
  app.use(cookieParser());

  // Liveness: the process is up. Cheap, no dependencies, so a database blip never causes a restart loop.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  // Readiness: can we actually serve requests, i.e. is the database reachable?
  app.get('/api/health/ready', async (req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok' });
    } catch (err) {
      req.log.error({ err }, 'readiness check failed');
      res.status(503).json({ status: 'unavailable' });
    }
  });

  app.use('/api/auth', authRouter);
  app.use('/api/categories', categoriesRouter);
  app.use('/api/expenses', expensesRouter);
  app.use('/api/analytics', analyticsRouter);

  // Any other /api path is a JSON 404, never the SPA's index.html.
  app.use('/api', notFound);

  // Single-origin deployment: serve the built React app and fall back to index.html for client-side routes
  // (so a refresh on /expenses works). Registered after the API so API routes always win.
  if (staticDir && fs.existsSync(path.join(staticDir, 'index.html'))) {
    const root = path.resolve(staticDir);
    app.use(
      express.static(root, {
        index: false,
        setHeaders: (res, filePath) => {
          // Vite fingerprints everything under /assets (content hash in the name), so it can be cached forever.
          if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      }),
    );
    app.get('/{*splat}', (_req, res) => {
      // index.html is the entry point that names the hashed assets, so it must always be revalidated.
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(root, 'index.html'));
    });
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
