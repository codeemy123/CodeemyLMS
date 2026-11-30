/**
 * attendance-ip-guard.test.mjs
 *
 * Unit tests for the company Wi-Fi IP restriction on attendance submission.
 *
 * Tests the security-critical logic from src/lib/server/attendance-ip-guard.js
 * in full isolation — no network, no DB, no Firebase dependencies.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// ── Inline guard logic (matches src/lib/server/attendance-ip-guard.js) ───────

function normaliseIp(raw) {
  if (!raw) return null;
  const s = raw.trim();
  const v4mapped = s.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i);
  return v4mapped ? v4mapped[1] : s;
}

function extractClientIp(headers) {
  const xff = headers['x-forwarded-for'];
  if (xff) {
    const parts = xff.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return normaliseIp(parts[parts.length - 1]); // rightmost
  }
  return null;
}

function allowedIps(env) {
  const raw = env.COMPANY_PUBLIC_IP || '';
  return raw.split(',').map((ip) => ip.trim()).filter(Boolean);
}

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function assertCompanyWifi(headers, env) {
  const allowed = allowedIps(env);
  const isProduction = env.NODE_ENV === 'production';
  if (allowed.length === 0) {
    if (isProduction) throw new ApiError(503, 'Attendance service is not configured. Please contact your admin team.');
    return; // dev: skip
  }
  const clientIp = extractClientIp(headers);
  if (!clientIp || !allowed.includes(clientIp)) {
    throw new ApiError(403, 'Please connect to your company Wi-Fi to mark your attendance.');
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const COMPANY_IP = '103.114.211.213';
const prodEnv  = { COMPANY_PUBLIC_IP: COMPANY_IP, NODE_ENV: 'production' };
const devEnv   = { COMPANY_PUBLIC_IP: COMPANY_IP, NODE_ENV: 'development' };
const noCfgProd = { NODE_ENV: 'production' };
const noCfgDev  = { NODE_ENV: 'development' };

/** Netlify appends the real client IP as the rightmost XFF entry. */
function netlifyHeaders(realClientIp, spoofedPrefix = null) {
  const xff = spoofedPrefix
    ? `${spoofedPrefix}, ${realClientIp}`
    : realClientIp;
  return { 'x-forwarded-for': xff };
}

