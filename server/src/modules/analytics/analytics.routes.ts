import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { monthlyQuerySchema, rangeQuerySchema } from './analytics.schemas.js';
import * as service from './analytics.service.js';

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth);

analyticsRouter.get('/summary', async (req, res) => {
  res.json(await service.summary(req.userId!, rangeQuerySchema.parse(req.query)));
});

analyticsRouter.get('/by-category', async (req, res) => {
  res.json(await service.byCategory(req.userId!, rangeQuerySchema.parse(req.query)));
});

analyticsRouter.get('/monthly', async (req, res) => {
  res.json(await service.monthly(req.userId!, monthlyQuerySchema.parse(req.query)));
});
