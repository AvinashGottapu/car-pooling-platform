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
    totalSeats: row.total_seats,
    availableSeats: row.available_seats,
    pricePerSeat: Number(row.price_per_seat),
    status: row.status,
    viaStops: row.via_stops || [],
    createdAt: row.created_at,
  };
}

export async function initDB() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);
}

export async function getRides() {
  const { rows } = await pool.query(
    'SELECT * FROM rides ORDER BY created_at DESC'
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
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
      $13,
      ST_SetSRID(ST_MakePoint($14, $15), 4326),
      ST_SetSRID(ST_MakePoint($16, $17), 4326),
      ST_SetSRID(ST_GeomFromGeoJSON($18), 4326)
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
      ROUND((ST_Distance(r.route_geom::geography, s.pickup_pt::geography) / 1000.0)::numeric, 2) AS pickup_distance_km,
      ROUND((ST_Distance(r.route_geom::geography, s.drop_pt::geography) / 1000.0)::numeric, 2) AS drop_distance_km
    FROM rides r, search_pts s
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
