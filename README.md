# CampusPool — Car & Bike Pooling Platform

A production-style **Campus Car & Bike Pooling Platform** built to practice real-world backend engineering, PostgreSQL concurrency, geospatial route matching (PostGIS), and system design.

## Tech Stack
- **Frontend:** React, Vite, Tailwind CSS, Axios
- **Backend:** Node.js, Express (ESM)
- **Database:** PostgreSQL + PostGIS (`btree_gist` enabled) via Docker (`pg`)

## Current Features
- **Feature 1 — Publish a Ride (`POST /api/rides`, `GET /api/rides`)**
  - Car & Bike pooling support (`BIKE` restricted to 1 pillion seat)
  - `Idempotency-Key` protection against duplicate submissions (`UNIQUE` partial index)
  - API + PostgreSQL `CHECK` constraint validation (`departureTime - currentTime > 15 mins`, `estimatedArrivalAt >= departureAt + 10 mins`)
  - Overlap protection for the same driver (`EXCLUDE USING gist` on `tstzrange`)

## Quick Start

1. **Start PostgreSQL + PostGIS:**
   ```bash
   docker compose up -d
   ```

2. **Configure environment variables:**
   Copy `server/.env.example` → `server/.env` and `client/.env.example` → `client/.env`.

3. **Run Backend & Frontend:**
   ```bash
   npm --prefix server install
   npm --prefix server run dev

   npm --prefix client install
   npm --prefix client run dev
   ```

## Engineering & Interview Notes
See [docs/INTERVIEW_NOTES.md](./docs/INTERVIEW_NOTES.md) for concise notes on every concurrency and edge-case problem solved.
