/**
 * attendance-ip-guard.js
 *
 * Restricts attendance submission (Mark Attendance / Check-in / Check-out)
 * to requests originating from the company's static public IP address.
 *
 * Company Wi-Fi networks (codeemy_5G and codeemy_2.4G) share one static
 * public IP: 103.114.211.213
 *
 * Configure via environment variable:
 *   COMPANY_PUBLIC_IP=103.114.211.213
 * Or configure dynamically via Admin Dashboard -> Employees & Teams -> Allowed IPs.
 *
 * ══ PROXY CHAIN & NETLIFY ARCHITECTURE ═════════════════════════════════════
 * Production topology:
 *   Employee Browser → Netlify (CDN / Edge) → Caddy (VPS Reverse Proxy) → Next.js (Localhost)
 *
 * Header trust model:
 * 1. Netlify sets `x-nf-client-connection-ip` to the authentic TCP client IP.
 *    Netlify strips and overwrites any client-forged value, making it spoof-proof.
 * 2. In Netlify -> Caddy multi-hop chains:
 *    Netlify sends XFF with the real client IP, and Caddy appends Netlify's egress IP.
 * 3. In single-hop or direct connections without Netlify, the rightmost entry in
 *    X-Forwarded-For is the IP appended by the reverse proxy.
 * 4. Fake client-supplied headers (e.g. injected leftmost XFF or forged direct headers)
 *    are strictly ignored or rejected.
 */

import { ApiError } from './api.js';

/** Normalise an IPv6-mapped IPv4 string "::ffff:1.2.3.4" → "1.2.3.4" */
export function normaliseIp(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  // IPv6-mapped IPv4: ::ffff:a.b.c.d
  const v4mapped = s.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i);
  return v4mapped ? v4mapped[1] : s;
}

/** Check if string is a valid IPv4 or IPv6 address */
export function isValidIp(ip) {
  if (!ip || typeof ip !== 'string') return false;
  const s = ip.trim();
  const ipv4Match = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map(Number);
    return octets.every((o) => o >= 0 && o <= 255);
  }
  if (/^[0-9a-fA-F:]{2,39}$/.test(s) && s.includes(':')) {
    return true;
  }
  return false;
}

export function getHeader(request, name) {
  if (!request) return null;
  if (typeof request.headers?.get === 'function') {
    return request.headers.get(name);
  }
  return request.headers?.[name] || request[name] || null;
}

/**
 * Extracts the authentic client IP from the request.
 */
export function extractClientIp(request, _env = process.env) {
  const nfIp = normaliseIp(getHeader(request, 'x-nf-client-connection-ip'));
  const xff = getHeader(request, 'x-forwarded-for');
  const parts = xff
    ? xff.split(',').map((p) => normaliseIp(p.trim())).filter(Boolean)
    : [];

  // 1. Netlify Authoritative Client IP (TCP connection remote IP)
  if (nfIp && isValidIp(nfIp)) {
    // If request arrived via direct connection with a single XFF entry that doesn't match nfIp,
    // the client attempted to forge x-nf-client-connection-ip directly to the VPS.
    if (parts.length === 1 && parts[0] !== nfIp) {
      console.warn(`[SECURITY] Forged x-nf-client-connection-ip rejected: ${nfIp} != direct ${parts[0]}`);
      return parts[0];
    }
    return nfIp;
  }

  // 2. Netlify client-ip
  const clientIp = normaliseIp(getHeader(request, 'client-ip'));
  if (clientIp && isValidIp(clientIp)) {
    if (parts.length === 1 && parts[0] !== clientIp) {
      return parts[0];
    }
    return clientIp;
  }

  // 3. X-Forwarded-For:
  // In single-hop or direct connections without Netlify headers, rightmost entry is authentic.
  if (parts.length > 0) {
    const rightmost = parts[parts.length - 1];
    if (isValidIp(rightmost)) return rightmost;
  }

  const xReal = normaliseIp(getHeader(request, 'x-real-ip'));
  if (xReal && isValidIp(xReal)) {
    return xReal;
  }

  return null;
}

/**
 * Extracts candidate client IPs for proxy-aware verification.
 */
export function extractClientIpCandidates(request) {
  const candidates = [];
  const primary = extractClientIp(request);
  if (primary && !candidates.includes(primary)) candidates.push(primary);

  // In Netlify -> Caddy multi-hop chains, parts[parts.length - 2] is the Netlify client hop
  const xff = getHeader(request, 'x-forwarded-for');
  if (xff) {
    const parts = xff.split(',').map((p) => normaliseIp(p.trim())).filter(Boolean);
    if (parts.length >= 2) {
      const netlifyClient = parts[parts.length - 2];
      if (isValidIp(netlifyClient) && !candidates.includes(netlifyClient)) {
        candidates.push(netlifyClient);
      }
    }
  }

  return candidates;
}

