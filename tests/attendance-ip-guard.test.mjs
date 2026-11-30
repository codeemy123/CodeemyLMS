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
import {
  normaliseIp,
  isValidIp,
  extractClientIp,
  extractClientIpCandidates,
  assertCompanyWifi,
} from '../src/lib/server/attendance-ip-guard.js';

const COMPANY_IP = '103.114.211.213';
const NETLIFY_EGRESS_IP = '18.136.10.145'; // Netlify Singapore AWS node connecting to Caddy
const prodEnv = { COMPANY_PUBLIC_IP: COMPANY_IP, NODE_ENV: 'production' };
const devEnv = { COMPANY_PUBLIC_IP: COMPANY_IP, NODE_ENV: 'development' };
const noCfgProd = { NODE_ENV: 'production', COMPANY_PUBLIC_IP: '' };
const noCfgDev = { NODE_ENV: 'development', COMPANY_PUBLIC_IP: '' };

/** In Netlify -> Caddy topology, Caddy appends Netlify's egress IP to XFF */
function netlifyHeaders(realClientIp, spoofedPrefix = null) {
  const xff = spoofedPrefix
    ? `${spoofedPrefix}, ${realClientIp}, ${NETLIFY_EGRESS_IP}`
    : `${realClientIp}, ${NETLIFY_EGRESS_IP}`;
  return { 'x-forwarded-for': xff };
}

