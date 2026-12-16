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

export async function suggestPlaces(q) {
  const { data } = await api.get('/api/rides/places', { params: { q } });
  return data;
}

export async function searchRides({
  pickup,
  drop,
  pickupPoint,
  dropPoint,
  radiusKm = 15,
  date,
  vehicleType,
  minSeats = 1,
}) {
  const params = { pickup, drop, radiusKm, minSeats };
  if (pickupPoint) {
    params.pickupLng = pickupPoint.lng;
    params.pickupLat = pickupPoint.lat;
  }
  if (dropPoint) {
    params.dropLng = dropPoint.lng;
    params.dropLat = dropPoint.lat;
  }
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

function authConfig(token) {
  return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
}

export async function requestToJoinRide(rideId, payload, idempotencyKey, token) {
  const headers = {};
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const { data } = await api.post(`/api/rides/${rideId}/requests`, payload, { headers });
  return data;
}

export async function getMyRequests(token) {
  const { data } = await api.get('/api/requests/mine', authConfig(token));
  return data;
}

export async function cancelRideRequest(requestId, token) {
  const { data } = await api.patch(`/api/requests/${requestId}/cancel`, {}, authConfig(token));
  return data;
}

export async function getMyPublishedRides(token) {
  const { data } = await api.get('/api/rides/mine', authConfig(token));
  return data;
}

export async function acceptRideRequest(requestId, token) {
  const { data } = await api.patch(`/api/requests/${requestId}/accept`, {}, authConfig(token));
  return data;
}

export async function rejectRideRequest(requestId, token) {
  const { data } = await api.patch(`/api/requests/${requestId}/reject`, {}, authConfig(token));
  return data;
}

export async function getMe(token) {
  const { data } = await api.get('/api/users/me', authConfig(token));
  return data;
}

export async function startPhoneVerification(phoneNumber, token) {
  const { data } = await api.post('/api/users/verify-phone/start', { phoneNumber }, authConfig(token));
  return data;
}

export async function confirmPhoneVerification(otp, token) {
  const { data } = await api.post('/api/users/verify-phone/confirm', { otp }, authConfig(token));
  return data;
}

export async function verifyId(payload, token) {
  const { data } = await api.post('/api/users/verify-id', payload, authConfig(token));
  return data;
}

export async function verifyDriver(payload, token) {
  const { data } = await api.post('/api/users/verify-driver', payload, authConfig(token));
  return data;
}

export async function getRequestMessages(requestId, token) {
  const { data } = await api.get(`/api/requests/${requestId}/messages`, authConfig(token));
  return data;
}
