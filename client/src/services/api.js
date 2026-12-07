import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

export async function getRides() {
  const { data } = await api.get('/api/rides');
  return data;
}

export async function publishRide(payload, idempotencyKey) {
  const { data } = await api.post('/api/rides', payload, {
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
  });
  return data;
}