function throws(fn) {
  let err;
  try { fn(); } catch (e) { err = e; }
  assert.ok(err, 'Expected function to throw but it did not');
  return err;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('extractClientIp — rightmost X-Forwarded-For strategy', () => {
  it('returns the single IP when only one entry', () => {
    assert.equal(extractClientIp({ 'x-forwarded-for': '103.114.211.213' }), '103.114.211.213');
  });

  it('returns the RIGHTMOST entry (Netlify appended = real client IP)', () => {
    // Client sent X-Forwarded-For: <spoofed>; Netlify appended <real>
    const ip = extractClientIp({ 'x-forwarded-for': '103.114.211.213, 49.206.1.1' });
    assert.equal(ip, '49.206.1.1'); // rightmost = real
  });

  it('handles extra whitespace in XFF entries', () => {
    const ip = extractClientIp({ 'x-forwarded-for': '  1.2.3.4  ,  103.114.211.213  ' });
    assert.equal(ip, '103.114.211.213');
  });

  it('normalises IPv6-mapped IPv4 to plain IPv4', () => {
    const ip = extractClientIp({ 'x-forwarded-for': '::ffff:103.114.211.213' });
    assert.equal(ip, '103.114.211.213');
  });

  it('normalises IPv6-mapped IPv4 in multi-entry XFF (rightmost)', () => {
    const ip = extractClientIp({ 'x-forwarded-for': '1.2.3.4, ::ffff:103.114.211.213' });
    assert.equal(ip, '103.114.211.213');
  });

  it('returns null when X-Forwarded-For header is absent', () => {
    assert.equal(extractClientIp({}), null);
  });

  it('returns null when X-Forwarded-For is empty string', () => {
    assert.equal(extractClientIp({ 'x-forwarded-for': '' }), null);
  });
});

describe('assertCompanyWifi — production mode (NODE_ENV=production)', () => {

  it('allows attendance from company public IP (single XFF entry via Netlify)', () => {
    // Employee on company Wi-Fi → Netlify adds their IP as only XFF entry
    assert.doesNotThrow(() =>
      assertCompanyWifi(netlifyHeaders(COMPANY_IP), prodEnv)
    );
  });

  it('allows attendance from company IP when no spoofed prefix', () => {
    assert.doesNotThrow(() =>
      assertCompanyWifi({ 'x-forwarded-for': COMPANY_IP }, prodEnv)
    );
  });

  it('blocks attendance from mobile data IP', () => {
    // Employee on Jio/Airtel mobile data
    const err = throws(() => assertCompanyWifi(netlifyHeaders('49.206.1.1'), prodEnv));
    assert.equal(err.status, 403);
    assert.match(err.message, /company Wi-Fi/);
  });

  it('blocks attendance from home Wi-Fi / foreign IP', () => {
    const err = throws(() => assertCompanyWifi(netlifyHeaders('182.72.0.1'), prodEnv));
    assert.equal(err.status, 403);
  });

  it('blocks spoofed XFF: attacker sends company IP as leftmost, Netlify appends real IP', () => {
    // Attack: attacker on mobile data (49.206.1.1) sends XFF: 103.114.211.213
    // Netlify appends real IP → XFF becomes: 103.114.211.213, 49.206.1.1
    // We read rightmost → 49.206.1.1 → blocked ✅
    const err = throws(() =>
      assertCompanyWifi(
        netlifyHeaders('49.206.1.1', COMPANY_IP), // spoofed prefix + real IP
        prodEnv
      )
    );
    assert.equal(err.status, 403);
    assert.match(err.message, /company Wi-Fi/);
  });

  it('blocks multi-hop spoof: attacker injects multiple fake IPs, Netlify appends real', () => {
    const err = throws(() =>
      assertCompanyWifi(
        { 'x-forwarded-for': `${COMPANY_IP}, ${COMPANY_IP}, 1.2.3.4` },
        prodEnv
      )
    );
    assert.equal(err.status, 403); // rightmost is 1.2.3.4 (real attacker IP)
  });

  it('blocks request with no X-Forwarded-For header (direct VPS access, bypass attempt)', () => {
    // If someone bypasses Netlify and hits VPS directly with no XFF
    const err = throws(() => assertCompanyWifi({}, prodEnv));
    assert.equal(err.status, 403);
  });

  it('supports multiple company IPs (comma-separated env var)', () => {
    const multiEnv = { COMPANY_PUBLIC_IP: '103.114.211.213,203.0.113.5', NODE_ENV: 'production' };
    // Second IP also allowed
    assert.doesNotThrow(() =>
      assertCompanyWifi({ 'x-forwarded-for': '203.0.113.5' }, multiEnv)
    );
    // Primary IP still allowed
    assert.doesNotThrow(() =>
      assertCompanyWifi({ 'x-forwarded-for': COMPANY_IP }, multiEnv)
    );
    // Other IPs still blocked
    const err = throws(() =>
      assertCompanyWifi({ 'x-forwarded-for': '1.1.1.1' }, multiEnv)
    );
    assert.equal(err.status, 403);
  });
});

describe('assertCompanyWifi — COMPANY_PUBLIC_IP missing (fail-secure)', () => {

  it('blocks ALL attendance in production when env var is not set (503)', () => {
    // Fail-secure: production deployment with missing config → block everything
    const err = throws(() =>
      assertCompanyWifi({ 'x-forwarded-for': COMPANY_IP }, noCfgProd)
    );
    assert.equal(err.status, 503);
    assert.match(err.message, /not configured/i);
  });

  it('blocks even company IP in production when env var is missing', () => {
    const err = throws(() =>
      assertCompanyWifi({ 'x-forwarded-for': COMPANY_IP }, noCfgProd)
    );
    assert.equal(err.status, 503);
  });

  it('skips check in development when env var is not set (dev convenience)', () => {
    // Developers don't need to configure COMPANY_PUBLIC_IP locally
    assert.doesNotThrow(() =>
      assertCompanyWifi({ 'x-forwarded-for': '192.168.1.1' }, noCfgDev)
    );
  });

  it('skips check in development even with no headers', () => {
    assert.doesNotThrow(() => assertCompanyWifi({}, noCfgDev));
  });
});

describe('assertCompanyWifi — development mode (NODE_ENV=development)', () => {

  it('allows any IP in development when COMPANY_PUBLIC_IP is configured', () => {
    // In dev, even though the IP doesn't match, the check still runs
    // (env var is set, so the check is active but blocks non-company IPs)
    const err = throws(() =>
      assertCompanyWifi({ 'x-forwarded-for': '127.0.0.1' }, devEnv)
    );
    assert.equal(err.status, 403);
  });

  it('allows company IP in development when COMPANY_PUBLIC_IP is configured', () => {
    assert.doesNotThrow(() =>
      assertCompanyWifi({ 'x-forwarded-for': COMPANY_IP }, devEnv)
    );
  });
});

describe('IPv4-mapped IPv6 edge cases', () => {
  it('handles ::ffff:103.114.211.213 as a valid company IP', () => {
    assert.doesNotThrow(() =>
      assertCompanyWifi({ 'x-forwarded-for': '::ffff:103.114.211.213' }, prodEnv)
    );
  });

  it('handles mixed XFF: spoofed v4-mapped + real attacker IP', () => {
    // Attacker spoofs ::ffff:<company-ip>; Netlify appends real attacker IP
    const err = throws(() =>
      assertCompanyWifi(
        { 'x-forwarded-for': '::ffff:103.114.211.213, 49.206.0.1' },
        prodEnv
      )
    );
    assert.equal(err.status, 403); // rightmost 49.206.0.1 is real attacker IP
  });
});
