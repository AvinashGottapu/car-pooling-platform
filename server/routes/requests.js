import express from 'express';
import {
  listMyRequests,
  cancelRequest,
  acceptRequest,
  rejectRequest,
} from '../controllers/requestsController.js';

const router = express.Router();

// GET /api/requests/mine - list signed-in rider's requests
router.get('/mine', listMyRequests);

// PATCH /api/requests/:id/cancel - rider cancels a PENDING or ACCEPTED request
router.patch('/:id/cancel', cancelRequest);

// PATCH /api/requests/:id/accept - driver accepts a PENDING request
router.patch('/:id/accept', acceptRequest);

// PATCH /api/requests/:id/reject - driver rejects a PENDING request
router.patch('/:id/reject', rejectRequest);

export default router;
