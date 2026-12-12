import { randomBytes } from 'node:crypto';
import { firebaseAuth } from './firebase';
import { ApiError } from './api';

export function validateAdminPassword(rawPassword, { required = false } = {}) {
  const password = typeof rawPassword === 'string' ? rawPassword.trim() : '';
  if (!password) {
    if (required) throw new ApiError(400, 'Password must be between 6 and 128 characters.');
    return '';
  }
  if (password.length < 6 || password.length > 128) {
    throw new ApiError(400, 'Password must be between 6 and 128 characters.');
  }
  return password;
}

/**
 * Creates or updates a Firebase Auth user with verified email so Admin-provisioned
 * users and employees can sign in with the exact email & password set by Admin.
 */
export async function provisionFirebaseAccount(
  email,
  { password = '', displayName = '', disabled = false } = {},
) {
  const auth = firebaseAuth();
  try {
    const existing = await auth.getUserByEmail(email);
    const updatePayload = {
      emailVerified: true,
      disabled: Boolean(disabled),
    };
    if (displayName) updatePayload.displayName = displayName;
    if (password) updatePayload.password = password;
    const updated = await auth.updateUser(existing.uid, updatePayload);
    return updated.uid;
  } catch (err) {
    if (err?.code === 'auth/user-not-found') {
      const created = await auth.createUser({
        email,
        password: password || randomBytes(24).toString('base64url'),
        ...(displayName ? { displayName } : {}),
        emailVerified: true,
        disabled: Boolean(disabled),
      });
      return created.uid;
    }
    throw new ApiError(400, err?.message || 'Could not provision Firebase authentication account.');
  }
}
