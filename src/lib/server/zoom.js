import { createHmac, timingSafeEqual } from 'node:crypto';
import { ApiError } from './api.js';
let cached;
export function verifyZoomSignature(raw, timestamp, signature, secret, now = Date.now()) {
  if (!secret || !/^\d+$/.test(timestamp || '') || Math.abs(now / 1000 - Number(timestamp)) > 300)
    return false;
  const expected =
    'v0=' + createHmac('sha256', secret).update(`v0:${timestamp}:${raw}`).digest('hex');
  return (
    typeof signature === 'string' &&
    /^v0=[a-f0-9]{64}$/.test(signature) &&
    signature.length === expected.length &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  );
}
export function zoomChallenge(token, secret) {
  return createHmac('sha256', secret).update(token).digest('hex');
}
export async function zoomToken() {
  if (cached && cached.until > Date.now()) return cached.value;
  const account = process.env.ZOOM_ACCOUNT_ID?.trim();
  const id = process.env.ZOOM_CLIENT_ID?.trim();
  const secret = process.env.ZOOM_CLIENT_SECRET?.trim();
  if (!account || !id || !secret)
    throw new ApiError(503, 'Zoom account integration is not configured.');
  const response = await fetch('https://zoom.us/oauth/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ grant_type: 'account_credentials', account_id: account }),
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  });
  if (!response.ok) {
    const errBody = await response.json().catch(() => null);
    const reason = errBody?.reason || errBody?.error || `HTTP ${response.status}`;
    throw new ApiError(502, `Zoom authorization failed (${reason}). Check ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, and ZOOM_CLIENT_SECRET on the server.`);
  }
  const data = await response.json();
  cached = {
    value: data.access_token,
    until: Date.now() + Math.max(0, data.expires_in - 120) * 1000,
  };
  return cached.value;
}
export async function zoomRequest(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch('https://api.zoom.us/v2' + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + (await zoomToken()),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(502, `Unable to reach Zoom API (${err?.name === 'TimeoutError' ? 'timeout' : 'network error'}). Please try again.`);
  }
  const raw = await response.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    // Zoom can return an empty non-JSON response for some API errors.
  }
  if (!response.ok) {
    const detail = typeof data?.message === 'string' ? ` ${data.message}` : '';
    if (response.status === 401 || /does not contain scopes/i.test(detail)) {
      cached = null;
    }
    if (/does not contain scopes/i.test(detail) && /meeting\.write/i.test(detail))
      throw new ApiError(
        502,
        'Zoom meeting creation is not permitted yet. In Zoom Marketplace, add the “View and manage all user meetings” (meeting:write:admin) scope to the CodeEmy LMS Recordings app, then activate the app again.',
      );
    throw new ApiError(502, `Zoom request could not be completed.${detail}`);
  }
  return data;
}
export async function zoomApi(path) {
  return zoomRequest(path);
}
export async function getZoomUser(email) {
  return zoomApi(`/users/${encodeURIComponent(String(email || '').trim().toLowerCase())}`);
}
export async function getZoomMeeting(meetingId) {
  const cleanId = String(meetingId || '').trim();
  if (!/^\d{9,15}$/.test(cleanId)) throw new ApiError(400, 'Invalid Zoom meeting ID.');
  return zoomApi(`/meetings/${encodeURIComponent(cleanId)}`);
}
export async function updateZoomMeeting(meetingId, patch) {
  const cleanId = String(meetingId || '').trim();
  if (!/^\d{9,15}$/.test(cleanId)) throw new ApiError(400, 'Invalid Zoom meeting ID.');
  return zoomRequest(`/meetings/${encodeURIComponent(cleanId)}`, {
    method: 'PATCH',
    body: patch,
  });
}
export async function deleteZoomMeeting(meetingId) {
  const cleanId = String(meetingId || '').trim();
  if (!/^\d{9,15}$/.test(cleanId)) return { deleted: false, reason: 'invalid_id' };
  try {
    await zoomRequest(`/meetings/${encodeURIComponent(cleanId)}`, { method: 'DELETE' });
    return { deleted: true, alreadyMissing: false };
  } catch (err) {
    const msg = String(err?.message || '');
    if (/does not exist|not found|3001/i.test(msg)) {
      return { deleted: true, alreadyMissing: true };
    }
    throw err;
  }
}
export function occurrencePath(value) {
  // Zoom requires double-encoding UUIDs beginning with / or containing //.
  return value.startsWith('/') || value.includes('//')
    ? encodeURIComponent(encodeURIComponent(value))
    : encodeURIComponent(value);
}
export function extractZoomMeetingId(meetingUrl) {
  try {
    const url = new URL(meetingUrl);
    const pathMatch = url.pathname.match(/\/(?:j|w)\/(\d{9,15})(?:\/|$)/i);
    return pathMatch?.[1] || url.searchParams.get('confno') || null;
  } catch {
    return null;
  }
}
export async function endZoomMeeting(meetingId) {
  const cleanId = String(meetingId || '').trim();
  if (!/^\d{9,15}$/.test(cleanId)) {
    throw new ApiError(400, 'Invalid Zoom meeting ID.');
  }
  try {
    await zoomRequest(`/meetings/${encodeURIComponent(cleanId)}/status`, {
      method: 'PUT',
      body: { action: 'end' },
    });
    return { ended: true, alreadyEnded: false };
  } catch (err) {
    const msg = String(err?.message || '');
    // Zoom returns 404 / "Meeting does not exist" or "not started" / "already ended" when no live occurrence is active.
    if (/does not exist|already ended|not started|not found|3001/i.test(msg)) {
      return { ended: true, alreadyEnded: true };
    }
    throw err;
  }
}
export async function discoverRecordings(db, meetingUuid) {
  const meeting = await zoomApi('/meetings/' + occurrencePath(meetingUuid) + '/recordings');
  if (meeting.uuid !== meetingUuid)
    throw new ApiError(409, 'Use the exact completed meeting occurrence UUID.');
  for (const file of meeting.recording_files || []) {
    if (file.file_type !== 'MP4' || file.status !== 'completed') continue;
    await db.zoom_recordings.upsert({
      where: { file_id: file.id },
      create: { file_id: file.id, meeting_uuid: meetingUuid },
      update: {},
    });
  }
  return meeting;
}
