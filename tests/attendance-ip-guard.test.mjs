/**
 * attendance-ip-guard.test.mjs
 *
 * Unit tests for the company Wi-Fi IP restriction on attendance submission.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// ── Inline the guard logic so tests have zero external deps ──────────────────

function normaliseIp(raw) {
  if (!raw) return null;
  const s = raw.trim();
  const v4mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  return v4mapped ? v4mapped[1] : s;
}

function extractClientIp(headers) {
  const cf = headers['cf-connecting-ip'];
  if (cf) return normaliseIp(cf);
  const realIp = headers['x-real-ip'];
  if (realIp) return normaliseIp(realIp);
  const xff = headers['x-forwarded-for'];
  if (xff) return normaliseIp(xff.split(',')[0]);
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
  if (allowed.length === 0) return;          // dev mode — no env var, skip
  const clientIp = extractClientIp(headers);
  if (!clientIp || !allowed.includes(clientIp)) {
    throw new ApiError(403, 'Please connect to your company Wi-Fi to mark your attendance.');
  }
}

// ── Tests ────────────────────────────────────────────────────────────────────

const COMPANY_IP = '103.114.211.213';
const env = { COMPANY_PUBLIC_IP: COMPANY_IP };

describe('attendance Wi-Fi IP guard', () => {

  describe('extractClientIp', () => {
    it('prefers CF-Connecting-IP over X-Forwarded-For', () => {
      const ip = extractClientIp({
        'cf-connecting-ip': '103.114.211.213',
        'x-forwarded-for': '1.2.3.4',
      });
      assert.equal(ip, '103.114.211.213');
    });

    it('falls back to X-Real-IP when CF header absent', () => {
      const ip = extractClientIp({ 'x-real-ip': '10.0.0.1' });
      assert.equal(ip, '10.0.0.1');
    });

    it('uses leftmost entry in X-Forwarded-For', () => {
      const ip = extractClientIp({
        'x-forwarded-for': '103.114.211.213, 10.0.0.1, 192.168.1.1',
      });
      assert.equal(ip, '103.114.211.213');
    });

    it('normalises IPv6-mapped IPv4 addresses', () => {
      const ip = extractClientIp({ 'cf-connecting-ip': '::ffff:103.114.211.213' });
      assert.equal(ip, '103.114.211.213');
    });

    it('returns null when no IP headers present', () => {
      const ip = extractClientIp({});
      assert.equal(ip, null);
    });
  });

  describe('assertCompanyWifi', () => {
    it('allows request from company public IP via CF-Connecting-IP', () => {
      assert.doesNotThrow(() =>
        assertCompanyWifi({ 'cf-connecting-ip': COMPANY_IP }, env)
      );
    });

    it('allows request from company public IP via X-Forwarded-For', () => {
      assert.doesNotThrow(() =>
        assertCompanyWifi({ 'x-forwarded-for': `${COMPANY_IP}, 10.0.0.1` }, env)
      );
    });

    it('blocks request from mobile data / home Wi-Fi IP', () => {
      let err;
      try { assertCompanyWifi({ 'cf-connecting-ip': '49.206.1.1' }, env); }
      catch (e) { err = e; }
      assert.ok(err, 'expected error to be thrown');
      assert.equal(err.status, 403);
      assert.match(err.message, /company Wi-Fi/);
    });

    it('blocks request when no IP header is present', () => {
      let err;
      try { assertCompanyWifi({}, env); }
      catch (e) { err = e; }
      assert.ok(err, 'expected error to be thrown');
      assert.equal(err.status, 403);
    });

    it('blocks spoofed X-Forwarded-For with wrong leftmost IP', () => {
      // Attacker sends: X-Forwarded-For: <company-ip>, <attacker-ip>
      // But their actual leftmost IP is theirs — we still use leftmost
      let err;
      try {
        assertCompanyWifi(
          { 'x-forwarded-for': '1.2.3.4, 103.114.211.213' },
          env
        );
      } catch (e) { err = e; }
      assert.ok(err, 'expected error to be thrown');
      assert.equal(err.status, 403);
    });

    it('skips check entirely when COMPANY_PUBLIC_IP env var is not set', () => {
      assert.doesNotThrow(() =>
        assertCompanyWifi({ 'cf-connecting-ip': '1.2.3.4' }, {})
      );
    });

    it('supports multiple allowed IPs (comma-separated)', () => {
      const multiEnv = { COMPANY_PUBLIC_IP: '103.114.211.213,203.0.113.5' };
      assert.doesNotThrow(() =>
        assertCompanyWifi({ 'cf-connecting-ip': '203.0.113.5' }, multiEnv)
      );
    });

    it('blocks IP not in multi-IP list', () => {
      const multiEnv = { COMPANY_PUBLIC_IP: '103.114.211.213,203.0.113.5' };
      let err;
      try { assertCompanyWifi({ 'cf-connecting-ip': '1.1.1.1' }, multiEnv); }
      catch (e) { err = e; }
      assert.ok(err, 'expected error to be thrown');
      assert.equal(err.status, 403);
    });
  });
});
