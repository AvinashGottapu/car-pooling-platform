import express from 'express';
import { getUsers, getUserById, addUser } from '../db.js';

const router = express.Router();

router.get('/', (req, res) => {
  res.json(getUsers());
});

router.get('/:id', (req, res) => {
  const user = getUserById(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(user);
});

router.post('/', (req, res) => {
  const { id, name, email, avatar } = req.body;
  if (!name) return res.status(400).json({ error: 'Missing name' });
  const user = addUser({ id, name, email, avatar });
  res.status(201).json(user);
});

export default router;
