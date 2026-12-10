import { getAuth } from '@clerk/express';
import {
  getRideById,
  getRequestByIdempotencyKey,
  createRideRequest,
  getRiderRequests,
  cancelRideRequest,
  acceptRideRequest,
  rejectRideRequest,
} from '../db.js';
import { syncClerkUser } from '../services/clerkUser.js';

/**
 * POST /api/rides/:id/requests - Rider sends a join request for a ride.
 */
export async function createJoinRequest(req, res) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to request a ride.' });
  }

  const rideId = Number(req.params.id);
  if (!Number.isInteger(rideId) || rideId <= 0) {
    return res.status(400).json({ error: 'Invalid ride ID.' });
  }

  const idempotencyKey = req.get('Idempotency-Key')?.trim() || null;
  const { pickupLabel, dropLabel, seatsRequested = 1, message } = req.body;

  const seatsNum = Number(seatsRequested);
  if (!Number.isInteger(seatsNum) || seatsNum < 1 || seatsNum > 6) {
    return res.status(400).json({ error: 'seatsRequested must be an integer between 1 and 6.' });
  }

  await syncClerkUser(userId);

  try {
    const ride = await getRideById(rideId);
    if (!ride) {
      return res.status(404).json({ error: 'Ride not found.' });
    }

    if (ride.driverId === userId) {
      return res.status(400).json({ error: 'You cannot request to join your own ride.' });
    }

    if (ride.status !== 'OPEN') {
      return res.status(409).json({ error: 'This ride is no longer open.' });
    }

    if (new Date(ride.departureAt).getTime() <= Date.now()) {
      return res.status(409).json({ error: 'This ride has already departed.' });
    }

    if (ride.availableSeats < seatsNum) {
      return res.status(409).json({
        error: `Only ${ride.availableSeats} seat(s) available on this ride.`,
      });
    }

    const request = await createRideRequest({
      rideId,
      riderId: userId,
      pickupLabel: typeof pickupLabel === 'string' && pickupLabel.trim() ? pickupLabel.trim() : null,
      dropLabel: typeof dropLabel === 'string' && dropLabel.trim() ? dropLabel.trim() : null,
      seatsRequested: seatsNum,
      message: typeof message === 'string' && message.trim() ? message.trim() : null,
      idempotencyKey,
    });

    res.status(201).json(request);
  } catch (err) {
    if (err.code === '23505') {
      if (err.constraint === 'ride_requests_idempotency_key_idx' && idempotencyKey) {
        const existing = await getRequestByIdempotencyKey(idempotencyKey);
        if (existing) {
          return res.status(200).json({ ...existing, idempotentReplay: true });
        }
      }
      return res.status(409).json({
        error: 'You already have an active or rejected request for this ride.',
      });
    }

    console.error('Failed to create join request:', err);
    res.status(500).json({ error: 'Database error creating join request.' });
  }
}

/**
 * GET /api/requests/mine - List all join requests sent by the signed-in rider.
 */
export async function listMyRequests(req, res) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to view your requests.' });
  }

  try {
    const requests = await getRiderRequests(userId);
    res.json(requests);
  } catch (err) {
    console.error('Failed to fetch rider requests:', err);
    res.status(500).json({ error: 'Database error fetching your requests.' });
  }
}

/**
 * PATCH /api/requests/:id/cancel - Rider cancels a PENDING or ACCEPTED request.
 */
export async function cancelRequest(req, res) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to cancel a request.' });
  }

  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    return res.status(400).json({ error: 'Invalid request ID.' });
  }

  try {
    const result = await cancelRideRequest(requestId, userId);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    res.json(result.request);
  } catch (err) {
    console.error('Failed to cancel request:', err);
    res.status(500).json({ error: 'Database error cancelling request.' });
  }
}

/**
 * PATCH /api/requests/:id/accept - Driver accepts a PENDING request (FOR UPDATE lock).
 */
export async function acceptRequest(req, res) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to accept a request.' });
  }

  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    return res.status(400).json({ error: 'Invalid request ID.' });
  }

  try {
    const result = await acceptRideRequest(requestId, userId);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    res.json(result);
  } catch (err) {
    console.error('Failed to accept request:', err);
    res.status(500).json({ error: 'Database error accepting request.' });
  }
}

/**
 * PATCH /api/requests/:id/reject - Driver rejects a PENDING request.
 */
export async function rejectRequest(req, res) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to reject a request.' });
  }

  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    return res.status(400).json({ error: 'Invalid request ID.' });
  }

  try {
    const result = await rejectRideRequest(requestId, userId);
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    res.json(result.request);
  } catch (err) {
    console.error('Failed to reject request:', err);
    res.status(500).json({ error: 'Database error rejecting request.' });
  }
}
