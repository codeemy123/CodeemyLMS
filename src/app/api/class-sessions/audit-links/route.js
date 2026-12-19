import { authenticated } from '@/lib/server/auth';
import { roleAllowed } from '@/lib/server/api';
import { extractZoomMeetingId, getZoomMeeting } from '@/lib/server/zoom';

export const runtime = 'nodejs';

/**
 * Read-only audit endpoint for Admin to inspect existing scheduled classes
 * and detect broken/stale Zoom meeting links (e.g. Error 3001) without
 * modifying or deleting any meetings.
 */
export const GET = authenticated(async (_request, _context, actor, db) => {
  roleAllowed(actor, ['ADMIN']);
  const sessions = await db.class_sessions.findMany({
    where: { meeting_url: { not: null } },
    orderBy: { start_at: 'desc' },
    take: 50,
    select: {
      id: true,
      title: true,
      start_at: true,
      end_at: true,
      meeting_url: true,
      batches: { select: { name: true } },
    },
  });

  const results = await Promise.all(
    sessions.map(async (s) => {
      const meetingId = extractZoomMeetingId(s.meeting_url);
      if (!meetingId) {
        return {
          id: s.id,
          title: s.title,
          batch: s.batches?.name || null,
          start_at: s.start_at,
          end_at: s.end_at,
          meetingId: null,
          status: 'NON_ZOOM_URL',
        };
      }
      try {
        const meeting = await getZoomMeeting(meetingId);
        return {
          id: s.id,
          title: s.title,
          batch: s.batches?.name || null,
          start_at: s.start_at,
          end_at: s.end_at,
          meetingId,
          zoomStatus: meeting?.status || 'waiting',
          hostId: meeting?.host_id || null,
          status: meeting?.status === 'finished' ? 'ENDED' : 'VALID',
        };
      } catch (err) {
        const msg = String(err?.message || '');
        const is3001 = /does not exist|not found|3001/i.test(msg);
        return {
          id: s.id,
          title: s.title,
          batch: s.batches?.name || null,
          start_at: s.start_at,
          end_at: s.end_at,
          meetingId,
          status: is3001 ? 'MISSING_ON_ZOOM_3001' : 'ZOOM_ERROR',
          error: msg,
        };
      }
    }),
  );

  return {
    total: results.length,
    brokenCount: results.filter((r) => r.status === 'MISSING_ON_ZOOM_3001').length,
    results,
  };
});
