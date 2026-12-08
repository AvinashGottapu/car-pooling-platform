import { getUsers, getUserById, addUser } from '../db.js';

/**
 * List all users.
 */
export function listUsers(req, res) {
  res.json(getUsers());
}

/**
 * Get a single user by ID.
 */
export function getUser(req, res) {
  const user = getUserById(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(user);
}

/**
 * Create a new user.
 */
export function createUser(req, res) {
  const { id, name, email, avatar } = req.body;
  if (!name) return res.status(400).json({ error: 'Missing name' });
  const user = addUser({ id, name, email, avatar });
  res.status(201).json(user);
}
