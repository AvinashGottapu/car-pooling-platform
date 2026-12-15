import { getAuth } from '@clerk/express';
import {
  getRides,
  getRideByIdempotencyKey,
  addRide,
  searchMatchingRides,
  getDriverRidesWithRequests,
  getUserById,
} from '../db.js';
import { buildRideRoute, geocodePlace, suggestPlaces } from '../services/routing.js';
import { syncClerkUser } from '../services/clerkUser.js';

/**
 * List all published rides.
 */
export async function listRides(req, res) {
  try {
    const rides = await getRides();
    res.json(rides);
  } catch (err) {
    console.error('Failed to fetch rides:', err);
    res.status(500).json({ error: 'Database error fetching rides' });
  }
}

/**
 * GET /api/rides/mine - List signed-in driver's published rides and incoming requests.
 */
export async function listMyPublishedRides(req, res) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to view your published rides.' });
  }

  try {
    const rides = await getDriverRidesWithRequests(userId);
    res.json(rides);
  } catch (err) {
    console.error('Failed to fetch driver rides:', err);
    res.status(500).json({ error: 'Database error fetching your rides.' });
  }
}

/**
 * Suggest places for autocomplete using Photon (with Nominatim fallback).
 */
export async function suggestLocations(req, res) {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q.length < 2) {
    return res.json([]);
  }

  try {
    const suggestions = await suggestPlaces(q, 8);
    res.json(suggestions);
  } catch (err) {
    res.status(err.status || 502).json({
      error: err.message || 'Could not fetch place suggestions.',
    });
  }
}

function parseOptionalCoord(lngRaw, latRaw) {
  if (lngRaw === undefined || latRaw === undefined) return null;
  const lng = Number(lngRaw);
  const lat = Number(latRaw);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  if (lng < -180 || lng > 180 || lat < -90 || lat > 90) return null;
  return { lng, lat };
}

/**
 * Search OPEN rides whose driving route passes near pickup -> drop in the right direction.
 */
export async function searchRides(req, res) {
  const {
    pickup,
    drop,
    pickupLng,
    pickupLat,
    dropLng,
    dropLat,
    radiusKm,
    date,
    vehicleType,
    minSeats,
  } = req.query;

  const cleanPickup = typeof pickup === 'string' ? pickup.trim() : '';
  const cleanDrop = typeof drop === 'string' ? drop.trim() : '';

  if (cleanPickup.length < 2 || cleanDrop.length < 2) {
    return res.status(400).json({ error: 'pickup and drop must be at least 2 characters.' });
  }

  if (cleanPickup.toLowerCase() === cleanDrop.toLowerCase()) {
    return res.status(400).json({ error: 'pickup and drop cannot be the same.' });
  }

  const radiusNum = radiusKm !== undefined ? Number(radiusKm) : 15;
  if (!Number.isFinite(radiusNum) || radiusNum < 1 || radiusNum > 50) {
    return res.status(400).json({ error: 'radiusKm must be between 1 and 50.' });
  }

  const seatsNum = minSeats !== undefined ? Number(minSeats) : 1;
  if (!Number.isInteger(seatsNum) || seatsNum < 1 || seatsNum > 6) {
    return res.status(400).json({ error: 'minSeats must be an integer between 1 and 6.' });
  }

  const cleanVehicle = typeof vehicleType === 'string' && vehicleType.trim()
    ? vehicleType.trim().toUpperCase()
    : null;
  if (cleanVehicle && cleanVehicle !== 'CAR' && cleanVehicle !== 'BIKE') {
    return res.status(400).json({ error: 'vehicleType must be CAR or BIKE.' });
  }

  const cleanDate = typeof date === 'string' && date.trim() ? date.trim() : null;
  if (cleanDate && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return res.status(400).json({ error: 'date must be in YYYY-MM-DD format.' });
  }

  let pickupPoint = parseOptionalCoord(pickupLng, pickupLat);
  let dropPoint = parseOptionalCoord(dropLng, dropLat);
  try {
    if (!pickupPoint) pickupPoint = await geocodePlace(cleanPickup);
    if (!dropPoint) dropPoint = await geocodePlace(cleanDrop);
  } catch (err) {
    return res.status(err.status || 502).json({
      error: err.message || 'Could not resolve pickup or drop location.',
    });
  }

  try {
    const rides = await searchMatchingRides({
      pickupPoint,
      dropPoint,
      radiusMeters: radiusNum * 1000,
      date: cleanDate,
      vehicleType: cleanVehicle,
      minSeats: seatsNum,
    });

    res.json({
      pickup: cleanPickup,
      drop: cleanDrop,
      radiusKm: radiusNum,
      rides,
    });
  } catch (err) {
    console.error('Failed to search rides:', err);
    res.status(500).json({ error: 'Database error searching rides' });
  }
}

