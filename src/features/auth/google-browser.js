'use client';

import {
  GoogleAuthProvider,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
} from 'firebase/auth';

const REDIRECT_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
  'auth/cancelled-popup-request',
]);

/**
 * Detects iOS / iPadOS browsers (all of which use WebKit + ITP).
 * On iOS, signInWithRedirect with same-domain auth proxy + browserSessionPersistence
 * avoids WebKit popup/third-party storage failures.
 */
export function isIOSBrowser() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  // iPadOS 13+ reports Macintosh in UA with touch support
  return /Macintosh/i.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1;
}

export function createGoogleProvider() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

/**
 * Starts Google authentication using redirect on iOS WebKit browsers and
 * popup (with automatic redirect fallback if blocked) on desktop/Android.
 * Returns the UserCredential for popup sign-in, or null when a redirect starts.
 */
export async function startGoogleAuth(auth) {
  const provider = createGoogleProvider();
  if (isIOSBrowser()) {
    await signInWithRedirect(auth, provider);
    return null;
  }
  try {
    return await signInWithPopup(auth, provider);
  } catch (error) {
    if (REDIRECT_FALLBACK_CODES.has(error?.code)) {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw error;
  }
}

export async function readGoogleRedirectResult(auth) {
  const result = await getRedirectResult(auth);
  return result?.user ? result : null;
}

export function isMissingInitialStateError(error) {
  const code = String(error?.code || '').toLowerCase();
  const message = String(error?.message || '').toLowerCase();
  return code === 'auth/missing-initial-state' || message.includes('missing initial state');
}
