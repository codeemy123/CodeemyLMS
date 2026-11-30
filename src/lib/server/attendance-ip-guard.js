/**
 * attendance-ip-guard.js
 *
 * Restricts attendance submission (Mark Attendance / Check-in / Check-out)
 * to requests originating from the company's static public IP address.
 *
 * Company Wi-Fi networks (codeemy_5G and codeemy_2.4G) share one static
 * public IP:  103.114.211.213
 *
 * Configure via environment variable:
 *   COMPANY_PUBLIC_IP=103.114.211.213
 *
 * Additional IPs can be comma-separated:
 *   COMPANY_PUBLIC_IP=103.114.211.213,203.0.113.1
 *
 * ══ PRODUCTION FAIL-SECURE ════════════════════════════════════════════════
 * If COMPANY_PUBLIC_IP is NOT set and NODE_ENV=production, every attendance
 * submission is BLOCKED.  This prevents silent bypass when the env var is
 * accidentally missing after a deployment.
 *
 * In development (NODE_ENV !== 'production') the check is skipped so the
 * app runs normally without env var setup on dev machines.
 *
 * ══ PROXY CHAIN & SPOOF PREVENTION ═══════════════════════════════════════
 * Production topology:
 *   Employee Browser → Netlify (CDN/proxy) → Windows VPS (Next.js / NSSM)
 *
 * Header trust model:
 * - Netlify ALWAYS appends the real client IP as the RIGHTMOST entry in
 *   X-Forwarded-For before forwarding to the VPS.
 * - An attacker can inject any value as the leftmost XFF entry, but they
 *   cannot remove the rightmost entry that Netlify appended.
 * - Therefore we read the RIGHTMOST IP from X-Forwarded-For (1 trusted proxy).
 * - We do NOT trust CF-Connecting-IP or X-Real-IP because the VPS is not
 *   behind Cloudflare directly — attackers can set these headers when
 *   bypassing Netlify and hitting the VPS or Netlify origin directly.
 *
 * Result: a spoofed "X-Forwarded-For: 103.114.211.213" from an attacker on
 * mobile data is harmless because Netlify appends their real IP, making the
 * header "103.114.211.213, <real-attacker-ip>" — and we read the rightmost
 * real-attacker-ip which is not the company IP → 403 blocked.
 */

import { ApiError } from './api.js';

/** Normalise an IPv6-mapped IPv4 string "::ffff:1.2.3.4" → "1.2.3.4" */
function normaliseIp(raw) {
  if (!raw) return null;
  const s = raw.trim();
  // IPv6-mapped IPv4: ::ffff:a.b.c.d
  const v4mapped = s.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i);
  return v4mapped ? v4mapped[1] : s;
}

/**
 * Extract the originating client IP from the request.
 *
 * Production (1 trusted proxy = Netlify):
 *   Read the RIGHTMOST IP from X-Forwarded-For.
 *   Netlify appends the real visitor IP here — it cannot be spoofed.
 *
 * The function returns null if no IP can be determined.
 */
export function extractClientIp(request, env = process.env) {
  const xff = request.headers.get('x-forwarded-for');

  if (xff) {
    const parts = xff.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) {
      // Rightmost = added by the nearest trusted proxy (Netlify)
      return normaliseIp(parts[parts.length - 1]);
    }
  }

  // Fallback: when running directly on VPS without a proxy layer (e.g. curl
  // to 127.0.0.1 from the same machine), no XFF is set.  In production this
  // path only triggers for requests that bypassed Netlify entirely.
  // We deliberately do NOT fall back to CF-Connecting-IP or X-Real-IP
  // because those can be spoofed by an attacker who hits the VPS directly.
  return null;
}

/**
 * Load allowed IPs from COMPANY_PUBLIC_IP environment variable.
 * Returns an empty array if the variable is not configured.
 */
function allowedIps(env) {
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
 * Fail-secure: in production with no env var, all requests are blocked.
 *
 * @throws {ApiError} 403 when IP does not match
 * @throws {ApiError} 503 when env var is missing in production (misconfiguration)
 */
export async function assertCompanyWifi(request, env = process.env) {
  let allowed = [];
  try {
    const { getDynamicAttendanceIps } = await import('./organization-settings.js');
    const dynamic = await getDynamicAttendanceIps();
    if (Array.isArray(dynamic) && dynamic.length > 0) {
      allowed = dynamic
        .map(item => (typeof item === 'string' ? item.trim() : item?.ip?.trim()))
        .filter(Boolean);
    }
  } catch {
    // Fall back to env var
  }

  if (allowed.length === 0) {
    allowed = allowedIps(env);
  }

  const isProduction = env.NODE_ENV === 'production';

  // Fail-secure: production with no IP configured → block
  if (allowed.length === 0) {
    if (isProduction) {
      // Log a clear error so it shows in NSSM service logs
      console.error(
        '[SECURITY] COMPANY_PUBLIC_IP is not configured. ' +
        'All attendance submissions are blocked until this is set. ' +
        'Configure attendance IPs in Admin Dashboard or add COMPANY_PUBLIC_IP to .env.local.'
      );
      throw new ApiError(
        503,
        'Attendance service is not configured. Please contact your admin team.'
      );
    }
    // Development: skip the check so local dev works without env var
    return;
  }

  const clientIp = extractClientIp(request, env);

  if (!clientIp || !allowed.includes(clientIp)) {
    throw new ApiError(
      403,
      'Please connect to your company Wi-Fi to mark your attendance.'
    );
  }
}
