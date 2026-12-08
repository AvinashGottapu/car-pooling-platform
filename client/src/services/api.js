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

export async function searchRides({ pickup, drop, radiusKm = 15, date, vehicleType, minSeats = 1 }) {
  const params = { pickup, drop, radiusKm, minSeats };
  if (date) params.date = date;
  if (vehicleType) params.vehicleType = vehicleType;

  const { data } = await api.get('/api/rides/search', { params });
  return data;
}

export async function publishRide(payload, idempotencyKey, token) {
  const headers = {};
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const { data } = await api.post('/api/rides', payload, { headers });
  return data;
}
