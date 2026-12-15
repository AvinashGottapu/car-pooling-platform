import crypto from 'crypto';
import axios from 'axios';
import { getAuth } from '@clerk/express';
import { getUserById, isPhoneTakenByOtherUser, markPhoneVerified } from '../db.js';
import { syncClerkUser } from '../services/clerkUser.js';

const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const otpStore = new Map();

function normalizePhone(raw) {
  const cleaned = String(raw || '').replace(/[\s\-()]/g, '');
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) return cleaned;
  return null;
}

function maskPhone(phone) {
  if (!phone || phone.length < 4) return null;
  return `${phone.slice(0, 3)}••••${phone.slice(-4)}`;
}

/**
 * GET /api/users/me - Return signed-in user's profile and verification status.
 */
export async function getMe(req, res) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to view your profile.' });
  }

  await syncClerkUser(userId);
  const user = await getUserById(userId);
  if (!user) {
    return res.status(404).json({ error: 'User profile not found.' });
  }

  res.json({
    ...user,
    phoneNumber: maskPhone(user.phoneNumber),
  });
}

/**
 * POST /api/users/verify-phone/start - Generate and send a 6-digit phone OTP.
 */
export async function startPhoneVerification(req, res) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to verify your phone.' });
  }

  const phoneNumber = normalizePhone(req.body?.phoneNumber);
  if (!phoneNumber) {
    return res.status(400).json({
      error: 'Enter a valid 10-digit mobile number or +countrycode number.',
    });
  }

  await syncClerkUser(userId);

  if (await isPhoneTakenByOtherUser(phoneNumber, userId)) {
    return res.status(409).json({
      error: 'This phone number is already linked to another account. Please use a different number.',
    });
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  otpStore.set(userId, {
    otp,
    phoneNumber,
    expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0,
  });

  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER } = process.env;
  if (TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && TWILIO_PHONE_NUMBER) {
    try {
      const auth = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64');
      const body = new URLSearchParams({
        To: phoneNumber,
        From: TWILIO_PHONE_NUMBER,
        Body: `Your pooling verification OTP is ${otp}. Valid for 5 minutes.`,
      });

      await axios.post(
        `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`,
        body,
        { headers: { Authorization: `Basic ${auth}` }, timeout: 8000 }
      );

      return res.json({
        sent: true,
        mode: 'sms',
        maskedPhone: maskPhone(phoneNumber),
      });
    } catch (err) {
      console.warn(
        'Twilio SMS failed, falling back to devOtp:',
        err.response?.data?.message || err.message
      );
    }
  }

  console.log(`[DEV OTP] ${phoneNumber} -> ${otp}`);
  res.json({
    sent: true,
    mode: 'dev',
    maskedPhone: maskPhone(phoneNumber),
    devOtp: otp,
  });
}

/**
 * POST /api/users/verify-phone/confirm - Verify 6-digit OTP and mark phone verified.
 */
export async function confirmPhoneVerification(req, res) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ error: 'Please sign in to verify your phone.' });
  }

  const otp = String(req.body?.otp || '').trim();
  if (!/^\d{6}$/.test(otp)) {
    return res.status(400).json({ error: 'Enter the 6-digit OTP.' });
  }

  const entry = otpStore.get(userId);
  if (!entry) {
    return res.status(400).json({ error: 'No active OTP found. Please request a new one.' });
  }

  if (Date.now() > entry.expiresAt) {
    otpStore.delete(userId);
    return res.status(400).json({ error: 'OTP expired. Please request a new one.' });
  }

  entry.attempts += 1;
  if (entry.attempts > MAX_OTP_ATTEMPTS) {
    otpStore.delete(userId);
    return res.status(429).json({ error: 'Too many wrong attempts. Request a new OTP.' });
  }

  if (entry.otp !== otp) {
    return res.status(400).json({ error: 'Incorrect OTP.' });
  }

  otpStore.delete(userId);
  try {
    const updated = await markPhoneVerified(userId, entry.phoneNumber);
    res.json({
      ...updated,
      phoneNumber: maskPhone(updated.phoneNumber),
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        error: 'This phone number is already linked to another account. Please use a different number.',
      });
    }
    throw err;
  }
}
