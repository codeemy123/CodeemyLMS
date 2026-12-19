import { authenticated } from '@/lib/server/auth';
import { ApiError, roleAllowed, uuid } from '@/lib/server/api';
import { requireSession } from '@/lib/server/data-access';
import { extractZoomMeetingId, getZoomMeeting } from '@/lib/server/zoom';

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

  try {
    const meeting = await getZoomMeeting(meetingId);
    if (meeting?.status === 'finished') {
      throw new ApiError(410, 'This Zoom meeting has already ended.');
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
