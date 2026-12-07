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
      idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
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
    ]
  );
  return mapRideRow(rows[0]);
}
