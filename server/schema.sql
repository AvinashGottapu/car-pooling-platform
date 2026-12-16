-- Enable PostGIS for geospatial route matching & btree_gist for exclusion constraints
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS rides (
  id BIGSERIAL PRIMARY KEY,
  driver_id TEXT NOT NULL DEFAULT 'demo-driver',
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  departure_at TIMESTAMPTZ NOT NULL,
  estimated_arrival_at TIMESTAMPTZ,
  vehicle_type TEXT NOT NULL DEFAULT 'CAR',
  vehicle_model TEXT,
  total_seats INTEGER NOT NULL,
  available_seats INTEGER NOT NULL,
  price_per_seat NUMERIC(10, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OPEN',
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade existing table safely without losing saved rides
ALTER TABLE rides ADD COLUMN IF NOT EXISTS driver_id TEXT NOT NULL DEFAULT 'demo-driver';
ALTER TABLE rides ADD COLUMN IF NOT EXISTS estimated_arrival_at TIMESTAMPTZ;
UPDATE rides SET estimated_arrival_at = departure_at + interval '2 hours' WHERE estimated_arrival_at IS NULL;
ALTER TABLE rides ALTER COLUMN estimated_arrival_at SET NOT NULL;
ALTER TABLE rides ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

-- Prevent duplicate rides on double-click / network retry
CREATE UNIQUE INDEX IF NOT EXISTS rides_idempotency_key_idx
  ON rides (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- DB-level invariants (never trust frontend alone)
ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_vehicle_type_check;
ALTER TABLE rides ADD CONSTRAINT rides_vehicle_type_check
  CHECK (vehicle_type IN ('CAR', 'BIKE'));

ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_seats_range_check;
ALTER TABLE rides ADD CONSTRAINT rides_seats_range_check
  CHECK (total_seats >= 1 AND total_seats <= 6 AND available_seats >= 0 AND available_seats <= total_seats);

ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_bike_seat_check;
ALTER TABLE rides ADD CONSTRAINT rides_bike_seat_check
  CHECK (vehicle_type <> 'BIKE' OR total_seats = 1);

ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_price_check;
ALTER TABLE rides ADD CONSTRAINT rides_price_check
  CHECK (price_per_seat >= 0);

ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_route_diff_check;
ALTER TABLE rides ADD CONSTRAINT rides_route_diff_check
  CHECK (LOWER(TRIM(origin)) <> LOWER(TRIM(destination)));

ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_arrival_after_departure_check;
ALTER TABLE rides ADD CONSTRAINT rides_arrival_after_departure_check
  CHECK (estimated_arrival_at > departure_at);

-- Prevent overlapping OPEN rides for the same driver
ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_no_driver_overlap;
ALTER TABLE rides ADD CONSTRAINT rides_no_driver_overlap
  EXCLUDE USING gist (
    driver_id WITH =,
    tstzrange(departure_at, estimated_arrival_at, '[)') WITH &&
  )
  WHERE (status = 'OPEN');

-- Geospatial columns for PostGIS route matching
ALTER TABLE rides ADD COLUMN IF NOT EXISTS via_stops TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE rides ADD COLUMN IF NOT EXISTS origin_point GEOMETRY(Point, 4326);
ALTER TABLE rides ADD COLUMN IF NOT EXISTS destination_point GEOMETRY(Point, 4326);
ALTER TABLE rides ADD COLUMN IF NOT EXISTS route_geom GEOMETRY(LineString, 4326);
ALTER TABLE rides ADD COLUMN IF NOT EXISTS vehicle_plate TEXT;

CREATE INDEX IF NOT EXISTS rides_route_geog_idx
  ON rides USING GIST ((route_geom::geography));


-- Verified user profiles synced from Clerk
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Passenger verification & trust level
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_number TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS id_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS id_verified_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_provider_ref TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS trust_level TEXT NOT NULL DEFAULT 'BASIC';

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_trust_level_check;
ALTER TABLE users ADD CONSTRAINT users_trust_level_check
  CHECK (trust_level IN ('BASIC', 'PHONE_VERIFIED', 'ID_VERIFIED'));

-- One verified phone number can belong to only one account
CREATE UNIQUE INDEX IF NOT EXISTS users_verified_phone_idx
  ON users (phone_number)
  WHERE phone_verified = TRUE AND phone_number IS NOT NULL;

-- Government ID type & Driver License (DL) verification
ALTER TABLE users ADD COLUMN IF NOT EXISTS id_type TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS dl_status TEXT NOT NULL DEFAULT 'UNVERIFIED';
ALTER TABLE users ADD COLUMN IF NOT EXISTS dl_number_masked TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS dl_classes TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS dl_expires_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS vehicle_plate TEXT;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_id_type_check;
ALTER TABLE users ADD CONSTRAINT users_id_type_check
  CHECK (id_type IS NULL OR id_type IN ('AADHAAR', 'PAN', 'VOTER_ID', 'PASSPORT'));

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_dl_status_check;
ALTER TABLE users ADD CONSTRAINT users_dl_status_check
  CHECK (dl_status IN ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED'));

-- Feature 3: Request-to-Join + Driver Approval
CREATE TABLE IF NOT EXISTS ride_requests (
  id BIGSERIAL PRIMARY KEY,
  ride_id BIGINT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  rider_id TEXT NOT NULL,
  pickup_label TEXT,
  drop_label TEXT,
  seats_requested INTEGER NOT NULL DEFAULT 1,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE ride_requests DROP CONSTRAINT IF EXISTS ride_requests_seats_check;
ALTER TABLE ride_requests ADD CONSTRAINT ride_requests_seats_check
  CHECK (seats_requested >= 1 AND seats_requested <= 6);

ALTER TABLE ride_requests DROP CONSTRAINT IF EXISTS ride_requests_status_check;
ALTER TABLE ride_requests ADD CONSTRAINT ride_requests_status_check
  CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED'));

-- Prevent duplicate requests on double-click / network retry
CREATE UNIQUE INDEX IF NOT EXISTS ride_requests_idempotency_key_idx
  ON ride_requests (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- One active or previously rejected request per rider per ride (CANCELLED can re-request)
DROP INDEX IF EXISTS ride_requests_active_rider_idx;
CREATE UNIQUE INDEX ride_requests_active_rider_idx
  ON ride_requests (ride_id, rider_id)
  WHERE status IN ('PENDING', 'ACCEPTED', 'REJECTED');

CREATE INDEX IF NOT EXISTS ride_requests_ride_status_idx
  ON ride_requests (ride_id, status);


-- Feature 6: Real-time chat messages (only for ACCEPTED requests)
CREATE TABLE IF NOT EXISTS messages (
  id BIGSERIAL PRIMARY KEY,
  request_id BIGINT NOT NULL REFERENCES ride_requests(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_body_length_check;
ALTER TABLE messages ADD CONSTRAINT messages_body_length_check
  CHECK (LENGTH(TRIM(body)) BETWEEN 1 AND 1000);

CREATE INDEX IF NOT EXISTS messages_request_created_idx
  ON messages (request_id, created_at ASC);
