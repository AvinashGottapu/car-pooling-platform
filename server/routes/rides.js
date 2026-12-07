import express from 'express';
import { getRides, getRideByIdempotencyKey, addRide } from '../db.js';

const router = express.Router();

// GET /api/rides - list all published rides
router.get('/', async (req, res) => {
  try {
    const rides = await getRides();
    res.json(rides);
  } catch (err) {
    console.error('Failed to fetch rides:', err);
    res.status(500).json({ error: 'Database error fetching rides' });
  }
});

// POST /api/rides - publish a new car or bike ride
router.post('/', async (req, res) => {
  const idempotencyKey = req.get('Idempotency-Key')?.trim() || null;
  const driverId = req.get('x-driver-id')?.trim() || 'demo-driver';

  const {
    origin,
    destination,
    departureAt,
    estimatedArrivalAt,
    vehicleType,
    vehicleModel,
    totalSeats,
    pricePerSeat,
  } = req.body;

  // 1. Validate origin & destination
  const cleanOrigin = typeof origin === 'string' ? origin.trim() : '';
  const cleanDestination = typeof destination === 'string' ? destination.trim() : '';

  if (cleanOrigin.length < 2 || cleanDestination.length < 2) {
    return res.status(400).json({ error: 'Origin and destination must be at least 2 characters.' });
  }

  if (cleanOrigin.toLowerCase() === cleanDestination.toLowerCase()) {
    return res.status(400).json({ error: 'Origin and destination cannot be the same.' });
  }

  // 2. Validate departure time (departureTime - currentTime > 15 minutes)
  const departureDate = new Date(departureAt);
  if (!departureAt || Number.isNaN(departureDate.getTime())) {
    return res.status(400).json({ error: 'Valid departureAt date/time is required.' });
  }

  const fifteenMinutesMs = 15 * 60 * 1000;
  if (departureDate.getTime() - Date.now() <= fifteenMinutesMs) {
    return res.status(400).json({ error: 'Departure time must be more than 15 minutes from now.' });
  }

  // Validate estimated arrival time (must be valid and at least 10 mins after departure)
  const arrivalDate = new Date(estimatedArrivalAt);
  if (!estimatedArrivalAt || Number.isNaN(arrivalDate.getTime())) {
    return res.status(400).json({ error: 'Valid estimatedArrivalAt date/time is required.' });
  }

  const minTripMs = 10 * 60 * 1000;
  if (arrivalDate.getTime() - departureDate.getTime() < minTripMs) {
    return res.status(400).json({ error: 'Estimated arrival time must be at least 10 minutes after departure.' });
  }

  // 3. Validate vehicleType & seats (never trust frontend)
  if (vehicleType !== 'CAR' && vehicleType !== 'BIKE') {
    return res.status(400).json({ error: 'vehicleType must be CAR or BIKE.' });
  }

  const seatsNum = Number(totalSeats);
  if (!Number.isInteger(seatsNum)) {
    return res.status(400).json({ error: 'totalSeats must be a whole number.' });
  }

  if (vehicleType === 'BIKE' && seatsNum !== 1) {
    return res.status(400).json({ error: 'BIKE rides can only have 1 seat.' });
  }

  if (vehicleType === 'CAR' && (seatsNum < 1 || seatsNum > 6)) {
    return res.status(400).json({ error: 'CAR rides must have between 1 and 6 seats.' });
  }

  // 4. Validate price
  const priceNum = Number(pricePerSeat ?? 0);
  if (!Number.isFinite(priceNum) || priceNum < 0) {
    return res.status(400).json({ error: 'pricePerSeat must be 0 or greater.' });
  }

  try {
    const ride = await addRide({
      driverId,
      origin: cleanOrigin,
      destination: cleanDestination,
      departureAt: departureDate.toISOString(),
      estimatedArrivalAt: arrivalDate.toISOString(),
      vehicleType,
      vehicleModel: typeof vehicleModel === 'string' && vehicleModel.trim() ? vehicleModel.trim() : null,
      totalSeats: seatsNum,
      availableSeats: seatsNum,
      pricePerSeat: priceNum,
      status: 'OPEN',
      idempotencyKey,
    });

    res.status(201).json(ride);
  } catch (err) {
    // 23505 = unique_violation on rides_idempotency_key_idx
    if (err.code === '23505' && idempotencyKey) {
      const existing = await getRideByIdempotencyKey(idempotencyKey);
      if (existing) {
        return res.status(200).json({ ...existing, idempotentReplay: true });
      }
    }

    // 23P01 = exclusion_violation (overlapping OPEN ride for the same driver)
    if (err.code === '23P01') {
      return res.status(409).json({
        error: 'You already have an overlapping OPEN ride during this time window.',
      });
    }

    // 23514 = check_violation
    if (err.code === '23514') {
      return res.status(400).json({ error: 'Ride data violated database rules.' });
    }

    console.error('Failed to publish ride:', err);
    res.status(500).json({ error: 'Database error publishing ride' });
  }
});

export default router;
