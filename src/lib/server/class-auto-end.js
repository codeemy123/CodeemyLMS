import { getPrisma } from '../prisma.js';
import { endZoomMeeting, extractZoomMeetingId } from './zoom.js';

const MAX_ATTEMPTS = 5;
const RETRY_COOLDOWN_MS = 30_000;
const LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
const SWEEP_THROTTLE_MS = 15_000;

let activeSweep = null;
let lastSweepAt = 0;

/**
 * Ends all Zoom meetings whose scheduled `end_at` has passed and records
 * persistent completion/retry state in `audit_logs` (`class_auto_end`).
 */
export async function sweepExpiredZoomClasses({
  db = getPrisma(),
  now = new Date(),
  endMeetingFn = endZoomMeeting,
} = {}) {
  const cutoffStart = new Date(now.getTime() - LOOKBACK_MS);
  const expired = await db.class_sessions.findMany({
    where: {
      end_at: { lte: now, gte: cutoffStart },
      meeting_url: { not: null },
    },
    select: { id: true, title: true, meeting_url: true, end_at: true },
    orderBy: { end_at: 'asc' },
    take: 50,
  });

  if (!expired.length) return { checked: 0, ended: 0, failed: 0, skipped: 0 };

  const ids = expired.map((s) => s.id);
  const logs = await db.audit_logs.findMany({
    where: { entity_type: 'class_auto_end', entity_id: { in: ids } },
    orderBy: { created_at: 'desc' },
    select: { entity_id: true, action: true, details: true, created_at: true },
  });

  const logsBySession = new Map();
  for (const log of logs) {
    if (!logsBySession.has(log.entity_id)) logsBySession.set(log.entity_id, []);
    logsBySession.get(log.entity_id).push(log);
  }

  let ended = 0;
  let failed = 0;
  let skipped = 0;

  const due = [];
  for (const session of expired) {
    const meetingId = extractZoomMeetingId(session.meeting_url);
    if (!meetingId) {
      skipped++;
      continue;
    }
    const history = logsBySession.get(session.id) || [];
    if (history.some((l) => l.action === 'ZOOM_MEETING_ENDED')) {
      skipped++;
      continue;
    }
    const failures = history.filter((l) => l.action === 'ZOOM_MEETING_END_FAILED');
    if (failures.length >= MAX_ATTEMPTS) {
      skipped++;
      continue;
    }
    const lastFailure = failures[0];
    if (lastFailure && now.getTime() - new Date(lastFailure.created_at).getTime() < RETRY_COOLDOWN_MS) {
      skipped++;
      continue;
    }
    due.push({ session, meetingId, attempt: failures.length + 1 });
  }

  await Promise.allSettled(
    due.map(async ({ session, meetingId, attempt }) => {
      try {
        const res = await endMeetingFn(meetingId);
        await db.audit_logs.create({
          data: {
            action: 'ZOOM_MEETING_ENDED',
            entity_type: 'class_auto_end',
            entity_id: session.id,
            details: {
              meetingId,
              scheduledEndAt: session.end_at?.toISOString?.() || null,
              endedAt: now.toISOString(),
              alreadyEnded: Boolean(res?.alreadyEnded),
              attempt,
            },
          },
        });
        ended++;
        console.info('[CLASS_AUTO_END] Ended Zoom meeting at scheduled end time:', {
          sessionId: session.id,
          meetingId,
          alreadyEnded: Boolean(res?.alreadyEnded),
        });
      } catch (err) {
        failed++;
        const errorMessage = err?.message || 'Unknown Zoom end-meeting error';
        console.error('[CLASS_AUTO_END] Failed to end Zoom meeting:', {
          sessionId: session.id,
          meetingId,
          attempt,
          error: errorMessage,
        });
        await db.audit_logs
          .create({
            data: {
              action: 'ZOOM_MEETING_END_FAILED',
              entity_type: 'class_auto_end',
              entity_id: session.id,
              details: {
                meetingId,
                scheduledEndAt: session.end_at?.toISOString?.() || null,
                failedAt: now.toISOString(),
                attempt,
                error: errorMessage,
              },
            },
          })
          .catch(() => {});
      }
    }),
  );

  return { checked: expired.length, ended, failed, skipped };
}

export function maybeSweepExpiredZoomClasses(db = getPrisma()) {
  const nowMs = Date.now();
  if (activeSweep) return activeSweep;
  if (nowMs - lastSweepAt < SWEEP_THROTTLE_MS) return Promise.resolve(null);
  lastSweepAt = nowMs;
  activeSweep = sweepExpiredZoomClasses({ db })
    .catch((err) => {
      console.error('[CLASS_AUTO_END] Sweep error:', err?.message || err);
      return null;
    })
    .finally(() => {
      activeSweep = null;
    });
  return activeSweep;
}

export function startClassAutoEndScheduler(intervalMs = 30_000) {
  if (globalThis.__codeemyClassAutoEndTimer) return;
  void maybeSweepExpiredZoomClasses();
  const timer = setInterval(() => {
    void maybeSweepExpiredZoomClasses();
  }, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  globalThis.__codeemyClassAutoEndTimer = timer;
}
