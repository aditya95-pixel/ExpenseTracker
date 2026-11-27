import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { idParam } from '../categories/categories.schemas.js';
import { createExpenseSchema, listQuerySchema, updateExpenseSchema } from './expenses.schemas.js';
import * as service from './expenses.service.js';

export const expensesRouter = Router();
expensesRouter.use(requireAuth);

expensesRouter.get('/', async (req, res) => {
  res.json(await service.list(req.userId!, listQuerySchema.parse(req.query)));
});

expensesRouter.post('/', async (req, res) => {
  const expense = await service.create(req.userId!, createExpenseSchema.parse(req.body));
  res.status(201).json({ expense });
});

expensesRouter.get('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params);
  res.json({ expense: await service.get(req.userId!, id) });
});

expensesRouter.patch('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params);
  res.json({ expense: await service.update(req.userId!, id, updateExpenseSchema.parse(req.body)) });
});

expensesRouter.delete('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params);
  await service.remove(req.userId!, id);
  res.status(204).end();
});
