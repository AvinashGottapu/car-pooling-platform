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


## Feature 3: Request-to-Join & Driver Approval (`POST /api/rides/:id/requests`, `PATCH /api/requests/:id/accept`)

### Why Request-to-Join Instead of Instant Booking?
- In car and bike pooling, drivers want to check who is joining (verified name, photo, pickup/drop, note) before approving — instead of giving the seat to whoever clicks first.
- Multiple riders can send a `PENDING` request, and the driver chooses who to **Accept** or **Reject**.

### Topic 1: Duplicate Requests on Weak Wi-Fi or Double-Click
- **Problem:** If Wi-Fi drops after saving a `PENDING` request, the browser retries and could create 2 requests. Or a rider could open two tabs and click at the same time.
- **How we solved it:**
  1. `Idempotency-Key` (`ride_requests_idempotency_key_idx` `UNIQUE` index) — retries with the same key return `200 OK` with the original saved request (`idempotentReplay: true`).
  2. `ride_requests_active_rider_idx` (`UNIQUE (ride_id, rider_id) WHERE status IN ('PENDING', 'ACCEPTED', 'REJECTED')`) — PostgreSQL allows only one active/rejected request per rider per ride (blocking duplicate tabs and preventing rejected riders from spamming, while still allowing `CANCELLED` riders to re-request).

### Topic 2: Stopping Overbooking When Driver Accepts (`FOR UPDATE` Lock)
- **Problem:** If `1` seat is left and a driver clicks **Accept** on two requests in two tabs at the exact same millisecond, both normal `SELECT` queries would read `available_seats = 1` and both would accept — overbooking the ride.
- **How we solved it:** `acceptRideRequest` wraps the work in `BEGIN ... COMMIT` and uses `SELECT ... FOR UPDATE` on `ride_requests` and `rides`. Tab 2 **waits** at the row lock until Tab 1 commits (`available_seats = 0`), then sees `0` seats left and returns `409 Conflict`.

### Topic 3: Safe Cancel & Seat Restore
- **Problem:** A rider might cancel a `PENDING` request, or cancel an already `ACCEPTED` request (so the seat must go back to the ride), even at the same instant a driver clicks Accept.
- **How we solved it:** `cancelRideRequest` locks the `ride_requests` row with `FOR UPDATE`, marks it `CANCELLED`, and if it was `ACCEPTED`, atomically adds `seats_requested` back to `rides.available_seats` inside the same transaction.

### Topic 4: Avoiding Deadlocks Between Accept & Cancel
- **Problem:** If `Accept` locks `rides` then `ride_requests`, while `Cancel` locks `ride_requests` then `rides`, they could deadlock each other.
- **How we solved it:** Both `acceptRideRequest` and `cancelRideRequest` lock in the **exact same order** (`ride_requests` first → `rides` second), so deadlocks cannot happen between them.

### Topic 5: Syncing Verified User Profiles (`users`)
- **Problem:** Clerk stores user names and avatars, while PostgreSQL only had raw `user_...` IDs.
- **How we solved it:** `syncClerkUser(userId)` fetches the user's name, email, and avatar from Clerk and upserts them into PostgreSQL's `users` table (cached for 5 minutes in memory) so ride cards and request lists show real profiles.

---


## Feature 4: User Profile & Phone OTP Verification (`GET /api/users/me`, `POST /api/users/verify-phone/*`)

### Why Phone Verification?
- **Problem:** Gmail/Google accounts take 10 seconds to create, so fake accounts can spam join requests or not show up at pickup.
- **How we solved it:** Added a 6-digit **Phone OTP** flow (`start` → `confirm`) with a 5-minute expiry and a limit of 5 wrong attempts (`429 Too Many Requests`). Sends real SMS via Twilio when configured, and falls back to `devOtp` in local dev.

