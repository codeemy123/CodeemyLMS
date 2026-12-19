import { jsonBody, text, uuid, roleAllowed, ApiError } from '@/lib/server/api';
import { authenticated } from '@/lib/server/auth';
import { sessionScope } from '@/lib/server/data-access';
import { zoomRequest, extractZoomMeetingId } from '@/lib/server/zoom';
import { allocateZoomProHost } from '@/lib/server/zoom-pro-pool';
import { maybeSweepExpiredZoomClasses } from '@/lib/server/class-auto-end';
import { sendClassInvitationEmails } from '@/lib/server/class-invitations';
export const runtime = 'nodejs';
export const GET = authenticated(async (_request, _context, actor, db) => {
  try {
    await maybeSweepExpiredZoomClasses(db);
    const sessions = await db.class_sessions.findMany({
      where: sessionScope(actor),
      orderBy: { start_at: 'desc' },
      include: { batches: { select: { id: true, name: true, course_id: true } } },
    });
    const ids = sessions.map((s) => s.id);
    const autoEndLogs = ids.length
      ? await db.audit_logs.findMany({
          where: {
            entity_type: 'class_auto_end',
            action: 'ZOOM_MEETING_ENDED',
            entity_id: { in: ids },
          },
          select: { entity_id: true },
        })
      : [];
    const autoEndedIds = new Set(autoEndLogs.map((l) => l.entity_id));
    const nowMs = Date.now();
    return {
      sessions: sessions.map((s) => {
        const hasZoom = Boolean(extractZoomMeetingId(s.meeting_url));
        const endedBySchedule = Boolean(s.end_at && new Date(s.end_at).getTime() <= nowMs);
        const autoEnded = autoEndedIds.has(s.id);
        return {
          ...s,
          auto_ended: autoEnded,
          ending_pending: Boolean(hasZoom && endedBySchedule && !autoEnded),
          is_completed: hasZoom ? autoEnded : endedBySchedule,
        };
      }),
    };
  } catch (err) {
    if (err.code === 'P2021' || err.code === 'P2022') {
      return { sessions: [] };
    }
    throw err;
  }
});

