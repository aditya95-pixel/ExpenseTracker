import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { spec } from './spec.js';

// GET /api/openapi.json  the machine-readable spec (import into Postman, generate clients, etc.)
// GET /api/docs          interactive Swagger UI
export const docsRouter = Router();

docsRouter.get('/openapi.json', (_req, res) => {
  res.json(spec);
});

docsRouter.use(
  '/docs',
  swaggerUi.serve,
  swaggerUi.setup(spec, {
    customSiteTitle: 'Expense Tracker API',
    swaggerOptions: { persistAuthorization: true, displayRequestDuration: true, tagsSorter: 'alpha', operationsSorter: 'alpha' },
  }),
);
