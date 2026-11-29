'use client';
import { useState } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  GoogleAuthProvider,
  signOut,
  setPersistence,
  inMemoryPersistence,
} from 'firebase/auth';
import { getLeaveRoleDashboard } from '@/lib/leave-roles';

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
    await setPersistence(auth, inMemoryPersistence);
    return auth;
  })().catch(e => {
    pending = null;
    throw e;
  }));
}

function friendlyAuthError(err) {
  switch (err?.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. If new, click "First time? Set up your password" below.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was cancelled. Please try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/user-disabled':
      return 'Your account has been deactivated. Contact your HR / Admin.';
    default:
      return err?.message || 'Sign-in failed. Please try again.';
  }
}

// Mode: 'signin' | 'activate'
export default function LeaveLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState('signin');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [showResend, setShowResend] = useState(false);

  function resetMessages() {
    setError('');
    setInfo('');
    setShowResend(false);
  }

  // ── SIGN IN WITH GOOGLE ─────────────────────────────────────────────────────
  async function loginWithGoogle() {
    setBusy(true);
    resetMessages();
    let auth;
    try {
      auth = await leaveClientAuth();
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      // Google always verifies email ownership — token.email_verified === true
      const idToken = await cred.user.getIdToken(true);
      await exchangeToken(idToken);
    } catch (err) {
      setError(friendlyAuthError(err));
      setBusy(false);
    } finally {
      if (auth) await signOut(auth).catch(() => {});
    }
  }

  // ── SIGN IN WITH EMAIL + PASSWORD ───────────────────────────────────────────
  async function loginWithPassword(e) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    resetMessages();
    let auth;
    try {
      auth = await leaveClientAuth();
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!cred.user.emailVerified) {
        // Email not yet verified — send verification link and prompt user
        await sendEmailVerification(cred.user);
        setInfo(
          'Your email is not verified. We sent a verification link to your inbox. ' +
            'Click it, then sign in again.',
        );
        setShowResend(true);
        setBusy(false);
        return;
      }
      const idToken = await cred.user.getIdToken(true);
      await exchangeToken(idToken);
    } catch (err) {
      setError(friendlyAuthError(err));
      setBusy(false);
    } finally {
      if (auth) await signOut(auth).catch(() => {});
    }
  }

  // ── RE-SEND VERIFICATION EMAIL ──────────────────────────────────────────────
  async function resendVerification() {
    if (!email.trim() || !password) {
      setError('Enter your email and password first.');
      return;
    }
    setBusy(true);
    resetMessages();
    let auth;
    try {
      auth = await leaveClientAuth();
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      await sendEmailVerification(cred.user);
      setInfo('Verification email sent! Check your inbox and click the link, then sign in.');
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      if (auth) await signOut(auth).catch(() => {});
      setBusy(false);
    }
  }

  // ── ACTIVATE ACCOUNT (first-time email setup) ───────────────────────────────
  // The server verifies the email belongs to an ACTIVE employee, ensures a
  // Firebase Auth account exists, and returns ready:true. We then call
  // sendPasswordResetEmail which sends the official Firebase password-setup link.
  // The employee clicks it, sets their own password, Firebase marks
  // emailVerified=true, and they can sign in. We never receive or handle a
  // user-chosen password in this flow.
  async function requestActivation(e) {
    e.preventDefault();
    if (!email.trim()) {
      setError('Enter your company email.');
      return;
    }
    setBusy(true);
    resetMessages();
    let auth;
    try {
      // 1. Server: verify employee exists in DB and ensure Firebase account exists
      const res = await fetch('/api/leave/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not prepare your account. Contact HR / Admin.');
        setBusy(false);
        return;
      }

      // 2. Client: send Firebase password-reset email
      //    (this uses the web API key — no Admin SDK needed)
      auth = await leaveClientAuth();
      await sendPasswordResetEmail(auth, email.trim());
      setInfo(
        'A password setup link has been sent to ' +
          email.trim() +
          '. Open it in the same browser, set your password, then come back and sign in.',
      );
      setMode('signin');
    } catch (err) {
      // Firebase throws auth/user-not-found if the account doesn't exist yet —
      // but our server ensures it does before we get here, so this shouldn't happen.
      if (err?.code === 'auth/user-not-found') {
        setError(
          'Could not send activation email. Wait a moment and try again, or contact HR / Admin.',
        );
      } else {
        setError(friendlyAuthError(err));
      }
    } finally {
      if (auth) await signOut(auth).catch(() => {});
      setBusy(false);
    }
  }

  // ── EXCHANGE FIREBASE ID TOKEN FOR SESSION COOKIE ───────────────────────────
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
    window.location.assign(getLeaveRoleDashboard(data.role));
  }

  // ── RENDER ──────────────────────────────────────────────────────────────────
  return (
    <section className="leave-auth-shell">
      <div className="leave-auth-card">
        <div className="leave-auth-brand">
          <img src="/codeemy-technologies.png" alt="CodeEmy" width={180} />
          <h1>Employee Portal</h1>
          <p>Leave, Permission/OD &amp; Attendance</p>
        </div>

        {/* Google Sign-In — works immediately for HR-registered emails */}
        <button className="leave-google-btn" onClick={loginWithGoogle} disabled={busy}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.9-1.75 2.98-4.33 2.98-7.36Z" />
            <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.24-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.07v2.59A10 10 0 0 0 12 22Z" />
            <path fill="#FBBC05" d="M6.41 13.92a6 6 0 0 1 0-3.84V7.49H3.07a10 10 0 0 0 0 9.02l3.34-2.59Z" />
            <path fill="#EA4335" d="M12 5.96c1.47 0 2.79.5 3.82 1.49l2.87-2.87A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.93 5.49l3.34 2.59A5.99 5.99 0 0 1 12 5.96Z" />
          </svg>
          {busy ? 'Signing in…' : 'Continue with Google'}
        </button>

        <div style={{ textAlign: 'center', margin: '14px 0', color: '#94a3b8', fontSize: 12 }}>
          {mode === 'signin' ? 'or sign in with email and password' : 'set up email/password login'}
        </div>

        {mode === 'signin' ? (
          <form onSubmit={loginWithPassword} className="leave-form" style={{ textAlign: 'left' }}>
            <label className="leave-field">
              <span>Company Email</span>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="name@company.com"
                required
                autoComplete="username"
              />
            </label>
            <label className="leave-field">
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Password"
                required
                autoComplete="current-password"
              />
            </label>
            <button
              type="submit"
              className="leave-btn primary"
              disabled={busy}
              style={{ width: '100%', justifyContent: 'center' }}
            >
              {busy ? 'Signing in…' : 'Sign in with Email'}
            </button>
          </form>
        ) : (
          <form onSubmit={requestActivation} className="leave-form" style={{ textAlign: 'left' }}>
            <label className="leave-field">
              <span>Company Email</span>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="name@company.com"
                required
                autoComplete="username"
              />
            </label>
            <p style={{ margin: '0 0 12px', fontSize: 12.5, color: '#64748b', lineHeight: 1.5 }}>
              We will send a password-setup link to your company inbox. Click it to set your
              password. After that, you can sign in with Email or Google.
            </p>
            <button
              type="submit"
              className="leave-btn primary"
              disabled={busy}
              style={{ width: '100%', justifyContent: 'center' }}
            >
              {busy ? 'Sending…' : 'Send Password Setup Link'}
            </button>
          </form>
        )}

        {/* Toggle between sign-in and first-time activation */}
        <div style={{ textAlign: 'center', marginTop: 10 }}>
          <button
            type="button"
            onClick={() => {
              setMode(m => (m === 'signin' ? 'activate' : 'signin'));
              resetMessages();
              setPassword('');
            }}
            style={{
              background: 'none',
              border: 'none',
              color: '#4f46e5',
              fontSize: 12.5,
              cursor: 'pointer',
              fontWeight: 500,
            }}
          >
            {mode === 'signin'
              ? 'First time? Set up your password →'
              : '← Back to Sign in'}
          </button>
        </div>

        {/* Info (success/instruction) */}
        {info && (
          <p
            role="status"
            style={{
              marginTop: 12,
              padding: '10px 12px',
              borderRadius: 8,
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              color: '#065f46',
              fontSize: 13,
              lineHeight: 1.5,
            }}
          >
            {info}
          </p>
        )}

        {/* Error */}
        {error && (
          <p className="leave-auth-error" role="alert">
            {error}
          </p>
        )}

        {/* Re-send verification button — appears after unverified sign-in attempt */}
        {showResend && (
          <button
            type="button"
            className="leave-btn secondary"
            onClick={resendVerification}
            disabled={busy}
            style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
          >
            Re-send Verification Email
          </button>
        )}

        <p className="leave-auth-note">
          Use the email added by your HR / Admin. You will be routed automatically to your
          assigned dashboard.
        </p>
      </div>
    </section>
  );
}
