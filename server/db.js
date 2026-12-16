import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

function mapRideRow(row) {
  return {
    id: String(row.id),
    driverId: row.driver_id,
    origin: row.origin,
    destination: row.destination,
    departureAt: row.departure_at,
    estimatedArrivalAt: row.estimated_arrival_at,
    vehicleType: row.vehicle_type,
    vehicleModel: row.vehicle_model,
    vehiclePlate: row.vehicle_plate || null,
    totalSeats: row.total_seats,
    availableSeats: row.available_seats,
    pricePerSeat: Number(row.price_per_seat),
    status: row.status,
    viaStops: row.via_stops || [],
    driverName: row.driver_name || null,
    driverAvatar: row.driver_avatar || null,
    driverIdVerified: Boolean(row.driver_id_verified),
    driverDlVerified: row.driver_dl_status === 'VERIFIED',
    createdAt: row.created_at,
  };
}

function mapUserRow(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatarUrl: row.avatar_url,
    phoneNumber: row.phone_number || null,
    phoneVerified: Boolean(row.phone_verified),
    idVerified: Boolean(row.id_verified),
    idType: row.id_type || null,
    idVerifiedAt: row.id_verified_at || null,
    dlStatus: row.dl_status || 'UNVERIFIED',
    dlNumberMasked: row.dl_number_masked || null,
    dlClasses: row.dl_classes || [],
    dlExpiresAt: row.dl_expires_at || null,
    trustLevel: row.trust_level || 'BASIC',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function upsertUser({
  id,
  name,
  email,
  avatarUrl,
  phoneNumber = null,
  phoneVerified = false,
}) {
  const initialTrust = phoneVerified ? 'PHONE_VERIFIED' : 'BASIC';
  const { rows } = await pool.query(
    `INSERT INTO users (id, name, email, avatar_url, phone_number, phone_verified, trust_level)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name,
       email = EXCLUDED.email,
       avatar_url = EXCLUDED.avatar_url,
       phone_number = COALESCE(NULLIF(users.phone_number, ''), EXCLUDED.phone_number),
       phone_verified = users.phone_verified OR EXCLUDED.phone_verified,
       trust_level = CASE
         WHEN users.id_verified THEN 'ID_VERIFIED'
         WHEN (users.phone_verified OR EXCLUDED.phone_verified) THEN 'PHONE_VERIFIED'
         ELSE 'BASIC'
       END,
       updated_at = NOW()
     RETURNING *`,
    [id, name, email || null, avatarUrl || null, phoneNumber, Boolean(phoneVerified), initialTrust]
  );
  return mapUserRow(rows[0]);
}

export async function getUserById(userId) {
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [userId]);
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function isPhoneTakenByOtherUser(phoneNumber, currentUserId) {
  const { rows } = await pool.query(
    `SELECT id FROM users
     WHERE phone_number = $1 AND phone_verified = TRUE AND id <> $2
     LIMIT 1`,
    [phoneNumber, currentUserId]
  );
  return rows.length > 0;
}

export async function markPhoneVerified(userId, phoneNumber) {
  const { rows } = await pool.query(
    `UPDATE users
     SET phone_number = $2,
         phone_verified = TRUE,
         trust_level = CASE WHEN id_verified THEN 'ID_VERIFIED' ELSE 'PHONE_VERIFIED' END,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [userId, phoneNumber]
  );
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function markIdVerified(userId, idType, kycProviderRef) {
  const { rows } = await pool.query(
    `UPDATE users
     SET id_verified = TRUE,
         id_type = $2,
         id_verified_at = NOW(),
         kyc_provider_ref = $3,
         trust_level = 'ID_VERIFIED',
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [userId, idType, kycProviderRef || null]
  );
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function markDriverVerified(userId, { dlNumberMasked, dlClasses, dlExpiresAt }) {
  const { rows } = await pool.query(
    `UPDATE users
     SET dl_status = 'VERIFIED',
         dl_number_masked = $2,
         dl_classes = $3,
         dl_expires_at = $4,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [userId, dlNumberMasked, dlClasses, dlExpiresAt]
  );
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function initDB() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);
}

export async function getRides() {
  const { rows } = await pool.query(
    `SELECT
       r.*,
       u.name AS driver_name,
       u.avatar_url AS driver_avatar,
       u.id_verified AS driver_id_verified,
       u.dl_status AS driver_dl_status
     FROM rides r
     LEFT JOIN users u ON u.id = r.driver_id
     ORDER BY r.created_at DESC`
  );
  return rows.map(mapRideRow);
}

export async function getRideByIdempotencyKey(idempotencyKey) {
  const { rows } = await pool.query(
    'SELECT * FROM rides WHERE idempotency_key = $1 LIMIT 1',
    [idempotencyKey]
  );
  return rows[0] ? mapRideRow(rows[0]) : null;
}

export async function addRide(ride) {
  const { rows } = await pool.query(
    `INSERT INTO rides (
      driver_id,
      origin,
      destination,
      departure_at,
      estimated_arrival_at,
      vehicle_type,
      vehicle_model,
      vehicle_plate,
      total_seats,
      available_seats,
      price_per_seat,
      status,
      idempotency_key,
      via_stops,
      origin_point,
      destination_point,
      route_geom
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
      $14,
      ST_SetSRID(ST_MakePoint($15, $16), 4326),
      ST_SetSRID(ST_MakePoint($17, $18), 4326),
      ST_SetSRID(ST_GeomFromGeoJSON($19), 4326)
    )
    RETURNING *`,
    [
      ride.driverId || 'demo-driver',
      ride.origin,
      ride.destination,
      ride.departureAt,
      ride.estimatedArrivalAt,
      ride.vehicleType,
      ride.vehicleModel,
      ride.vehiclePlate || null,
      ride.totalSeats,
      ride.availableSeats,
      ride.pricePerSeat,
      ride.status || 'OPEN',
      ride.idempotencyKey || null,
      ride.viaStops || [],
      ride.originPoint?.lng ?? null,
      ride.originPoint?.lat ?? null,
      ride.destinationPoint?.lng ?? null,
      ride.destinationPoint?.lat ?? null,
      ride.routeGeoJson ? JSON.stringify(ride.routeGeoJson) : null,
    ]
  );
  return mapRideRow(rows[0]);
}

export async function searchMatchingRides({
  pickupPoint,
  dropPoint,
  radiusMeters = 15000,
  date = null,
  vehicleType = null,
  minSeats = 1,
}) {
  const params = [
    pickupPoint.lng,
    pickupPoint.lat,
    dropPoint.lng,
    dropPoint.lat,
    radiusMeters,
    minSeats,
  ];

  const extraFilters = [];
  if (vehicleType === 'CAR' || vehicleType === 'BIKE') {
    params.push(vehicleType);
    extraFilters.push(`AND r.vehicle_type = $${params.length}`);
  }

  if (date) {
    params.push(date);
    extraFilters.push(`AND r.departure_at::date = $${params.length}::date`);
  }

  const sql = `
    WITH search_pts AS (
      SELECT
        ST_SetSRID(ST_MakePoint($1, $2), 4326) AS pickup_pt,
        ST_SetSRID(ST_MakePoint($3, $4), 4326) AS drop_pt
    )
    SELECT
      r.*,
      u.name AS driver_name,
      u.avatar_url AS driver_avatar,
      u.id_verified AS driver_id_verified,
      u.dl_status AS driver_dl_status,
      ROUND((ST_Distance(r.route_geom::geography, s.pickup_pt::geography) / 1000.0)::numeric, 2) AS pickup_distance_km,
      ROUND((ST_Distance(r.route_geom::geography, s.drop_pt::geography) / 1000.0)::numeric, 2) AS drop_distance_km
    FROM rides r
    CROSS JOIN search_pts s
    LEFT JOIN users u ON u.id = r.driver_id
    WHERE r.status = 'OPEN'
      AND r.departure_at > NOW()
      AND r.available_seats >= $6
      AND r.route_geom IS NOT NULL
      AND ST_DWithin(r.route_geom::geography, s.pickup_pt::geography, $5)
      AND ST_DWithin(r.route_geom::geography, s.drop_pt::geography, $5)
      AND ST_LineLocatePoint(r.route_geom, s.pickup_pt) < ST_LineLocatePoint(r.route_geom, s.drop_pt)
      ${extraFilters.join('\n      ')}
    ORDER BY r.departure_at ASC
  `;

  const { rows } = await pool.query(sql, params);
  return rows.map((row) => ({
    ...mapRideRow(row),
    pickupDistanceKm: Number(row.pickup_distance_km),
    dropDistanceKm: Number(row.drop_distance_km),
  }));
}

function mapRequestRow(row) {
  return {
    id: String(row.id),
    rideId: String(row.ride_id),
    riderId: row.rider_id,
    riderName: row.rider_name || null,
    riderAvatar: row.rider_avatar || null,
    riderPhoneVerified: Boolean(row.rider_phone_verified),
    riderIdVerified: Boolean(row.rider_id_verified),
    riderTrustLevel: row.rider_trust_level || 'BASIC',
    pickupLabel: row.pickup_label,
    dropLabel: row.drop_label,
    seatsRequested: row.seats_requested,
    message: row.message,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.ride_origin !== undefined && {
      ride: {
        id: String(row.ride_id),
        origin: row.ride_origin,
        destination: row.ride_destination,
        departureAt: row.ride_departure_at,
        vehicleType: row.ride_vehicle_type,
        pricePerSeat: Number(row.ride_price_per_seat),
        driverId: row.ride_driver_id,
        driverName: row.driver_name || null,
        driverAvatar: row.driver_avatar || null,
      },
    }),
  };
}

export async function getRideById(rideId) {
  const { rows } = await pool.query('SELECT * FROM rides WHERE id = $1 LIMIT 1', [rideId]);
  return rows[0] ? mapRideRow(rows[0]) : null;
}

export async function getRequestByIdempotencyKey(idempotencyKey) {
  const { rows } = await pool.query(
    'SELECT * FROM ride_requests WHERE idempotency_key = $1 LIMIT 1',
    [idempotencyKey]
  );
  return rows[0] ? mapRequestRow(rows[0]) : null;
}

export async function createRideRequest({
  rideId,
  riderId,
  pickupLabel,
  dropLabel,
  seatsRequested,
  message,
  idempotencyKey,
}) {
  const { rows } = await pool.query(
    `INSERT INTO ride_requests (
      ride_id,
      rider_id,
      pickup_label,
      drop_label,
      seats_requested,
      message,
      status,
      idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7)
    RETURNING *`,
    [
      rideId,
      riderId,
      pickupLabel || null,
      dropLabel || null,
      seatsRequested,
      message || null,
      idempotencyKey || null,
    ]
  );
  return mapRequestRow(rows[0]);
}

export async function getRiderRequests(riderId) {
  const { rows } = await pool.query(
    `SELECT
       rr.*,
       r.origin AS ride_origin,
       r.destination AS ride_destination,
       r.departure_at AS ride_departure_at,
       r.vehicle_type AS ride_vehicle_type,
       r.price_per_seat AS ride_price_per_seat,
       r.driver_id AS ride_driver_id,
       du.name AS driver_name,
       du.avatar_url AS driver_avatar
     FROM ride_requests rr
     JOIN rides r ON r.id = rr.ride_id
     LEFT JOIN users du ON du.id = r.driver_id
     WHERE rr.rider_id = $1
     ORDER BY rr.created_at DESC`,
    [riderId]
  );
  return rows.map(mapRequestRow);
}

export async function cancelRideRequest(requestId, riderId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      'SELECT * FROM ride_requests WHERE id = $1 FOR UPDATE',
      [requestId]
    );
    const reqRow = rows[0];

    if (!reqRow) {
      await client.query('ROLLBACK');
      return { error: 'Request not found.', status: 404 };
    }

    if (reqRow.rider_id !== riderId) {
      await client.query('ROLLBACK');
      return { error: 'You can only cancel your own requests.', status: 403 };
    }

    if (reqRow.status !== 'PENDING' && reqRow.status !== 'ACCEPTED') {
      await client.query('ROLLBACK');
      return { error: `Cannot cancel a ${reqRow.status.toLowerCase()} request.`, status: 409 };
    }

    if (reqRow.status === 'ACCEPTED') {
      await client.query(
        'UPDATE rides SET available_seats = available_seats + $1 WHERE id = $2',
        [reqRow.seats_requested, reqRow.ride_id]
      );
    }

    const { rows: updatedRows } = await client.query(
      `UPDATE ride_requests
       SET status = 'CANCELLED', updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [requestId]
    );

    await client.query('COMMIT');
    return { request: mapRequestRow(updatedRows[0]) };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function getDriverRidesWithRequests(driverId) {
  const { rows: rideRows } = await pool.query(
    `SELECT r.*, u.name AS driver_name, u.avatar_url AS driver_avatar
     FROM rides r
     LEFT JOIN users u ON u.id = r.driver_id
     WHERE r.driver_id = $1
     ORDER BY r.departure_at DESC`,
    [driverId]
  );

  if (rideRows.length === 0) return [];

  const rideIds = rideRows.map((r) => r.id);
  const { rows: reqRows } = await pool.query(
    `SELECT
       rr.*,
       ru.name AS rider_name,
       ru.avatar_url AS rider_avatar,
       ru.phone_verified AS rider_phone_verified,
       ru.id_verified AS rider_id_verified,
       ru.trust_level AS rider_trust_level
     FROM ride_requests rr
     LEFT JOIN users ru ON ru.id = rr.rider_id
     WHERE rr.ride_id = ANY($1::bigint[])
     ORDER BY rr.created_at DESC`,
    [rideIds]
  );

  const requestsByRide = new Map();
  for (const row of reqRows) {
    const key = String(row.ride_id);
    if (!requestsByRide.has(key)) requestsByRide.set(key, []);
    requestsByRide.get(key).push(mapRequestRow(row));
  }

  return rideRows.map((row) => {
    const ride = mapRideRow(row);
    return {
      ...ride,
      requests: requestsByRide.get(ride.id) || [],
    };
  });
}

export async function acceptRideRequest(requestId, driverId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: reqRows } = await client.query(
      'SELECT * FROM ride_requests WHERE id = $1 FOR UPDATE',
      [requestId]
    );
    const reqRow = reqRows[0];
    if (!reqRow) {
      await client.query('ROLLBACK');
      return { error: 'Request not found.', status: 404 };
    }

    const { rows: rideRows } = await client.query(
      'SELECT * FROM rides WHERE id = $1 FOR UPDATE',
      [reqRow.ride_id]
    );
    const rideRow = rideRows[0];
    if (!rideRow) {
      await client.query('ROLLBACK');
      return { error: 'Ride not found.', status: 404 };
    }

    if (rideRow.driver_id !== driverId) {
      await client.query('ROLLBACK');
      return { error: 'Only the ride driver can accept requests.', status: 403 };
    }

    if (reqRow.status !== 'PENDING') {
      await client.query('ROLLBACK');
      return { error: `Request is already ${reqRow.status.toLowerCase()}.`, status: 409 };
    }

    if (rideRow.status !== 'OPEN') {
      await client.query('ROLLBACK');
      return { error: 'This ride is no longer open.', status: 409 };
    }

    if (rideRow.available_seats < reqRow.seats_requested) {
      await client.query('ROLLBACK');
      return {
        error: `Not enough seats left (${rideRow.available_seats} available).`,
        status: 409,
      };
    }

    const { rows: updatedRideRows } = await client.query(
      `UPDATE rides
       SET available_seats = available_seats - $1
       WHERE id = $2
       RETURNING available_seats`,
      [reqRow.seats_requested, rideRow.id]
    );

    const { rows: updatedReqRows } = await client.query(
      `UPDATE ride_requests
       SET status = 'ACCEPTED', updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [requestId]
    );

    await client.query('COMMIT');
    return {
      request: mapRequestRow(updatedReqRows[0]),
      availableSeats: updatedRideRows[0].available_seats,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function rejectRideRequest(requestId, driverId) {
  const { rows } = await pool.query(
    `SELECT rr.id, rr.status, r.driver_id
     FROM ride_requests rr
     JOIN rides r ON r.id = rr.ride_id
     WHERE rr.id = $1`,
    [requestId]
  );
  const existing = rows[0];
  if (!existing) {
    return { error: 'Request not found.', status: 404 };
  }
  if (existing.driver_id !== driverId) {
    return { error: 'Only the ride driver can reject requests.', status: 403 };
  }

  const { rows: updatedRows } = await pool.query(
    `UPDATE ride_requests rr
     SET status = 'REJECTED', updated_at = NOW()
     FROM rides r
     WHERE rr.id = $1
       AND rr.ride_id = r.id
       AND r.driver_id = $2
       AND rr.status = 'PENDING'
     RETURNING rr.*`,
    [requestId, driverId]
  );

  if (!updatedRows[0]) {
    return { error: `Request is already ${existing.status.toLowerCase()}.`, status: 409 };
  }

  return { request: mapRequestRow(updatedRows[0]) };
}

function mapMessageRow(row) {
  return {
    id: String(row.id),
    requestId: String(row.request_id),
    senderId: row.sender_id,
    senderName: row.sender_name || null,
    senderAvatar: row.sender_avatar || null,
    body: row.body,
    createdAt: row.created_at,
  };
}

export async function getAuthorizedAcceptedRequest(requestId, userId) {
  const { rows } = await pool.query(
    `SELECT rr.id, rr.ride_id, rr.rider_id, rr.status, r.driver_id
     FROM ride_requests rr
     JOIN rides r ON r.id = rr.ride_id
     WHERE rr.id = $1
     LIMIT 1`,
    [requestId]
  );
  const row = rows[0];
  if (!row) return { error: 'Request not found.', status: 404 };

  if (row.rider_id !== userId && row.driver_id !== userId) {
    return { error: 'You are not part of this ride request.', status: 403 };
  }

  if (row.status !== 'ACCEPTED') {
    return { error: 'Chat is only available for accepted requests.', status: 409 };
  }

  return { request: row };
}

export async function getMessagesByRequestId(requestId) {
  const { rows } = await pool.query(
    `SELECT m.*, u.name AS sender_name, u.avatar_url AS sender_avatar
     FROM messages m
     LEFT JOIN users u ON u.id = m.sender_id
     WHERE m.request_id = $1
     ORDER BY m.created_at ASC`,
    [requestId]
  );
  return rows.map(mapMessageRow);
}

export async function addMessage({ requestId, senderId, body }) {
  const { rows } = await pool.query(
    `WITH inserted AS (
       INSERT INTO messages (request_id, sender_id, body)
       VALUES ($1, $2, $3)
       RETURNING *
     )
     SELECT i.*, u.name AS sender_name, u.avatar_url AS sender_avatar
     FROM inserted i
     LEFT JOIN users u ON u.id = i.sender_id`,
    [requestId, senderId, body]
  );
  return mapMessageRow(rows[0]);
}