/**
 * Load allowed IPs from COMPANY_PUBLIC_IP environment variable.
 */
function allowedIps(env) {
  const raw = env.COMPANY_PUBLIC_IP || '';
  return raw
    .split(',')
    .map((ip) => ip.trim())
    .filter(Boolean);
}

/**
 * Throws ApiError 403 if the request does not originate from an approved company Wi-Fi public IP.
 */
export async function assertCompanyWifi(request, env = process.env, options = {}) {
  const { actor, db } = options;
  let allowed = [];

  const envIps = allowedIps(env);
  let dynamicIps = [];

  // When testing with explicit custom environment (not default process.env)
  if (env !== process.env && env.COMPANY_PUBLIC_IP !== undefined) {
    allowed = envIps;
  } else {
    try {
      const { getDynamicAttendanceIps } = await import('./organization-settings.js');
      const dynamic = await getDynamicAttendanceIps();
      if (Array.isArray(dynamic) && dynamic.length > 0) {
        dynamicIps = dynamic
          .map((item) => (typeof item === 'string' ? item.trim() : item?.ip?.trim()))
          .filter(Boolean);
      }
    } catch {
      // Fall back
    }
    // Combine env IPs and database dynamic IPs
    allowed = Array.from(new Set([...envIps, ...dynamicIps]));
    if (allowed.length === 0 && env.COMPANY_PUBLIC_IP === undefined) {
      allowed = ['103.114.211.213'];
    }
  }

  const isProduction = env.NODE_ENV === 'production';

  // Fail-secure: production with no IP configured → block (503)
  if (allowed.length === 0) {
    if (isProduction) {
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
    // Development: skip check so local dev works without env var
    return;
  }

  // Development mode: skip check for dev convenience
  if (!isProduction) {
    return;
  }

  const clientIp = extractClientIp(request, env);
  const matched = clientIp && isValidIp(clientIp) && allowed.includes(clientIp);

  if (!matched) {
    const detected = clientIp || 'unknown';
    console.warn(
      `[SECURITY_AUDIT] Attendance BLOCKED from unauthorized IP: ${detected} | ` +
      `User: ${actor?.full_name || 'unknown'} (${actor?.id || 'anonymous'}) | ` +
      `Allowed IPs: ${allowed.join(', ')}`
    );

    if (db && typeof db.audit_logs?.create === 'function') {
      try {
        await db.audit_logs.create({
          data: {
            user_id: null,
            action: 'ATTENDANCE_BLOCKED_UNAUTHORIZED_IP',
            entity_type: 'EMPLOYEE_ATTENDANCE',
            details: {
              employee_id: actor?.id || null,
              employee_name: actor?.full_name || null,
              employee_role: actor?.emp_role || null,
              detected_ip: detected,
              allowed_ips: allowed,
              status: 'BLOCKED',
              reason: 'NOT_ON_COMPANY_WIFI',
              timestamp: new Date().toISOString(),
            },
            created_at: new Date(),
          },
        });
      } catch (logErr) {
        console.warn('[AUDIT_LOG_ERROR]', logErr.message);
      }
    }

    throw new ApiError(
      403,
      `Please connect to your company Wi-Fi to mark your attendance. (Detected: ${detected})`
    );
  }

  // Check passed - Log audit
  console.info(
    `[SECURITY_AUDIT] Attendance ALLOWED from company IP: ${clientIp} | ` +
    `User: ${actor?.full_name || 'unknown'} (${actor?.id || 'anonymous'})`
  );

  if (db && typeof db.audit_logs?.create === 'function') {
    try {
      await db.audit_logs.create({
        data: {
          user_id: null,
          action: 'ATTENDANCE_CHECKIN_VERIFIED',
          entity_type: 'EMPLOYEE_ATTENDANCE',
          details: {
            employee_id: actor?.id || null,
            employee_name: actor?.full_name || null,
            employee_role: actor?.emp_role || null,
            detected_ip: clientIp,
            allowed_ips: allowed,
            status: 'VERIFIED',
            network: 'COMPANY_WIFI',
            timestamp: new Date().toISOString(),
          },
          created_at: new Date(),
        },
      });
    } catch (logErr) {
      console.warn('[AUDIT_LOG_ERROR]', logErr.message);
    }
  }

  return clientIp;
}
