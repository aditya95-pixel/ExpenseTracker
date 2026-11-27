import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { categorySchema, idParam } from './categories.schemas.js';
import * as service from './categories.service.js';

export const categoriesRouter = Router();
categoriesRouter.use(requireAuth);

categoriesRouter.get('/', async (req, res) => {
  res.json({ categories: await service.list(req.userId!) });
});

categoriesRouter.post('/', async (req, res) => {
  const { name } = categorySchema.parse(req.body);
  res.status(201).json({ category: await service.create(req.userId!, name) });
});

categoriesRouter.patch('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { name } = categorySchema.parse(req.body);
  res.json({ category: await service.rename(req.userId!, id, name) });
});

categoriesRouter.delete('/:id', async (req, res) => {
  const { id } = idParam.parse(req.params);
  await service.remove(req.userId!, id);
  res.status(204).end();
});
