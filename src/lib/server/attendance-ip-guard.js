/**
 * attendance-ip-guard.js
 *
 * Restricts attendance submission (Check-in, Check-out, Mark Attendance)
 * to requests originating from the company's static public IP address.
 *
 * Company Wi-Fi networks (codeemy_5G and codeemy_2.4G) share one static
 * public IP: 103.114.211.213
 *
 * Configure via environment variable:
 *   COMPANY_PUBLIC_IP=103.114.211.213
 *
 * Additional IPs can be comma-separated:
 *   COMPANY_PUBLIC_IP=103.114.211.213,203.0.113.1
 *
 * Security model:
 * - The server sits behind Netlify → VPS.  On the VPS, Next.js receives the
 *   real client IP via standard proxy headers set by the reverse proxy / NSSM.
 * - We read CF-Connecting-IP (Cloudflare/Netlify), then X-Forwarded-For,
 *   then the raw socket address.  Only the LEFTMOST entry in X-Forwarded-For
 *   is used because that is the original client; rightmost entries can be
 *   appended by trusted proxies and must not be spoofed by the client.
 * - If COMPANY_PUBLIC_IP is not configured the check is skipped so the app
 *   can still run in development without an env var.
 */

import { ApiError } from './api.js';

/** Normalise an IPv6-mapped IPv4 string "::ffff:1.2.3.4" → "1.2.3.4" */
function normaliseIp(raw) {
  if (!raw) return null;
  const s = raw.trim();
  const v4mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  return v4mapped ? v4mapped[1] : s;
}

/**
 * Extract the originating client IP from the request headers.
 * Order: CF-Connecting-IP → X-Real-IP → leftmost X-Forwarded-For → socket
 */
export function extractClientIp(request) {
  // Cloudflare / Netlify set this to the actual visitor IP
  const cf = request.headers.get('cf-connecting-ip');
  if (cf) return normaliseIp(cf);

  // nginx / other proxies set X-Real-IP
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return normaliseIp(realIp);

  // X-Forwarded-For: leftmost IP is the original client
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0];
    return normaliseIp(first);
  }

  return null;
}

/**
 * Load allowed IPs from COMPANY_PUBLIC_IP environment variable.
 * Returns an empty array if the variable is not set (check is skipped).
 */
function allowedIps(env = process.env) {
  const raw = env.COMPANY_PUBLIC_IP || '';
  return raw
    .split(',')
    .map((ip) => ip.trim())
    .filter(Boolean);
}

/**
 * Throws ApiError 403 if the request does not originate from the company
 * Wi-Fi public IP.  Call this inside any attendance submission handler.
 *
 * Usage:
 *   assertCompanyWifi(request);
 */
export function assertCompanyWifi(request, env = process.env) {
  const allowed = allowedIps(env);

  // If env var is not configured, skip the check (dev mode safety)
  if (allowed.length === 0) return;

  const clientIp = extractClientIp(request);

  if (!clientIp || !allowed.includes(clientIp)) {
    throw new ApiError(
      403,
      'Please connect to your company Wi-Fi to mark your attendance.'
    );
  }
}
