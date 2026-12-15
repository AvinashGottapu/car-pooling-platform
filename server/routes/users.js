import express from 'express';
import {
  getMe,
  startPhoneVerification,
  confirmPhoneVerification,
  verifyId,
  verifyDriver,
} from '../controllers/usersController.js';

const router = express.Router();

// GET /api/users/me - signed-in user's profile and verification status
router.get('/me', getMe);

// POST /api/users/verify-phone/start - send 6-digit OTP
router.post('/verify-phone/start', startPhoneVerification);

// POST /api/users/verify-phone/confirm - verify 6-digit OTP
router.post('/verify-phone/confirm', confirmPhoneVerification);

// POST /api/users/verify-id - verify Government ID (Aadhaar, PAN, Voter ID, Passport)
router.post('/verify-id', verifyId);

// POST /api/users/verify-driver - verify Driving License (LMV / MCWG)
router.post('/verify-driver', verifyDriver);

export default router;
