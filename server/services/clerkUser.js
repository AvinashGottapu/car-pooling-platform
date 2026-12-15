import { clerkClient } from '@clerk/express';
import { upsertUser } from '../db.js';

const SYNC_TTL_MS = 5 * 60 * 1000;
const lastSynced = new Map();

/**
 * Fetch the latest user profile from Clerk and upsert it into PostgreSQL `users`.
 */
export async function syncClerkUser(userId, { force = false } = {}) {
  if (!userId) return null;

  const cachedAt = lastSynced.get(userId);
  if (!force && cachedAt && Date.now() - cachedAt < SYNC_TTL_MS) {
    return null;
  }

  try {
    const clerkUser = await clerkClient.users.getUser(userId);
    const fullName = [clerkUser.firstName, clerkUser.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();
    const email =
      clerkUser.emailAddresses?.find((e) => e.id === clerkUser.primaryEmailAddressId)
        ?.emailAddress ||
      clerkUser.emailAddresses?.[0]?.emailAddress ||
      null;

    const verifiedPhone =
      clerkUser.phoneNumbers?.find(
        (p) => p.id === clerkUser.primaryPhoneNumberId && p.verification?.status === 'verified'
      ) ||
      clerkUser.phoneNumbers?.find((p) => p.verification?.status === 'verified') ||
      null;

    const name = fullName || clerkUser.username || email?.split('@')[0] || 'User';

    const saved = await upsertUser({
      id: userId,
      name,
      email,
      avatarUrl: clerkUser.imageUrl || null,
      phoneNumber: verifiedPhone?.phoneNumber || null,
      phoneVerified: Boolean(verifiedPhone),
    });

    lastSynced.set(userId, Date.now());
    return saved;
  } catch (err) {
    console.warn('Could not sync Clerk user profile:', err.message);
    return null;
  }
}
