import http from 'http';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { clerkMiddleware } from '@clerk/express';
import ridesRouter from './routes/rides.js';
import requestsRouter from './routes/requests.js';
import usersRouter from './routes/users.js';
import { initDB } from './db.js';
import { initSocket } from './socket.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(clerkMiddleware());

app.use('/api/rides', ridesRouter);
app.use('/api/requests', requestsRouter);
app.use('/api/users', usersRouter);

app.get('/', (req, res) => {
  res.send({ ok: true, message: 'Pooling server running (PostgreSQL + PostGIS)' });
});

const PORT = process.env.PORT || 4000;
const httpServer = http.createServer(app);
initSocket(httpServer);

initDB()
  .then(() => {
    console.log('PostgreSQL + PostGIS schema initialized');
    httpServer.listen(PORT, () => {
      console.log(`Server listening on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize PostgreSQL:', err);
    process.exit(1);
  });