async function throwsAsync(fn) {
  let err;
  try {
    await fn();
  } catch (e) {
    err = e;
  }
  assert.ok(err, 'Expected function to throw but it did not');
  return err;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('extractClientIp — proxy strategies', () => {
  it('returns the single IP when only one entry', () => {
    assert.equal(extractClientIp({ 'x-forwarded-for': '103.114.211.213' }), '103.114.211.213');
  });

  it('returns the authentic client entry in multi-hop chain', () => {
    // Client sent XFF: <spoofed>; Netlify appended <real>, Caddy appended proxy
    const ip = extractClientIp({
      'x-forwarded-for': `103.114.211.213, 49.206.1.1, ${NETLIFY_EGRESS_IP}`,
    });
    assert.equal(ip, '49.206.1.1'); // client hop before Caddy
  });

  it('extracts Netlify authoritative x-nf-client-connection-ip', () => {
    const ip = extractClientIp({
      'x-nf-client-connection-ip': '103.114.211.213',
      'x-forwarded-for': `49.206.1.1, ${NETLIFY_EGRESS_IP}`,
    });
    assert.equal(ip, '103.114.211.213');
  });

  it('handles Netlify + Caddy proxy chain (client, netlify_ip)', () => {
    // In Netlify -> Caddy: Netlify forwarded 103.114.211.213, Caddy appended 18.136.10.145
    const ip = extractClientIp({
      'x-forwarded-for': `103.114.211.213, ${NETLIFY_EGRESS_IP}`,
    });
    assert.equal(ip, '103.114.211.213');
  });

  it('handles extra whitespace in XFF entries', () => {
    const ip = extractClientIp({
      'x-forwarded-for': `  103.114.211.213  ,  ${NETLIFY_EGRESS_IP}  `,
    });
    assert.equal(ip, '103.114.211.213');
  });

  it('normalises IPv6-mapped IPv4 to plain IPv4', () => {
    const ip = extractClientIp({ 'x-forwarded-for': '::ffff:103.114.211.213' });
    assert.equal(ip, '103.114.211.213');
  });

  it('normalises IPv6-mapped IPv4 in multi-entry XFF', () => {
    const ip = extractClientIp({
      'x-forwarded-for': `1.2.3.4, ::ffff:103.114.211.213, ${NETLIFY_EGRESS_IP}`,
    });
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
  it('allows attendance from company public IP (via Netlify + Caddy)', async () => {
    await assert.doesNotReject(async () => {
      await assertCompanyWifi(netlifyHeaders(COMPANY_IP), prodEnv);
    });
  });

  it('allows attendance from company IP when single entry (direct VPS)', async () => {
    await assert.doesNotReject(async () => {
      await assertCompanyWifi({ 'x-forwarded-for': COMPANY_IP }, prodEnv);
    });
  });

  it('allows attendance when x-nf-client-connection-ip is company IP', async () => {
    await assert.doesNotReject(async () => {
      await assertCompanyWifi({ 'x-nf-client-connection-ip': COMPANY_IP }, prodEnv);
    });
  });

  it('allows attendance in Netlify -> Caddy multi-hop chain', async () => {
    await assert.doesNotReject(async () => {
      await assertCompanyWifi({
        'x-nf-client-connection-ip': COMPANY_IP,
        'x-forwarded-for': `${COMPANY_IP}, ${NETLIFY_EGRESS_IP}`,
      }, prodEnv);
    });
  });

  it('blocks attendance from mobile data IP', async () => {
    const err = await throwsAsync(() => assertCompanyWifi(netlifyHeaders('49.206.1.1'), prodEnv));
    assert.equal(err.status, 403);
    assert.match(err.message, /company Wi-Fi/);
    assert.match(err.message, /Detected: 49\.206\.1\.1/);
  });

  it('blocks attendance from home Wi-Fi / foreign IP', async () => {
    const err = await throwsAsync(() => assertCompanyWifi(netlifyHeaders('182.72.0.1'), prodEnv));
    assert.equal(err.status, 403);
  });

  it('blocks spoofed XFF: attacker sends company IP as leftmost, Netlify appends real IP', async () => {
    // Attack: attacker on mobile data (49.206.1.1) sends XFF: 103.114.211.213
    // Netlify appends real IP → XFF: 103.114.211.213, 49.206.1.1, Caddy appends proxy
    // We read client hop → 49.206.1.1 → blocked ✅
    const err = await throwsAsync(() =>
      assertCompanyWifi(
        netlifyHeaders('49.206.1.1', COMPANY_IP),
        prodEnv
      )
    );
    assert.equal(err.status, 403);
    assert.match(err.message, /company Wi-Fi/);
  });

  it('blocks multi-hop spoof: attacker injects multiple fake IPs, Netlify appends real', async () => {
    const err = await throwsAsync(() =>
      assertCompanyWifi(
        { 'x-forwarded-for': `${COMPANY_IP}, ${COMPANY_IP}, 1.2.3.4, ${NETLIFY_EGRESS_IP}` },
        prodEnv
      )
    );
    assert.equal(err.status, 403); // client hop is 1.2.3.4
  });

  it('blocks request with no X-Forwarded-For header (direct VPS access, bypass attempt)', async () => {
    const err = await throwsAsync(() => assertCompanyWifi({}, prodEnv));
    assert.equal(err.status, 403);
  });

  it('supports multiple company IPs (comma-separated env var)', async () => {
    const multiEnv = { COMPANY_PUBLIC_IP: '103.114.211.213,203.0.113.5', NODE_ENV: 'production' };
    await assert.doesNotReject(async () => {
      await assertCompanyWifi({ 'x-forwarded-for': '203.0.113.5' }, multiEnv);
    });
    await assert.doesNotReject(async () => {
      await assertCompanyWifi({ 'x-forwarded-for': COMPANY_IP }, multiEnv);
    });
    const err = await throwsAsync(() =>
      assertCompanyWifi({ 'x-forwarded-for': '1.1.1.1' }, multiEnv)
    );
    assert.equal(err.status, 403);
  });
});

describe('assertCompanyWifi — COMPANY_PUBLIC_IP missing (fail-secure)', () => {
  it('blocks ALL attendance in production when env var is not set (503)', async () => {
    const err = await throwsAsync(() =>
      assertCompanyWifi(netlifyHeaders(COMPANY_IP), noCfgProd)
    );
    assert.equal(err.status, 503);
    assert.match(err.message, /not configured/i);
  });

  it('blocks even company IP in production when env var is missing', async () => {
    const err = await throwsAsync(() =>
      assertCompanyWifi({ 'x-forwarded-for': COMPANY_IP }, noCfgProd)
    );
    assert.equal(err.status, 503);
  });

  it('skips check in development when env var is not set (dev convenience)', async () => {
    await assert.doesNotReject(async () => {
      await assertCompanyWifi(netlifyHeaders('49.206.1.1'), noCfgDev);
    });
  });

  it('skips check in development even with no headers', async () => {
    await assert.doesNotReject(async () => {
      await assertCompanyWifi({}, noCfgDev);
    });
  });
});

describe('assertCompanyWifi — development mode (NODE_ENV=development)', () => {
  it('allows any IP in development when COMPANY_PUBLIC_IP is configured', async () => {
    await assert.doesNotReject(async () => {
      await assertCompanyWifi(netlifyHeaders('49.206.1.1'), devEnv);
    });
  });

  it('allows company IP in development when COMPANY_PUBLIC_IP is configured', async () => {
    await assert.doesNotReject(async () => {
      await assertCompanyWifi({ 'x-forwarded-for': COMPANY_IP }, devEnv);
    });
  });
});

describe('IPv4-mapped IPv6 edge cases', () => {
  it('handles ::ffff:103.114.211.213 as a valid company IP', async () => {
    await assert.doesNotReject(async () => {
      await assertCompanyWifi({ 'x-forwarded-for': '::ffff:103.114.211.213' }, prodEnv);
    });
  });

  it('handles mixed XFF: spoofed v4-mapped + real attacker IP', async () => {
    const err = await throwsAsync(() =>
      assertCompanyWifi(
        { 'x-forwarded-for': `::ffff:${COMPANY_IP}, 49.206.0.1, ${NETLIFY_EGRESS_IP}` },
        prodEnv
      )
    );
    assert.equal(err.status, 403);
  });
});
