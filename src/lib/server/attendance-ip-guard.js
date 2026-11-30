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
 * ══ TRUSTED PROXY ARCHITECTURE & CLIENT IP EXTRACTION ══════════════════════
 * Production topology:
 *   Employee Browser → Netlify CDN (Edge) → Caddy (VPS Reverse Proxy) → Next.js (Localhost:3000)
 *
 * Trusted Proxy Right-to-Left Traversal (RFC 7239 compliant):
 * 1. When requests pass through reverse proxies, each proxy appends the remote address
 *    of the incoming TCP connection to the X-Forwarded-For header.
 * 2. Next.js receives: X-Forwarded-For: [client_hop, ..., proxy_hop_1, proxy_hop_0].
 * 3. We traverse the hops from RIGHT to LEFT, discarding any hop that is a known,
 *    trusted reverse proxy (e.g. Caddy localhost, private VPC, or Netlify CDN egress node).
 * 4. The FIRST NON-PROXY IP encountered from the right is the verified, authentic client IP.
 * 5. Any entries to the left of the verified client IP are client-injected and discarded.
 * 6. The Netlify proxy IP (e.g. 18.136.10.145) is NEVER whitelisted for attendance;
 *    it is only recognized as a proxy hop so the actual client IP is accurately extracted.
 */

import { ApiError } from './api.js';

/** Normalise an IPv6-mapped IPv4 string "::ffff:1.2.3.4" → "1.2.3.4" */
export function normaliseIp(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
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

/** Check if IP is loopback or RFC1918 private LAN */
export function isPrivateOrLoopbackIp(ip) {
  if (!ip) return false;
  const s = normaliseIp(ip);
  if (!s) return false;
  if (s === '127.0.0.1' || s === '::1' || s.startsWith('127.')) return true;
  if (s.startsWith('10.')) return true;
  if (s.startsWith('192.168.')) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(s)) return true;
  if (s.startsWith('fc00:') || s.startsWith('fd00:')) return true;
  return false;
}

/**
 * Returns true if the IP is a known trusted intermediary proxy in the delivery chain.
 * Note: An approved attendance company IP is NEVER a proxy.
 */
export function isTrustedProxy(ip, customProxies = []) {
  if (!ip) return false;
  const s = normaliseIp(ip);
  if (!s) return false;

  // Never treat the company attendance IP as a proxy
  if (s === '103.114.211.213') return false;

  // 1. Loopback or private network proxy
  if (isPrivateOrLoopbackIp(s)) return true;

  // 2. Custom configured trusted proxy IPs
  if (customProxies.includes(s)) return true;

  // 3. Known Netlify CDN egress nodes:
  // Netlify AWS Singapore egress IP (observed in production logs: 18.136.10.145)
  if (s === '18.136.10.145') return true;

  // Netlify AWS egress ranges
  if (s.startsWith('18.136.') || s.startsWith('54.216.')) return true;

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
 * Extracts the verified authentic client IP from the request using trusted proxy traversal.
 */
export function extractClientIp(request, env = process.env) {
  // 1. Netlify Authoritative TCP socket header (when forwarded)
  const nfIp = normaliseIp(getHeader(request, 'x-nf-client-connection-ip'));
  if (nfIp && isValidIp(nfIp) && !isTrustedProxy(nfIp)) {
    return nfIp;
  }

  // 2. Netlify client-ip header
  const clientIp = normaliseIp(getHeader(request, 'client-ip'));
  if (clientIp && isValidIp(clientIp) && !isTrustedProxy(clientIp)) {
    return clientIp;
  }

  // 3. X-Forwarded-For trusted proxy traversal (Right to Left):
  const xff = getHeader(request, 'x-forwarded-for');
  if (xff) {
    const parts = xff.split(',').map((p) => normaliseIp(p.trim())).filter(Boolean);
    const customProxies = (env.TRUSTED_PROXIES || '')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);

    // Walk backwards from right (closest proxy) to left
    for (let i = parts.length - 1; i >= 0; i--) {
      const hop = parts[i];
      if (isValidIp(hop)) {
        if (!isTrustedProxy(hop, customProxies)) {
          // Found the first non-proxy IP from the right!
          return hop;
        }
      }
    }

    // Fallback if all hops were flagged as proxies
    if (parts.length > 0) {
      return parts[0];
    }
  }

  // 4. x-real-ip
  const xReal = normaliseIp(getHeader(request, 'x-real-ip'));
  if (xReal && isValidIp(xReal) && !isTrustedProxy(xReal)) {
    return xReal;
  }

  return null;
}

/**
 * Extracts candidate client IPs for proxy-aware verification.
 */
export function extractClientIpCandidates(request, env = process.env) {
  const candidates = [];
  const primary = extractClientIp(request, env);
  if (primary && !candidates.includes(primary)) candidates.push(primary);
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
