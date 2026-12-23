import { ApiError } from './api.js';
import { getZoomUser, zoomApi } from './zoom.js';

export const DEFAULT_ZOOM_PRO_HOSTS = ['info.codeemy@gmail.com', 'support@codeemy.in'];

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

export function allowedZoomProHosts(environment = process.env) {
  const raw = String(environment.ZOOM_PRO_HOSTS || '').trim();
  if (!raw) return [...DEFAULT_ZOOM_PRO_HOSTS];
  const parsed = [...new Set(raw.split(',').map(normalizeEmail).filter(Boolean))];
  // Only permit explicitly configured Pro accounts; never fall back to arbitrary emails.
  return parsed.length ? parsed : [...DEFAULT_ZOOM_PRO_HOSTS];
}

export async function verifyZoomProUser(email, getUserFn = getZoomUser) {
  const normalized = normalizeEmail(email);
  let zoomUser;
  try {
    zoomUser = await getUserFn(normalized);
  } catch (err) {
    if (err instanceof ApiError && /user does not exist|not found/i.test(err.message)) {
      throw new ApiError(
        400,
        `Zoom Pro host ${normalized} was not found in your Zoom account.`,
      );
    }
    throw err;
  }
  // Zoom user types: 1 = Basic, 2 = Licensed (Pro), 4 = Unassigned/None, 99 = None
  if (Number(zoomUser?.type) !== 2) {
    throw new ApiError(
      400,
      `Zoom account ${normalized} does not have an active Zoom Pro (Licensed) plan (type=${zoomUser?.type ?? 'unknown'}). Basic accounts cannot host LMS classes.`,
    );
  }
  if (zoomUser?.status && zoomUser.status !== 'active') {
    throw new ApiError(400, `Zoom Pro host ${normalized} is not active (status=${zoomUser.status}).`);
  }
  return zoomUser;
}

/**
 * Concurrency-safe Zoom Pro host allocator.
 * - Allows only configured Pro hosts (`info.codeemy@gmail.com`, `support@codeemy.in`).
 * - Verifies actual Zoom Pro licence (`type === 2`) via Zoom API.
 * - Rejects overlapping bookings on the same Pro host using an advisory transaction lock.
 */
export async function allocateZoomProHost({
  db,
  start,
  end,
  requestedHostEmail = '',
  getUserFn = getZoomUser,
  getLiveMeetingsFn = null,
  environment = process.env,
}) {
  const proHosts = allowedZoomProHosts(environment);
  const requested = normalizeEmail(requestedHostEmail);

  if (requested && !proHosts.includes(requested)) {
    throw new ApiError(
      400,
      `Only licensed Zoom Pro accounts (${proHosts.join(', ')}) can host live classes. Basic mentor emails cannot be used as Zoom hosts.`,
    );
  }

  const candidates = requested ? [requested] : proHosts;

  // For classes starting soon (within 2h), also check which Pro host is currently free in live Zoom.
  const liveBusyHosts = new Set();
  const startsSoon = start.getTime() <= Date.now() + 2 * 60 * 60 * 1000;
  const checkLive =
    getLiveMeetingsFn ||
    (getUserFn === getZoomUser && startsSoon
      ? async (email) => {
          const res = await zoomApi(`/users/${encodeURIComponent(email)}/meetings?type=live&page_size=5`);
          return res?.meetings || [];
        }
      : null);
  if (checkLive && candidates.length > 1) {
    await Promise.all(
      candidates.map(async (email) => {
        try {
          const live = await checkLive(email);
          if (Array.isArray(live) && live.length > 0) liveBusyHosts.add(email);
        } catch {
          // Ignore transient live lookup error; DB overlap check still protects slots.
        }
      }),
    );
  }

  // Acquire transaction-scoped advisory lock when running against PostgreSQL so
  // two concurrent scheduling requests cannot double-book the same Pro host.
  const findFreeHost = async (tx) => {
    if (typeof tx.$executeRaw === 'function') {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('codeemy_zoom_pro_host_alloc'))`;
    }

    const overlapping = await tx.class_sessions.findMany({
      where: {
        meeting_url: { not: null },
        start_at: { lt: end },
        end_at: { gt: start },
      },
      select: { id: true, title: true, start_at: true, end_at: true },
    });

    if (!overlapping.length) {
      const freeLive = candidates.find((email) => !liveBusyHosts.has(email)) || candidates[0];
      return { hostEmail: freeLive, busyHosts: new Set() };
    }

    const overlapIds = overlapping.map((s) => s.id);
    const hostLogs = await tx.audit_logs.findMany({
      where: {
        entity_type: 'class_zoom_host',
        entity_id: { in: overlapIds },
      },
      orderBy: { created_at: 'desc' },
      select: { entity_id: true, details: true },
    });

    const hostBySession = new Map();
    for (const log of hostLogs) {
      if (!hostBySession.has(log.entity_id) && log.details?.hostEmail) {
        hostBySession.set(log.entity_id, normalizeEmail(log.details.hostEmail));
      }
    }

    const busyHosts = new Set();
    let legacyUnmappedOverlap = 0;
    for (const s of overlapping) {
      const assignedHost = hostBySession.get(s.id);
      if (assignedHost) busyHosts.add(assignedHost);
      else legacyUnmappedOverlap++;
    }

    // Account conservatively for any pre-existing overlapping Zoom session without host metadata.
    const dbFree = candidates.filter((email) => !busyHosts.has(email));
    let free = dbFree.find((email) => !liveBusyHosts.has(email)) || dbFree[0] || null;
    if (free && legacyUnmappedOverlap >= proHosts.length) {
      free = null;
    }

    return { hostEmail: free, busyHosts };
  };

  const { hostEmail } =
    typeof db.$transaction === 'function'
      ? await db.$transaction(findFreeHost)
      : await findFreeHost(db);

  if (!hostEmail) {
    if (requested) {
      throw new ApiError(
        409,
        `Zoom Pro host ${requested} already has an overlapping class scheduled during this time slot. Leave Zoom host email blank to auto-assign the other Pro host, or choose another time.`,
      );
    }
    throw new ApiError(
      409,
      `All ${proHosts.length} Zoom Pro licences (${proHosts.join(', ')}) are already booked for this time slot. Please choose a non-overlapping time.`,
    );
  }

  const zoomUser = await verifyZoomProUser(hostEmail, getUserFn);
  return {
    hostEmail,
    zoomHostId: zoomUser?.id || null,
  };
}
