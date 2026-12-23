import { authenticated } from '@/lib/server/auth';
import { jsonBody, text, uuid, roleAllowed, ApiError } from '@/lib/server/api';
import { requireSession, requireCourse, sessionScope } from '@/lib/server/data-access';
import { discoverRecordings, zoomApi, occurrencePath } from '@/lib/server/zoom';
import { allowedZoomProHosts } from '@/lib/server/zoom-pro-pool';
import { triggerRecordingTransfer } from '@/lib/server/recording-transfer';
import { objectUrl } from '@/lib/server/r2';

const autoSyncCheckedAt = new Map();
let proRecordingsCache = { at: 0, meetings: [] };

function normalizeTopic(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

async function getRecentProHostRecordings() {
  if (Date.now() - proRecordingsCache.at < 60_000 && proRecordingsCache.meetings.length > 0) {
    return proRecordingsCache.meetings;
  }
  const now = new Date();
  const from = new Date(now.getTime() - 30 * 86400000).toISOString().slice(0, 10);
  const to = now.toISOString().slice(0, 10);
  const collected = [];
  for (const host of allowedZoomProHosts()) {
    try {
      const res = await zoomApi(
        `/users/${encodeURIComponent(host)}/recordings?from=${from}&to=${to}&page_size=100`,
      );
      if (Array.isArray(res?.meetings)) collected.push(...res.meetings);
    } catch {
      // Ignore individual host lookup failure
    }
  }
  proRecordingsCache = { at: Date.now(), meetings: collected };
  return collected;
}

function zoomMeetingId(value) {
  try {
    const url = new URL(value);
    const pathMatch = url.pathname.match(/\/(?:j|w)\/(\d{9,15})(?:\/|$)/i);
    return pathMatch?.[1] || url.searchParams.get('confno') || null;
  } catch {
    return null;
  }
}

async function tryAutoDiscoverSessionRecordings(db, session, { force = false } = {}) {
  if (!session?.start_at || new Date(session.start_at) > new Date()) return { skipped: 'future_or_no_start' };
  const lastCheck = autoSyncCheckedAt.get(session.id) || 0;
  if (!force && Date.now() - lastCheck < 60_000) return { skipped: 'throttled' };
  try {
    let matchedUuid = null;
    const meetingId = session.meeting_url ? zoomMeetingId(session.meeting_url) : null;
    if (meetingId) {
      try {
        const meeting = await zoomApi('/meetings/' + occurrencePath(meetingId) + '/recordings');
        const hasMp4 = (meeting?.recording_files || []).some(
          (f) => f.file_type === 'MP4' && f.status === 'completed' && typeof f.id === 'string',
        );
        if (typeof meeting?.uuid === 'string' && hasMp4) {
          matchedUuid = meeting.uuid;
        }
      } catch {
        // Fall through to Pro-host topic+time matching if meeting_url ID has no recording.
      }
    }

    if (!matchedUuid && session.title) {
      const targetTopic = normalizeTopic(session.title);
      const targetMs = new Date(session.start_at).getTime();
      const proMeetings = await getRecentProHostRecordings();
      const candidates = proMeetings.filter((m) => {
        if (typeof m?.uuid !== 'string' || !m?.start_time) return false;
        const hasMp4 = (m.recording_files || []).some(
          (f) => f.file_type === 'MP4' && f.status === 'completed' && typeof f.id === 'string',
        );
        if (!hasMp4) return false;
        if (normalizeTopic(m.topic) !== targetTopic) return false;
        return Math.abs(new Date(m.start_time).getTime() - targetMs) <= 2 * 60 * 60 * 1000;
      });
      for (const cand of candidates) {
        const taken = await db.zoom_class_links.findUnique({ where: { meeting_uuid: cand.uuid } });
        if (!taken || taken.class_id === session.id) {
          matchedUuid = cand.uuid;
          break;
        }
      }
    }

    autoSyncCheckedAt.set(session.id, Date.now());
    if (!matchedUuid) return { matched: false };
    const existingLink = await db.zoom_class_links.findUnique({ where: { meeting_uuid: matchedUuid } });
    if (existingLink && existingLink.class_id !== session.id) return { matched: false, reason: 'linked_other' };
    if (!existingLink) {
      await db.zoom_class_links.create({
        data: { meeting_uuid: matchedUuid, class_id: session.id },
      });
    }
    await discoverRecordings(db, matchedUuid);
    await db.zoom_recordings.updateMany({
      where: { meeting_uuid: matchedUuid, status: 'WAITING_PUBLISH' },
      data: { status: 'QUEUED', updated_at: new Date() },
    });
    return { matched: true, meetingUuid: matchedUuid };
  } catch (err) {
    console.error('[AUTO_DISCOVER_ERR]', { sessionId: session.id, error: err?.message || String(err) });
    return { error: err?.message || 'auto_discover_failed' };
  }
}
export const GET = authenticated(async (request, _context, actor, db) => {
  const params = new URL(request.url).searchParams;
  if (params.get('all') === '1') {
    roleAllowed(actor, ['ADMIN']);
    try {
      const recentSessions = await db.class_sessions.findMany({
        where: {
          meeting_url: { not: null },
          start_at: { lte: new Date(), gte: new Date(Date.now() - 30 * 86400000) },
          zoom_links: { none: { recordings: { some: {} } } },
        },
        select: { id: true, title: true, meeting_url: true, start_at: true },
        orderBy: { start_at: 'desc' },
        take: 40,
      });
      for (const recent of recentSessions) {
        await tryAutoDiscoverSessionRecordings(db, recent);
      }

      const [recordings, allSessions] = await Promise.all([
        db.zoom_recordings.findMany({
          orderBy: { created_at: 'desc' },
          include: {
            zoom_class_links: {
              select: {
                class_id: true,
                class_sessions: {
                  select: {
                    id: true,
                    title: true,
                    start_at: true,
                    end_at: true,
                    users: { select: { full_name: true, email: true } },
                    batches: {
                      select: {
                        id: true,
                        name: true,
                        course_id: true,
                        courses: { select: { title: true } },
                        users: { select: { full_name: true, email: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        }),
        db.class_sessions.findMany({
          select: { id: true, batch_id: true, start_at: true },
          orderBy: [{ start_at: 'asc' }, { id: 'asc' }],
        }),
      ]);
      const classNumberMap = new Map();
      const batchCounts = new Map();
      for (const s of allSessions) {
        const nextNum = (batchCounts.get(s.batch_id) || 0) + 1;
        batchCounts.set(s.batch_id, nextNum);
        classNumberMap.set(s.id, nextNum);
      }
      if (recordings.some((r) => r.status === 'QUEUED')) {
        void triggerRecordingTransfer(db);
      }
      return {
        recordings: recordings.map(({ object_key, size_bytes, zoom_class_links, ...r }) => {
          const cs = zoom_class_links?.class_sessions;
          const durationMinutes =
            cs?.start_at && cs?.end_at
              ? Math.max(1, Math.round((new Date(cs.end_at).getTime() - new Date(cs.start_at).getTime()) / 60000))
              : null;
          return {
            ...r,
            size: size_bytes?.toString() || null,
            url: r.status === 'READY' && object_key ? objectUrl(object_key) : null,
            class_title: cs?.title || null,
            class_start_at: cs?.start_at || null,
            class_end_at: cs?.end_at || null,
            duration_minutes: durationMinutes,
            class_number: cs?.id ? classNumberMap.get(cs.id) || null : null,
            mentor_name: cs?.users?.full_name || cs?.batches?.users?.full_name || null,
            course_id: cs?.batches?.course_id || null,
            course_title: cs?.batches?.courses?.title || null,
            batch_name: cs?.batches?.name || null,
          };
        }),
      };
    } catch (err) {
      if (err.code === 'P2021' || err.code === 'P2022') {
        return { recordings: [] };
      }
      throw err;
    }
  }

  if (params.get('courseId')) {
    const courseId = uuid(params.get('courseId'));
    await requireCourse(db, actor, courseId);
    const sessionInclude = {
      users: { select: { full_name: true } },
      batches: {
        select: {
          id: true,
          name: true,
          users: { select: { full_name: true } },
        },
      },
      zoom_links: {
        include: {
          recordings: {
            where: actor.role === 'STUDENT' ? { status: 'READY' } : {},
            orderBy: { created_at: 'desc' },
          },
        },
      },
    };
    let sessions = await db.class_sessions.findMany({
      where: {
        ...sessionScope(actor),
        batches: { course_id: courseId },
        start_at: { lte: new Date() },
      },
      orderBy: { start_at: 'desc' },
      include: sessionInclude,
    });
    // Auto-discover any completed Zoom cloud recordings not yet synced so neither Admin nor Mentor needs manual lookup.
    const missing = sessions
      .filter((s) => !s.zoom_links?.some((l) => (l.recordings?.length || 0) > 0))
      .slice(0, 8);
    if (missing.length > 0) {
      for (const m of missing) {
        await tryAutoDiscoverSessionRecordings(db, m);
      }
      sessions = await db.class_sessions.findMany({
        where: {
          ...sessionScope(actor),
          batches: { course_id: courseId },
          start_at: { lte: new Date() },
        },
        orderBy: { start_at: 'desc' },
        include: sessionInclude,
      });
    }
    const hasQueuedCourseRec = sessions.some((s) =>
      s.zoom_links?.some((l) => l.recordings?.some((r) => r.status === 'QUEUED')),
    );
    if (hasQueuedCourseRec) {
      void triggerRecordingTransfer(db);
    }
    const completedClasses = sessions.map((cs) => {
      const allRecs = cs.zoom_links?.flatMap((l) => l.recordings || []) || [];
      const rec =
        allRecs.find((r) => r.status === 'READY') ||
        allRecs.find((r) => r.status === 'PROCESSING' || r.status === 'QUEUED') ||
        allRecs[0] ||
        null;
      const durationMinutes =
        cs.start_at && cs.end_at
          ? Math.max(1, Math.round((new Date(cs.end_at).getTime() - new Date(cs.start_at).getTime()) / 60000))
          : null;
      return {
        id: rec?.id || cs.id,
        class_id: cs.id,
        class_title: cs.title,
        class_type: 'Live Class',
        mentor_name: cs.users?.full_name || cs.batches?.users?.full_name || 'Assigned Mentor',
        batch_name: cs.batches?.name || null,
        class_start_at: cs.start_at,
        class_end_at: cs.end_at,
        duration_minutes: durationMinutes,
        status: rec?.status || 'NO_RECORDING',
        size: rec?.size_bytes?.toString() || null,
        url: rec?.status === 'READY' && rec?.object_key ? objectUrl(rec.object_key) : null,
      };
    });
    return { completedClasses };
  }

  const classId = uuid(params.get('classId'));
  const session = await requireSession(db, actor, classId);
  let recordings = await db.zoom_recordings.findMany({
    where: {
      zoom_class_links: { class_id: classId },
      ...(actor.role === 'STUDENT' ? { status: 'READY' } : {}),
    },
    orderBy: { created_at: 'asc' },
  });
  if (recordings.length === 0) {
    await tryAutoDiscoverSessionRecordings(db, session);
    recordings = await db.zoom_recordings.findMany({
      where: {
        zoom_class_links: { class_id: classId },
        ...(actor.role === 'STUDENT' ? { status: 'READY' } : {}),
      },
      orderBy: { created_at: 'asc' },
    });
  }
  const hasQueued = await db.zoom_recordings.findFirst({
    where: { zoom_class_links: { class_id: classId }, status: 'QUEUED' },
    select: { id: true },
  });
  if (hasQueued) {
    void triggerRecordingTransfer(db);
  }
  return {
    recordings: recordings.map(({ object_key, size_bytes, ...r }) => ({
      ...r,
      size: size_bytes?.toString(),
      url: r.status === 'READY' && object_key ? objectUrl(object_key) : null,
    })),
  };
});
export const POST = authenticated(async (request, _context, actor, db) => {
  roleAllowed(actor, ['ADMIN', 'MENTOR']);
  const body = await jsonBody(request);
  if (body.action === 'auto_sync_all') {
    roleAllowed(actor, ['ADMIN']);
    proRecordingsCache = { at: 0, meetings: [] };
    const recentSessions = await db.class_sessions.findMany({
      where: {
        start_at: { lte: new Date(), gte: new Date(Date.now() - 30 * 86400000) },
        zoom_links: { none: { recordings: { some: {} } } },
      },
      select: { id: true, title: true, meeting_url: true, start_at: true },
      orderBy: { start_at: 'desc' },
      take: 40,
    });
    let matched = 0;
    const errors = [];
    for (const s of recentSessions) {
      const res = await tryAutoDiscoverSessionRecordings(db, s, { force: true });
      if (res?.matched) matched++;
      else if (res?.error) errors.push(`${s.title}: ${res.error}`);
    }
    if (matched > 0) {
      void triggerRecordingTransfer(db);
    }
    return { checked: recentSessions.length, matched, errors };
  }
  const session = await requireSession(db, actor, uuid(body.classId));
  if (body.action === 'sync') {
    const meetingUuid = text(body.meetingUuid, 255);
    const meeting = await zoomApi('/meetings/' + occurrencePath(meetingUuid) + '/recordings');
    if (meeting.uuid !== meetingUuid)
      throw new ApiError(409, 'Use the exact completed meeting occurrence UUID.');
    if (actor.role === 'MENTOR') {
      const host = await zoomApi('/users/' + encodeURIComponent(meeting.host_id));
      if (host.email?.toLowerCase() !== actor.email.toLowerCase())
        throw new ApiError(403, 'Only your own Zoom recording can be linked.');
    }
    const previous = await db.zoom_class_links.findUnique({ where: { meeting_uuid: meetingUuid } });
    if (previous && previous.class_id !== session.id)
      throw new ApiError(409, 'This occurrence is already linked to another class.');
    await db.zoom_class_links.upsert({
      where: { meeting_uuid: meetingUuid },
      create: { meeting_uuid: meetingUuid, class_id: session.id },
      update: {},
    });
    for (const file of meeting.recording_files || []) {
      if (file.file_type !== 'MP4' || file.status !== 'completed' || typeof file.id !== 'string') continue;
      await db.zoom_recordings.upsert({
        where: { file_id: file.id },
        create: { file_id: file.id, meeting_uuid: meetingUuid, status: 'QUEUED' },
        update: {},
      });
    }
    await db.zoom_recordings.updateMany({
      where: { meeting_uuid: meetingUuid, status: 'WAITING_PUBLISH' },
      data: { status: 'QUEUED', updated_at: new Date() },
    });
    void triggerRecordingTransfer(db);
    return { synced: true, queued: true };
  }
  if (body.action !== 'publish') throw new ApiError(400, 'Invalid recording action.');
  const changed = await db.zoom_recordings.updateMany({
    where: {
      id: uuid(body.id),
      zoom_class_links: { class_id: session.id },
      status: { in: ['WAITING_PUBLISH', 'FAILED'] },
      attempts: { lt: 5 },
    },
    data: { status: 'QUEUED', updated_at: new Date() },
  });
  if (!changed.count) throw new ApiError(409, 'Recording is unavailable or already queued.');
  void triggerRecordingTransfer(db);
  return { queued: true };
});
