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
    .replace(/&/g, ' and ')
    .replace(/\s+/g, ' ');
}

async function getRecentProHostRecordings({ force = false } = {}) {
  if (!force && Date.now() - proRecordingsCache.at < 60_000 && proRecordingsCache.meetings.length > 0) {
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

function completedMp4Files(meeting) {
  return (meeting?.recording_files || []).filter(
    (f) => f.file_type === 'MP4' && f.status === 'completed' && typeof f.id === 'string',
  );
}

function maxMp4Bytes(meeting) {
  let max = 0;
  for (const f of completedMp4Files(meeting)) {
    const size = Number(f.file_size || 0);
    if (size > max) max = size;
  }
  return max;
}

function topicsMatch(a, b) {
  const na = normalizeTopic(a);
  const nb = normalizeTopic(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 3 && nb.length >= 3) {
    return na.includes(nb) || nb.includes(na);
  }
  return false;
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

async function syncSessionsFromProHosts(db, sessions, { force = false } = {}) {
  const now = new Date();
  const eligible = sessions.filter((s) => {
    if (!s?.start_at || new Date(s.start_at) > now) return false;
    if (!force && Date.now() - (autoSyncCheckedAt.get(s.id) || 0) < 60_000) return false;
    return true;
  });
  if (eligible.length === 0) return { matched: 0, errors: [] };

  const proMeetings = await getRecentProHostRecordings({ force });
  const meetingsWithMp4 = proMeetings.filter(
    (m) => typeof m?.uuid === 'string' && m?.start_time && completedMp4Files(m).length > 0,
  );

  // Preload existing links for candidate UUIDs in one query.
  const candidateUuids = [...new Set(meetingsWithMp4.map((m) => m.uuid))];
  const existingLinks = candidateUuids.length
    ? await db.zoom_class_links.findMany({
        where: { meeting_uuid: { in: candidateUuids } },
        select: { meeting_uuid: true, class_id: true },
      })
    : [];
  const linkedToClass = new Map(existingLinks.map((l) => [l.meeting_uuid, l.class_id]));

  let matched = 0;
  const errors = [];

  for (const session of eligible) {
    try {
      autoSyncCheckedAt.set(session.id, Date.now());
      const targetMs = new Date(session.start_at).getTime();
      const meetingId = session.meeting_url ? zoomMeetingId(session.meeting_url) : null;

      // 1. Prefer exact Zoom meeting ID + close start time (within 6h).
      let candidates = meetingId
        ? meetingsWithMp4.filter(
            (m) =>
              String(m.id || '') === String(meetingId) &&
              Math.abs(new Date(m.start_time).getTime() - targetMs) <= 6 * 3600_000 &&
              (!linkedToClass.has(m.uuid) || linkedToClass.get(m.uuid) === session.id),
          )
        : [];

      // 2. Fallback to topic + start time (within 3h).
      if (candidates.length === 0 && session.title) {
        candidates = meetingsWithMp4.filter(
          (m) =>
            topicsMatch(m.topic, session.title) &&
            Math.abs(new Date(m.start_time).getTime() - targetMs) <= 3 * 3600_000 &&
            (!linkedToClass.has(m.uuid) || linkedToClass.get(m.uuid) === session.id),
        );
      }

      if (candidates.length === 0) continue;

      // Pick the occurrence with the largest MP4 (avoids short 10s restart clips), then closest start time.
      candidates.sort((a, b) => {
        const sizeDiff = maxMp4Bytes(b) - maxMp4Bytes(a);
        if (sizeDiff !== 0) return sizeDiff;
        return (
          Math.abs(new Date(a.start_time).getTime() - targetMs) -
          Math.abs(new Date(b.start_time).getTime() - targetMs)
        );
      });

      const chosen = candidates[0];
      if (!linkedToClass.has(chosen.uuid)) {
        await db.zoom_class_links.create({
          data: { meeting_uuid: chosen.uuid, class_id: session.id },
        });
        linkedToClass.set(chosen.uuid, session.id);
      }

      for (const file of completedMp4Files(chosen)) {
        await db.zoom_recordings.upsert({
          where: { file_id: file.id },
          create: { file_id: file.id, meeting_uuid: chosen.uuid, status: 'QUEUED' },
          update: {},
        });
      }
      await db.zoom_recordings.updateMany({
        where: { meeting_uuid: chosen.uuid, status: 'WAITING_PUBLISH' },
        data: { status: 'QUEUED', updated_at: new Date() },
      });
      matched++;
    } catch (err) {
      errors.push(`${session.title || session.id}: ${err?.message || String(err)}`);
    }
  }
  return { matched, errors };
}

async function tryAutoDiscoverSessionRecordings(db, session, { force = false } = {}) {
  const bulk = await syncSessionsFromProHosts(db, [session], { force });
  if (bulk.matched > 0) return { matched: true };
  if (!session?.start_at || new Date(session.start_at) > new Date()) return { skipped: 'future_or_no_start' };
  const meetingId = session.meeting_url ? zoomMeetingId(session.meeting_url) : null;
  if (!meetingId) return { matched: false };
  try {
    const meeting = await zoomApi('/meetings/' + occurrencePath(meetingId) + '/recordings');
    if (typeof meeting?.uuid !== 'string' || completedMp4Files(meeting).length === 0) {
      return { matched: false };
    }
    const existingLink = await db.zoom_class_links.findUnique({ where: { meeting_uuid: meeting.uuid } });
    if (existingLink && existingLink.class_id !== session.id) return { matched: false, reason: 'linked_other' };
    if (!existingLink) {
      await db.zoom_class_links.create({
        data: { meeting_uuid: meeting.uuid, class_id: session.id },
      });
    }
    await discoverRecordings(db, meeting.uuid);
    await db.zoom_recordings.updateMany({
      where: { meeting_uuid: meeting.uuid, status: 'WAITING_PUBLISH' },
      data: { status: 'QUEUED', updated_at: new Date() },
    });
    return { matched: true, meetingUuid: meeting.uuid };
  } catch {
    return { matched: false };
  }
}
export const GET = authenticated(async (request, _context, actor, db) => {
  const params = new URL(request.url).searchParams;
  if (params.get('all') === '1') {
    roleAllowed(actor, ['ADMIN']);
    try {
      const recentSessions = await db.class_sessions.findMany({
        where: {
          start_at: { lte: new Date(), gte: new Date(Date.now() - 30 * 86400000) },
          zoom_links: { none: { recordings: { some: {} } } },
        },
        select: { id: true, title: true, meeting_url: true, start_at: true },
        orderBy: { start_at: 'desc' },
        take: 40,
      });
      await syncSessionsFromProHosts(db, recentSessions);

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
      .slice(0, 20);
    if (missing.length > 0) {
      await syncSessionsFromProHosts(db, missing);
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
    const requeued = await db.zoom_recordings.updateMany({
      where: {
        OR: [
          { status: 'WAITING_PUBLISH' },
          { status: 'FAILED', attempts: { lt: 5 } },
        ],
      },
      data: { status: 'QUEUED', lease_until: null, updated_at: new Date() },
    });
    const recentSessions = await db.class_sessions.findMany({
      where: {
        start_at: { lte: new Date(), gte: new Date(Date.now() - 30 * 86400000) },
        zoom_links: { none: { recordings: { some: {} } } },
      },
      select: { id: true, title: true, meeting_url: true, start_at: true },
      orderBy: { start_at: 'desc' },
      take: 40,
    });
    const { matched, errors } = await syncSessionsFromProHosts(db, recentSessions, { force: true });
    const hasQueued =
      matched > 0 ||
      requeued.count > 0 ||
      Boolean(await db.zoom_recordings.findFirst({ where: { status: 'QUEUED' }, select: { id: true } }));
    if (hasQueued) {
      void triggerRecordingTransfer(db);
    }
    return { checked: recentSessions.length, matched, requeued: requeued.count, errors };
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