export const POST = authenticated(async (request, _context, actor, db) => {
  roleAllowed(actor, ['ADMIN']);
  const body = await jsonBody(request);
  const batchId = uuid(body.batchId);
  const batch = await db.batches.findUnique({
    where: { id: batchId },
    include: { users: { select: { id: true, email: true, full_name: true } } },
  });
  if (!batch) throw new ApiError(400, 'Select a valid batch.');
  const start = new Date(body.startAt);
  const requestedEnd = body.endAt ? new Date(body.endAt) : null;
  const durationMinutes = requestedEnd && Number.isFinite(start.getTime()) && Number.isFinite(requestedEnd.getTime())
    ? Math.round((requestedEnd.getTime() - start.getTime()) / 60_000)
    : Number(body.durationMinutes || 60);
  if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 480)
    throw new ApiError(400, 'Class duration must be between 15 minutes and 8 hours.');
  const end = requestedEnd
    ? requestedEnd
    : Number.isFinite(start.getTime())
      ? new Date(start.getTime() + durationMinutes * 60_000)
      : null;
  if (
    !Number.isFinite(start.getTime()) ||
    (end && (!Number.isFinite(end.getTime()) || end <= start))
  )
    throw new ApiError(400, 'Enter valid class start/end times.');
  const description = String(body.description || '').trim() || null;
  if (description && description.length > 2000) throw new ApiError(400, 'Class details are too long.');
  const thumbnailUrl = String(body.thumbnailUrl || '').trim() || null;
  if (thumbnailUrl) {
    try {
      const thumbnail = new URL(thumbnailUrl, request.url);
      const isSecureExternalImage = thumbnail.protocol === 'https:' && thumbnail.origin !== new URL(request.url).origin;
      const isSignedStorageImage =
        thumbnail.origin === new URL(request.url).origin &&
        thumbnail.pathname === '/api/storage/object' &&
        thumbnail.searchParams.has('key') &&
        thumbnail.searchParams.has('signature');
      if (!isSecureExternalImage && !isSignedStorageImage) throw new Error();
    } catch {
      throw new ApiError(400, 'Use a secure class cover image URL.');
    }
  }
  const tags = Array.isArray(body.tags)
    ? [...new Set(body.tags.map((tag) => String(tag).trim()).filter(Boolean).slice(0, 12).map((tag) => tag.slice(0, 40)))]
    : [];
  let meetingUrl = null;
  let meetingUuid = null;
  let allocatedHost = null;
  const createZoom = body.createZoom === true || body.createZoom === 'true' || body.createZoom === 'on';
  if (createZoom) {
    allocatedHost = await allocateZoomProHost({
      db,
      start,
      end,
      requestedHostEmail: body.hostEmail || '',
    });
    const hostEmail = allocatedHost.hostEmail;
    let meeting;
    try {
      meeting = await zoomRequest(`/users/${encodeURIComponent(hostEmail)}/meetings`, {
        method: 'POST',
        body: {
          topic: text(body.title, 255),
          agenda: description || undefined,
          type: 2,
          start_time: start.toISOString(),
          duration: durationMinutes,
          timezone: 'Asia/Kolkata',
          settings: {
            auto_recording: 'cloud',
            waiting_room: true,
            join_before_host: false,
            mute_upon_entry: true,
            host_video: true,
            participant_video: false,
          },
        },
      });
    } catch (error) {
      if (error instanceof ApiError && /user does not exist/i.test(error.message))
        throw new ApiError(400, `The Zoom host ${hostEmail} is not an active user in your Zoom organization.`);
      throw error;
    }
    if (typeof meeting?.join_url !== 'string' || typeof meeting?.uuid !== 'string')
      throw new ApiError(502, 'Zoom did not return a meeting link. Please try again.');
    meetingUrl = meeting.join_url;
    meetingUuid = meeting.uuid;
  } else if (body.meetingUrl) {
    try {
      const url = new URL(body.meetingUrl);
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
      meetingUrl = url.href;
    } catch {
      throw new ApiError(400, 'Use an HTTPS meeting URL.');
    }
  }
  let result;
  try {
    result = await db.$transaction(async (tx) => {
    const session = await tx.class_sessions.create({
      data: {
        batch_id: batchId,
        mentor_id: batch.mentor_id,
        title: text(body.title),
        description,
        thumbnail_url: thumbnailUrl,
        tags,
        start_at: start,
        end_at: end,
        meeting_url: meetingUrl,
      },
    });
    if (meetingUuid)
      await tx.zoom_class_links.create({
        data: { meeting_uuid: meetingUuid, class_id: session.id },
      });
    if (allocatedHost?.hostEmail)
      await tx.audit_logs.create({
        data: {
          user_id: actor.id,
          action: 'CLASS_ZOOM_HOST_ASSIGNED',
          entity_type: 'class_zoom_host',
          entity_id: session.id,
          details: {
            hostEmail: allocatedHost.hostEmail,
            zoomHostId: allocatedHost.zoomHostId,
            meetingId: extractZoomMeetingId(meetingUrl),
            meetingUuid,
          },
        },
      });
    const members = await tx.batch_members.findMany({
      where: { batch_id: batchId },
      include: { users: { select: { id: true, email: true, full_name: true } } },
    });
    const recipients = [
      ...new Set([
        ...members.map((m) => m.student_id),
        ...(batch.mentor_id ? [batch.mentor_id] : []),
      ]),
    ];
    if (recipients.length)
      await tx.notifications.createMany({
        data: recipients.map((user_id) => ({
          user_id,
          title: 'Class scheduled',
          message: session.title,
          type: 'CLASS',
          reference_id: session.id,
        })),
      });
    return { session, zoomMeeting: Boolean(meetingUuid), recipients: members.map((member) => member.users).filter(Boolean) };
    });
  } catch (error) {
    // Zoom has already created a real meeting at this point. Do not invite the
    // user to retry blindly: that would create a duplicate meeting.
    if (meetingUuid && !error.status) {
      console.error('Class persistence failed after Zoom meeting creation:', {
        code: error.code || null,
        name: error.name,
        target: error.meta?.modelName || error.meta?.column || null,
      });
      throw new ApiError(
        503,
        'Zoom created the meeting, but CodeEmy could not save the class. Do not retry yet. Contact the administrator to apply the latest migration, then try again with the class title.',
      );
    }
    throw error;
  }
  const invitations = await sendClassInvitationEmails({
    students: result.recipients,
    mentor: batch.users,
    session: result.session,
    batch,
  });
  await db.audit_logs.create({
    data: {
      user_id: actor.id,
      action: 'CLASS_INVITATIONS_DISPATCHED',
      entity_type: 'class_session',
      entity_id: result.session.id,
      details: invitations,
    },
  }).catch(() => {});
  return { session: result.session, zoomMeeting: result.zoomMeeting, invitations };
});
