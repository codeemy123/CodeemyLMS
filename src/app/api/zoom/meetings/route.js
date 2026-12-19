import { authenticated } from '@/lib/server/auth';
import { roleAllowed, text, uuid, ApiError } from '@/lib/server/api';
import { requireSession } from '@/lib/server/data-access';
import { zoomApi } from '@/lib/server/zoom';
import { allowedZoomProHosts } from '@/lib/server/zoom-pro-pool';

export const GET = authenticated(async (request, _context, actor, db) => {
  roleAllowed(actor, ['ADMIN', 'MENTOR']);
  const params = new URL(request.url).searchParams;
  let email =
    actor.role === 'ADMIN' && params.get('hostEmail')
      ? text(params.get('hostEmail'), 255)
      : '';

  if (!email && params.get('classId')) {
    const classId = uuid(params.get('classId'));
    await requireSession(db, actor, classId);
    const hostLog = await db.audit_logs.findFirst({
      where: { entity_type: 'class_zoom_host', entity_id: classId },
      orderBy: { created_at: 'desc' },
      select: { details: true },
    });
    if (hostLog?.details?.hostEmail) {
      email = String(hostLog.details.hostEmail).trim().toLowerCase();
    } else {
      email = allowedZoomProHosts()[0] || '';
    }
  }

  if (!email) email = allowedZoomProHosts()[0] || actor.email;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new ApiError(400, 'Enter a valid Zoom host email.');

  const now = new Date(),
    from = new Date(now.getTime() - 29 * 86400000);
  const query = new URLSearchParams({
    from: from.toISOString().slice(0, 10),
    to: now.toISOString().slice(0, 10),
    page_size: '100',
  });
  if (params.get('cursor')) query.set('next_page_token', text(params.get('cursor'), 2000));
  const result = await zoomApi('/users/' + encodeURIComponent(email) + '/recordings?' + query);
  return {
    hostEmail: email,
    meetings: (result.meetings || [])
      .filter((m) =>
        m.recording_files?.some((f) => f.file_type === 'MP4' && f.status === 'completed'),
      )
      .map((m) => ({ uuid: m.uuid, title: m.topic, startAt: m.start_time, duration: m.duration })),
    nextCursor: result.next_page_token || null,
  };
});
