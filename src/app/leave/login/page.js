'use client';
import { useState, useEffect } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signOut,
  setPersistence,
  browserSessionPersistence,
} from 'firebase/auth';
import { getLeaveRoleDashboard } from '@/lib/leave-roles';
import {
  startGoogleAuth,
  readGoogleRedirectResult,
  isMissingInitialStateError,
} from '@/features/auth/google-browser';

let pending;
function leaveClientAuth() {
  return (pending ||= (async () => {
    const r = await fetch('/api/auth/config', { cache: 'no-store' });
    const config = await r.json();
    if (!config.configured) throw new Error('Sign-in not configured.');
    const app =
      getApps().find(a => a.name === 'leave-web') ||
      initializeApp(config.firebase, 'leave-web');
    const auth = getAuth(app);
    await setPersistence(auth, browserSessionPersistence);
    return auth;
  })().catch(e => {
    pending = null;
    throw e;
  }));
}

function friendlyAuthError(err) {
  if (isMissingInitialStateError(err)) {
    return 'Browser storage was blocked during Google sign-in. Allow cookies/site storage or exit Private Browsing, then try again.';
  }
  switch (err?.code) {
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was cancelled. Please try again.';
    case 'auth/popup-blocked':
      return 'Allow popups for this site, then try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/user-disabled':
      return 'Your account is inactive. Please contact your admin team.';
    default:
      return err?.message || 'Sign-in failed. Please try again.';
  }
}

export default function LeaveLoginPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Complete existing session or returning Google redirect sign-in
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/leave/session', { cache: 'no-store' });
        const data = res.ok ? await res.json() : null;
        if (active && data?.authenticated && data?.dashboard) {
          window.location.replace(data.dashboard);
          return;
        }
      } catch {}

      let auth;
      try {
        auth = await leaveClientAuth();
        const cred = await readGoogleRedirectResult(auth);
        if (!active || !cred?.user) return;
        setBusy(true);
        const idToken = await cred.user.getIdToken(true);
        await exchangeToken(idToken);
      } catch (err) {
        if (active) {
          setError(friendlyAuthError(err));
          setBusy(false);
        }
      } finally {
        if (auth) await signOut(auth).catch(() => {});
      }
    })();
    return () => { active = false; };
  }, []);

  async function loginWithGoogle() {
    setBusy(true);
    setError('');
    let auth;
    let redirecting = false;
    try {
      auth = await leaveClientAuth();
      const cred = await startGoogleAuth(auth);
      if (!cred) {
        redirecting = true;
        return;
      }
      const idToken = await cred.user.getIdToken(true);
      await exchangeToken(idToken);
    } catch (err) {
      setError(friendlyAuthError(err));
      setBusy(false);
    } finally {
      if (auth && !redirecting) await signOut(auth).catch(() => {});
    }
  }

  async function exchangeToken(idToken) {
    const res = await fetch('/api/leave/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Sign-in failed. Please try again.');
      setBusy(false);
      return;
    }
    window.location.replace(getLeaveRoleDashboard(data.role));
  }

  return (
    <section className="leave-auth-shell">
      <div className="leave-auth-card">
        <div className="leave-auth-brand">
          <img src="/codeemy-technologies.png" alt="CodeEmy" width={180} />
          <h1>Employee Portal</h1>
          <p>Leave, Permission/OD &amp; Attendance</p>
        </div>

        <button className="leave-google-btn" onClick={loginWithGoogle} disabled={busy}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.9-1.75 2.98-4.33 2.98-7.36Z" />
            <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.24-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.07v2.59A10 10 0 0 0 12 22Z" />
            <path fill="#FBBC05" d="M6.41 13.92a6 6 0 0 1 0-3.84V7.49H3.07a10 10 0 0 0 0 9.02l3.34-2.59Z" />
            <path fill="#EA4335" d="M12 5.96c1.47 0 2.79.5 3.82 1.49l2.87-2.87A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.93 5.49l3.34 2.59A5.99 5.99 0 0 1 12 5.96Z" />
          </svg>
          {busy ? 'Signing in…' : 'Continue with Google'}
        </button>

        {error && (
          <p className="leave-auth-error" role="alert">
            {error}
          </p>
        )}

        <p className="leave-auth-note">
          Sign in with your Google account registered by the Admin team. You will be routed
          automatically to your assigned dashboard.
        </p>
      </div>
    </section>
  );
}
