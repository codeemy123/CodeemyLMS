import { authenticated } from '@/lib/server/auth';
import { jsonBody, roleAllowed } from '@/lib/server/api';
import { saveAdminRecord, removeAdminRecord } from '@/lib/server/admin-records';
import { extractZoomMeetingId, updateZoomMeeting, deleteZoomMeeting } from '@/lib/server/zoom';
export const runtime = 'nodejs';

export const PATCH = authenticated(async (request, context, actor, db) => {
  roleAllowed(actor, ['ADMIN']);
  const { entity, id } = await context.params;
  const result = await saveAdminRecord(db, actor, entity, id, await jsonBody(request));
  if (entity === 'classes' && result?.record?.meeting_url) {
    const meetingId = extractZoomMeetingId(result.record.meeting_url);
    if (meetingId) {
      const start = result.record.start_at ? new Date(result.record.start_at) : null;
      const end = result.record.end_at ? new Date(result.record.end_at) : null;
      const duration =
        start && end && end > start
          ? Math.max(15, Math.min(480, Math.round((end.getTime() - start.getTime()) / 60_000)))
          : undefined;
      await updateZoomMeeting(meetingId, {
        ...(result.record.title ? { topic: result.record.title } : {}),
        ...(start ? { start_time: start.toISOString(), timezone: 'Asia/Kolkata' } : {}),
        ...(duration ? { duration } : {}),
      }).catch((err) => {
        console.warn('[ZOOM_SYNC_PATCH]', { classId: id, meetingId, error: err?.message });
      });
    }
  }
  return result;
});

export const DELETE = authenticated(async (_request, context, actor, db) => {
  roleAllowed(actor, ['ADMIN']);
  const { entity, id } = await context.params;
  let meetingId = null;
  if (entity === 'classes') {
    const existing = await db.class_sessions
      .findUnique({ where: { id }, select: { meeting_url: true } })
      .catch(() => null);
    meetingId = existing?.meeting_url ? extractZoomMeetingId(existing.meeting_url) : null;
  }
  const result = await removeAdminRecord(db, actor, entity, id);
  if (meetingId) {
    // Do not block the admin delete response if Zoom API is slow.
    void deleteZoomMeeting(meetingId).catch((err) => {
      console.warn('[ZOOM_SYNC_DELETE]', { classId: id, meetingId, error: err?.message });
    });
  }
  return result;
});
