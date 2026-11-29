import crypto from 'node:crypto';
import { firebaseAuth } from './firebase.js';
import { ApiError } from './api.js';

/**
 * Updates an EXISTING Firebase Auth user when HR/Admin edits the employee record
 * (e.g. changes status to INACTIVE → disables the Firebase account).
 * 
 * NEVER sets emailVerified=true — employees prove email ownership themselves via:
 *  - Google Sign-In (Google already verified the email)
 *  - Firebase password-reset email link (clicking link verifies email)
 *
 * Password may be set here by HR/Admin only for initial setup (e.g. shared
 * onboarding credentials on first day), always with emailVerified=false so the
 * employee must still verify their email before the portal lets them in.
 */
export async function provisionEmployeeFirebaseAuth({
  email,
  fullName,
  password,
  active,
  auth = firebaseAuth(),
}) {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalizedEmail) throw new ApiError(400, 'Valid email is required.');

  const hasPassword = typeof password === 'string' && password.length > 0;
  if (hasPassword && password.length < 6) {
    throw new ApiError(400, 'Password must be at least 6 characters.');
  }

  let existingUser = null;
  try {
    existingUser = await auth.getUserByEmail(normalizedEmail);
  } catch (err) {
    if (err?.code !== 'auth/user-not-found') {
      throw new ApiError(
        502,
        err?.message || 'Unable to verify employee account with Firebase Auth.',
      );
    }
  }

  if (existingUser) {
    const updates = {};
    // HR/Admin may set a password for initial onboarding — emailVerified stays false
    // so the employee must still verify before they can sign in
    if (hasPassword) updates.password = password;
    if (typeof fullName === 'string' && fullName.trim()) {
      updates.displayName = fullName.trim();
    }
    // Reflect ACTIVE/INACTIVE directly on Firebase account
    if (typeof active === 'boolean') {
      updates.disabled = !active;
    }

    if (Object.keys(updates).length > 0) {
      try {
        await auth.updateUser(existingUser.uid, updates);
      } catch (err) {
        throw new ApiError(400, err?.message || 'Failed to update Firebase Auth user.');
      }
    }
    return existingUser.uid;
  }

  // No Firebase user yet — only create one if a password is provided
  if (!hasPassword) {
    return null;
  }

  try {
    const created = await auth.createUser({
      email: normalizedEmail,
      password,
      emailVerified: false, // employee must verify via email link or Google
      displayName: typeof fullName === 'string' && fullName.trim() ? fullName.trim() : undefined,
      disabled: active === false,
    });
    return created.uid;
  } catch (err) {
    throw new ApiError(400, err?.message || 'Failed to create Firebase Auth user.');
  }
}

/**
 * Ensures an ACTIVE employee has a Firebase Auth user so Firebase Client SDK
 * can send them a password-reset/setup link. Uses a cryptographically-random
 * unknown password so no one — not HR, not the system, not an attacker who
 * reads this code — can sign in with it. The employee sets their real password
 * by clicking the Firebase-sent email link.
 */
export async function provisionEmployeeInvitationAccount({
  email,
  fullName,
  auth = firebaseAuth(),
}) {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalizedEmail) throw new ApiError(400, 'Valid company email is required.');

  try {
    const existing = await auth.getUserByEmail(normalizedEmail);
    // If disabled, they were deactivated — block invitation
    if (existing.disabled) {
      throw new ApiError(403, 'Your employee account is not active. Contact your HR / Admin.');
    }
    // User already exists (Google-only or already set password) — ready for reset link
    return existing.uid;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err?.code !== 'auth/user-not-found') {
      throw new ApiError(502, err?.message || 'Unable to check Firebase Auth account.');
    }
  }

  // Create a Firebase Auth user with an unknown random password.
  // Length 32 bytes = 43-char base64url — far beyond any brute-force threshold.
  const randomSecret = crypto.randomBytes(32).toString('base64url');
  try {
    const created = await auth.createUser({
      email: normalizedEmail,
      password: randomSecret,
      emailVerified: false,
      displayName: typeof fullName === 'string' && fullName.trim() ? fullName.trim() : undefined,
      disabled: false,
    });
    return created.uid;
  } catch (err) {
    throw new ApiError(400, err?.message || 'Failed to prepare employee invitation account.');
  }
}