/**
 * Publish a new car or bike ride (requires Clerk auth).
 */
export async function createRide(req, res) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to publish a ride.' });
  }

  await syncClerkUser(userId);

  const idempotencyKey = req.get('Idempotency-Key')?.trim() || null;
  const driverId = userId;

  const {
    origin,
    destination,
    viaStops,
    departureAt,
    estimatedArrivalAt,
    vehicleType,
    vehicleModel,
    vehiclePlate,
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

  // 5. Enforce Driver Verification Gate (Phone + Government ID + Active Driving License)
  const driverProfile = await getUserById(userId);
  if (!driverProfile?.phoneVerified) {
    return res.status(403).json({
      error: 'Please verify your phone number in Profile before publishing a ride.',
    });
  }
  if (!driverProfile.idVerified) {
    return res.status(403).json({
      error: 'Please verify a Government ID (Aadhaar, PAN, Voter ID, or Passport) in Profile before publishing.',
    });
  }
  const hasValidDl =
    driverProfile.dlStatus === 'VERIFIED' &&
    driverProfile.dlExpiresAt &&
    new Date(driverProfile.dlExpiresAt).getTime() > Date.now();
  if (!hasValidDl) {
    return res.status(403).json({
      error: 'Please verify an active Driving License in Profile before publishing a ride.',
    });
  }
  const requiredClass = vehicleType === 'CAR' ? 'LMV' : 'MCWG';
  if (!Array.isArray(driverProfile.dlClasses) || !driverProfile.dlClasses.includes(requiredClass)) {
    return res.status(403).json({
      error: `Your Driving License must cover ${requiredClass} to publish a ${vehicleType} ride.`,
    });
  }

  const cleanModel = typeof vehicleModel === 'string' ? vehicleModel.trim() : '';
  if (cleanModel.length < 2) {
    return res.status(400).json({ error: 'Vehicle model is required (at least 2 characters).' });
  }

  const cleanPlate = typeof vehiclePlate === 'string' ? vehiclePlate.trim().toUpperCase() : '';
  if (cleanPlate.length < 4) {
    return res.status(400).json({ error: 'Vehicle number plate is required (at least 4 characters).' });
  }

  // 6. Resolve PostGIS route (origin -> viaStops -> destination)
  const rawViaStops = Array.isArray(viaStops)
    ? viaStops
    : typeof viaStops === 'string'
      ? viaStops.split(',')
      : [];
  const normalizedViaStops = rawViaStops
    .map((s) => (typeof s === 'string' ? s.trim() : ''))
    .filter(Boolean);

  let route;
  try {
    route = await buildRideRoute({
      origin: cleanOrigin,
      viaStops: normalizedViaStops,
      destination: cleanDestination,
    });
  } catch (err) {
    return res.status(err.status || 502).json({
      error: err.message || 'Could not resolve driving route for this ride.',
    });
  }

  try {
    const ride = await addRide({
      driverId,
      origin: cleanOrigin,
      destination: cleanDestination,
      departureAt: departureDate.toISOString(),
      estimatedArrivalAt: arrivalDate.toISOString(),
      vehicleType,
      vehicleModel: cleanModel,
      vehiclePlate: cleanPlate,
      totalSeats: seatsNum,
      availableSeats: seatsNum,
      pricePerSeat: priceNum,
      status: 'OPEN',
      idempotencyKey,
      viaStops: route.viaStops,
      originPoint: route.originPoint,
      destinationPoint: route.destinationPoint,
      routeGeoJson: route.routeGeoJson,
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
}
