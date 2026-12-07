# Pooling Server

Minimal Express server for the Pooling app.

Setup

1. Install dependencies

```bash
cd server
npm install
```

2. Create a `.env` file based on `.env.example` and adjust values.

3. Run in development:

```bash
npm run dev
```

API

- `GET /api/rides` - list rides
- `POST /api/rides` - create ride { from,to,date,seats,price,driverId }
- `POST /api/rides/:id/join` - join ride { userId }
