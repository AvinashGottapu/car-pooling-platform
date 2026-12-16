import { Server } from 'socket.io';
import { verifyToken } from '@clerk/express';
import { getAuthorizedAcceptedRequest, addMessage } from './db.js';
import { syncClerkUser } from './services/clerkUser.js';

export function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  // Authenticate socket connection with Clerk JWT
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) {
        return next(new Error('Authentication required'));
      }

      const payload = await verifyToken(token, {
        secretKey: process.env.CLERK_SECRET_KEY,
      });
      if (!payload?.sub) {
        return next(new Error('Invalid token'));
      }

      socket.userId = payload.sub;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('join_chat', async (rawRequestId, ack) => {
      try {
        const requestId = Number(rawRequestId);
        if (!Number.isInteger(requestId) || requestId <= 0) {
          return ack?.({ error: 'Invalid request ID.' });
        }

        const authCheck = await getAuthorizedAcceptedRequest(requestId, socket.userId);
        if (authCheck.error) {
          return ack?.({ error: authCheck.error });
        }

        socket.join(`request:${requestId}`);
        ack?.({ ok: true });
      } catch {
        ack?.({ error: 'Could not join chat.' });
      }
    });

    socket.on('send_message', async ({ requestId: rawRequestId, body }, ack) => {
      try {
        const requestId = Number(rawRequestId);
        const cleanBody = typeof body === 'string' ? body.trim() : '';

        if (!Number.isInteger(requestId) || requestId <= 0) {
          return ack?.({ error: 'Invalid request ID.' });
        }
        if (!cleanBody || cleanBody.length > 1000) {
          return ack?.({ error: 'Message must be between 1 and 1000 characters.' });
        }

        const authCheck = await getAuthorizedAcceptedRequest(requestId, socket.userId);
        if (authCheck.error) {
          return ack?.({ error: authCheck.error });
        }

        await syncClerkUser(socket.userId);
        const saved = await addMessage({
          requestId,
          senderId: socket.userId,
          body: cleanBody,
        });

        io.to(`request:${requestId}`).emit('new_message', saved);
        ack?.({ ok: true, message: saved });
      } catch (err) {
        console.error('Socket send_message error:', err);
        ack?.({ error: 'Could not send message.' });
      }
    });
  });

  return io;
}
