import { authenticated } from '@/lib/server/auth';
import { ApiError, roleAllowed, uuid } from '@/lib/server/api';
import { requireSession } from '@/lib/server/data-access';
import { extractZoomMeetingId, getZoomMeeting, zoomApi, endZoomMeeting } from '@/lib/server/zoom';
import { sweepExpiredZoomClasses } from '@/lib/server/class-auto-end';

export const runtime = 'nodejs';

export const GET = authenticated(async (_request, context, actor, db) => {
  roleAllowed(actor, ['ADMIN', 'MENTOR']);
  const sessionId = uuid((await context.params).id);
  const session = await requireSession(db, actor, sessionId);

  if (!session.meeting_url) {
    throw new ApiError(404, 'No meeting link is configured for this class.');
  }
  if (session.end_at && new Date(session.end_at).getTime() <= Date.now()) {
    throw new ApiError(410, 'This class has already reached its scheduled end time.');
  }

  const meetingId = extractZoomMeetingId(session.meeting_url);
  if (!meetingId) {
    return { url: session.meeting_url, role: 'join' };
  }

  // Clean up any expired LMS Zoom meetings on this Pro host before starting.
  await sweepExpiredZoomClasses({ db }).catch(() => {});

  try {
    const meeting = await getZoomMeeting(meetingId);
    if (meeting?.status === 'finished') {
      throw new ApiError(410, 'This Zoom meeting has already ended.');
    }
    if (meeting?.host_id) {
      try {
        const liveRes = await zoomApi(`/users/${encodeURIComponent(meeting.host_id)}/meetings?type=live&page_size=10`);
        const otherLive = (liveRes?.meetings || []).filter((m) => String(m.id) !== String(meetingId));
        for (const live of otherLive) {
          const liveSession = await db.class_sessions.findFirst({
            where: { meeting_url: { contains: String(live.id) } },
            select: { id: true, title: true, end_at: true },
          });
          if (!liveSession || (liveSession.end_at && new Date(liveSession.end_at).getTime() <= Date.now())) {
            await endZoomMeeting(String(live.id)).catch(() => {});
          } else {
            throw new ApiError(
              409,
              `Another class ("${liveSession.title}") is currently live on this Zoom Pro host. Wait until it ends at ${new Date(liveSession.end_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })} IST.`,
            );
          }
        }
      } catch (liveErr) {
        if (liveErr instanceof ApiError && liveErr.status === 409) throw liveErr;
      }
    }
    if (typeof meeting?.start_url !== 'string' || !meeting.start_url.startsWith('https://')) {
      throw new ApiError(502, 'Zoom did not return a valid host start link.');
    }
    // Never log or persist start_url because it embeds a host ZAK token.
    return Response.json(
      { url: meeting.start_url, role: 'host' },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    if (err instanceof ApiError && /does not exist|not found|3001/i.test(err.message)) {
      throw new ApiError(
        410,
        'This Zoom meeting no longer exists on Zoom (Error 3001). Ask Admin to check or reschedule this class.',
      );
    }
    throw err;
  }
});
