import { getAuth } from '@clerk/express';
import { getAuthorizedAcceptedRequest, getMessagesByRequestId } from '../db.js';

/**
 * GET /api/requests/:id/messages - Fetch chat history for an ACCEPTED request.
 */
export async function listRequestMessages(req, res) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to view chat messages.' });
  }

  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    return res.status(400).json({ error: 'Invalid request ID.' });
  }

  try {
    const authCheck = await getAuthorizedAcceptedRequest(requestId, userId);
    if (authCheck.error) {
      return res.status(authCheck.status).json({ error: authCheck.error });
    }

    const messages = await getMessagesByRequestId(requestId);
    res.json(messages);
  } catch (err) {
    console.error('Failed to fetch messages:', err);
    res.status(500).json({ error: 'Database error fetching messages.' });
  }
}