### Problem - 1: Same Phone Number Used on Multiple Accounts
- **Problem:** Without a uniqueness rule, one person could verify the same mobile number on 2–3 different accounts.
- **How we solved it:** Added a partial unique index `users_verified_phone_idx` (`UNIQUE (phone_number) WHERE phone_verified = TRUE AND phone_number IS NOT NULL`) so duplicate attempts return `409 Conflict`.
- **Why an Index instead of `ADD CONSTRAINT UNIQUE`?** PostgreSQL's `ADD CONSTRAINT UNIQUE` does **not** support a `WHERE` condition—it would lock even unverified numbers (`phone_verified = FALSE`). A `CREATE UNIQUE INDEX ... WHERE ...` enforces uniqueness **only** on verified numbers (and under the hood, every `UNIQUE` constraint in PostgreSQL uses a B-Tree index anyway).

### Problem - 2: Protecting User Privacy
- **Problem:** Exposing a user's real phone number on public cards or incoming requests is unsafe.
- **How we solved it:** `/api/users/me` masks the phone number (`+91••••0979`), and drivers reviewing requests on **My Rides** only see `riderPhoneVerified` (**Phone Verified** badge) — never the raw phone number.

---


## Feature 5: Driver Verification & Publish Gate (`POST /api/users/verify-id`, `POST /api/users/verify-driver`)

### Why Asymmetric Verification (Passenger vs. Driver)?
- **Problem:** Asking passengers for a Driving License creates unnecessary friction, while letting *anyone* publish rides without checking their license or ID is unsafe.
- **How we solved it:** Passengers only need **Phone OTP** to join, while drivers must pass **all 3 checks** before `POST /api/rides` allows publishing (`403 Forbidden` otherwise):
  1. **Phone Verified** (`phone_verified = true`)
  2. **Government ID Verified** (`id_verified = true`, `id_type` in `AADHAAR`, `PAN`, `VOTER_ID`, `PASSPORT`)
  3. **Active Driving License** (`dl_status = 'VERIFIED'` and `dl_expires_at > NOW()`)

### Problem - 1: Bike License vs. Car License
- **Problem:** A user with only a Bike license (`MCWG`) shouldn't be able to publish a Car ride (`LMV`).
- **How we solved it:** We store `dl_classes` (`TEXT[]`), and `POST /api/rides` checks that `CAR` has `LMV` and `BIKE` has `MCWG`.

### Problem - 2: Document Privacy & Multiple Vehicles per Driver
- **Problem:** Saving raw Aadhaar/DL numbers in the database is risky, and one driver might own both a Bike and a Car.
- **How we solved it:** We never store raw Aadhaar/PAN/DL numbers — only `id_type`, `kyc_provider_ref`, and `dl_number_masked` (`AP31••••2345`). And `vehicle_model` + `vehicle_plate` (both mandatory) are saved on each **ride** rather than locking the user to one vehicle.

---


## Feature 6: Real-Time Ride Chat (`Socket.IO` + PostgreSQL)

### Why In-App Chat?
- Lets the driver and accepted passenger coordinate the exact pickup spot in real time **without** sharing personal phone numbers.

### Problem - 1: Blocking Spam from Unapproved Users
- **Problem:** A `PENDING` or `REJECTED` user (or stranger) shouldn't be able to message the driver or read someone else's chat.
- **How we solved it:** `getAuthorizedAcceptedRequest(requestId, userId)` checks that `status === 'ACCEPTED'` **and** `userId` is either the ride's driver or that accepted passenger — enforced on both `GET /api/requests/:id/messages` and Socket.IO `join_chat` / `send_message`.

### Problem - 2: Authenticating WebSockets with Clerk
- **Problem:** Normal Express middleware (`clerkMiddleware`) doesn't automatically authenticate `Socket.IO` connections.
- **How we solved it:** React sends the Clerk JWT via `io(url, { auth: { token } })`, and `io.use(...)` verifies it with `verifyToken(...)` from `@clerk/express` before allowing the connection.

### Problem - 3: Instant Delivery + Keeping Chat History
- **Problem:** Pure WebSocket messages disappear on refresh if not saved, while DB-only queries aren't real-time.
- **How we solved it:** On `send_message`, the server first saves the message in PostgreSQL (`messages` table) and then emits `new_message` to the `request:<id>` room. Opening `/messages` loads past messages via REST and receives new ones live over Socket.IO.

---
