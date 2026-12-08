# CampusPool — Problem & Solution Notes

---

## Feature 1: Create / Publish a Ride (`POST /api/rides`)

### Problem - 1: Duplicate Rides When User Clicks Twice or Wi-Fi Drops
- **Problem:** When a student clicks **Publish Ride** on weak Wi-Fi, the server might save the ride, but the reply gets lost. Thinking it failed, the student clicks again—creating 2 same rides in the database.
- **How we solved it:** When the form opens, React creates one random ID (`Idempotency-Key`) and sends it with the request. PostgreSQL has a `UNIQUE` rule on this key—if the same key arrives again, the database blocks the second insert (`23505` error), and our server catches it and simply returns the first saved ride.
- **When does the key change?** Only after a successful `200` or `201` reply (so the next new ride gets a fresh key); if the network fails, React keeps the **same** key for the retry.

### Problem - 2: Frontend Bypass / Bad Ride Data
- **Problem:** Anyone can skip the React form (using Postman or `curl`) and send bad data—like a **Bike** with 5 seats, negative price, same start and end place, or a past time.
- **How we solved it:** We never trust the frontend. Our API checks all inputs (`departureTime - currentTime > 15 mins`, `BIKE = 1 seat`, `CAR = 1–6 seats`, `price >= 0`, `origin !== destination`) before saving, and PostgreSQL also enforces these rules with `CHECK` constraints so bad data can never enter the database.

### Problem - 3: Same Driver Publishing Two Overlapping Rides
- **Problem:** A driver shouldn't be able to post two rides at the same time (like 5:00 PM and 5:30 PM), even from two tabs at the exact same millisecond. A normal `SELECT` check in Node.js fails if both requests check before either saves.
- **How we solved it:** We added `driver_id`, `estimated_arrival_at` (provided by the driver, checked `> departure_at`), and PostgreSQL's `btree_gist` `EXCLUDE USING gist` rule on `(driver_id, time_window)` for `OPEN` rides. PostgreSQL checks overlapping time windows atomically inside the index, and if it overlaps, our server catches `23P01` and returns `409 Conflict`.

### Quick Note: B-Tree vs. GiST (PostgreSQL Indexes)
- **B-Tree:** Normal index for simple exact matches and sorting (`Numbers, Dates, Text` using `=`, `>`, `<`) — e.g. `Idempotency-Key`.
- **GiST:** Special index for **ranges and map/location data** (`Time ranges, Maps/PostGIS` using `&&` overlap, `@>` contains, spatial search) — e.g. overlapping ride times & route matching.

| | **B-Tree** | **GiST** |
| :--- | :--- | :--- |
| **Type** | Traditional index | Generalized search tree (boxes/containers) |
| **Best for** | Exact match & sorting | Ranges, maps, & spatial search |
| **Data** | Numbers, dates, text | Time ranges (`tstzrange`), geometry / PostGIS |
| **Operators** | `=`, `>`, `<` | `&&` (overlaps), `@>` (contains), map distance |

---


## Feature 2: Find Rides Along Any Route (`GET /api/rides/search`)

### Problem - 1: Plain Text Can't Match Middle Stops or Different Highways
- **Problem:** If a driver posts **Vizag → Hyderabad** (via **Vijayawada**), a rider searching **Vijayawada → Hyderabad** should match. But if the driver goes via **Warangal**, it should **not** match. Plain text `origin` and `destination` can't tell which road was taken.
- **How we solved it:** On publish, **Nominatim** converts city names (plus optional `viaStops`) into GPS points, and **OSRM** returns the real driving road as a `LineString` (hundreds of road points). PostgreSQL + PostGIS stores that road line in `route_geom`.

### Problem - 2: Pickup & Drop Must Be Near the Road and in the Same Direction
- **Problem:** Both `pickup` and `drop` must be close to the driver's road, and `pickup` must come **before** `drop` (so **Hyderabad → Vijayawada** doesn't match a **Vizag → Hyderabad** ride).
- **How we solved it:** On search, PostGIS checks two rules on `route_geom`:
  1. `ST_DWithin(route_geom::geography, point::geography, radiusMeters)` — ensures `pickup` and `drop` are within the max detour (e.g. 15 km) of the road.
  2. `ST_LineLocatePoint(route_geom, pickup) < ST_LineLocatePoint(route_geom, drop)` — turns each point into a `0.0 → 1.0` position along the road and ensures `pickup` comes first.

### Problem - 3: Fast Search With Many Rides
- **Problem:** Checking thousands of road points for every ride in the table would be slow.
- **How we solved it:** We added a `GIST` index (`rides_route_geog_idx`) on `route_geom::geography`. PostgreSQL first filters using each route's **bounding box** ($O(\log n)$) to skip far-away rides in microseconds, then runs exact distance math only on the few nearby routes.
- parent is the largest box containing all small boxes (child ) then so far... 
---
