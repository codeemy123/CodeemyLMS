import test from 'node:test';
import assert from 'node:assert/strict';
import { extractZoomMeetingId } from '../src/lib/server/zoom.js';
import { sweepExpiredZoomClasses } from '../src/lib/server/class-auto-end.js';

function mockDb(sessions, initialLogs = []) {
  const logs = [...initialLogs];
  return {
    logs,
    class_sessions: {
      findMany: async ({ where }) =>
        sessions.filter(
          (s) =>
            s.meeting_url &&
            s.end_at <= where.end_at.lte &&
            s.end_at >= where.end_at.gte,
        ),
    },
    audit_logs: {
      findMany: async ({ where }) =>
        logs
          .filter(
            (l) =>
              l.entity_type === where.entity_type &&
              where.entity_id.in.includes(l.entity_id),
          )
          .sort((a, b) => b.created_at.getTime() - a.created_at.getTime()),
      create: async ({ data }) => {
        const entry = { ...data, created_at: new Date() };
        logs.push(entry);
        return entry;
      },
    },
  };
}

test('extractZoomMeetingId parses standard, webinar and confno Zoom links', () => {
  assert.equal(extractZoomMeetingId('https://us02web.zoom.us/j/84512349012?pwd=abc'), '84512349012');
  assert.equal(extractZoomMeetingId('https://zoom.us/w/9988776655'), '9988776655');
  assert.equal(extractZoomMeetingId('https://zoom.us/wc/join?confno=1234567890'), '1234567890');
  assert.equal(extractZoomMeetingId('https://meet.google.com/abc-defg-hij'), null);
});

test('auto-end ends simultaneous expired Zoom classes at scheduled IST end time and stays idempotent', async () => {
  const t0 = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const tEnd = new Date(t0.getTime() + 2 * 60 * 1000); // 2-minute short test meeting
  const sessions = [
    {
      id: 'sess-1',
      title: 'Short Test Class A',
      meeting_url: 'https://us02web.zoom.us/j/81111111111?pwd=1',
      end_at: tEnd,
    },
    {
      id: 'sess-2',
      title: 'Short Test Class B',
      meeting_url: 'https://us02web.zoom.us/j/82222222222?pwd=2',
      end_at: tEnd,
    },
    {
      id: 'sess-future',
      title: 'Ongoing Class',
      meeting_url: 'https://us02web.zoom.us/j/83333333333?pwd=3',
      end_at: new Date(t0.getTime() + 60 * 60 * 1000),
    },
  ];
  const db = mockDb(sessions);
  const endedIds = [];

  // Before scheduled end time: nothing ends
  const before = await sweepExpiredZoomClasses({
    db,
    now: new Date(t0.getTime() + 60_000),
    endMeetingFn: async (id) => {
      endedIds.push(id);
      return { ended: true, alreadyEnded: false };
    },
  });
  assert.deepEqual(before, { checked: 0, ended: 0, failed: 0, skipped: 0 });
  assert.deepEqual(endedIds, []);

  // At scheduled end time: both simultaneous classes end
  const atEnd = await sweepExpiredZoomClasses({
    db,
    now: new Date(tEnd.getTime() + 1000),
    endMeetingFn: async (id) => {
      endedIds.push(id);
      return { ended: true, alreadyEnded: false };
    },
  });
  assert.equal(atEnd.ended, 2);
  assert.equal(atEnd.failed, 0);
  assert.deepEqual(endedIds.sort(), ['81111111111', '82222222222']);

  // Subsequent sweep (e.g. after server restart): already-ended classes are skipped
  endedIds.length = 0;
  const repeat = await sweepExpiredZoomClasses({
    db,
    now: new Date(tEnd.getTime() + 60_000),
    endMeetingFn: async (id) => {
      endedIds.push(id);
      return { ended: true, alreadyEnded: false };
    },
  });
  assert.deepEqual(repeat, { checked: 2, ended: 0, failed: 0, skipped: 2 });
  assert.deepEqual(endedIds, []);
});

test('auto-end logs failures and retries after cooldown until Zoom meeting ends', async () => {
  const tEnd = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const db = mockDb([
    {
      id: 'sess-retry',
      title: 'Retry Class',
      meeting_url: 'https://us02web.zoom.us/j/84444444444',
      end_at: tEnd,
    },
  ]);

  // Attempt 1 fails
  const first = await sweepExpiredZoomClasses({
    db,
    now: new Date(tEnd.getTime() + 1000),
    endMeetingFn: async () => {
      throw new Error('Zoom API temporary 502');
    },
  });
  assert.equal(first.failed, 1);
  assert.equal(db.logs[0].action, 'ZOOM_MEETING_END_FAILED');

  // Within 30s cooldown: skipped
  const duringCooldown = await sweepExpiredZoomClasses({
    db,
    now: new Date(db.logs[0].created_at.getTime() + 5_000),
    endMeetingFn: async () => ({ ended: true }),
  });
  assert.equal(duringCooldown.skipped, 1);
  assert.equal(duringCooldown.ended, 0);

  // After 30s cooldown: retries and succeeds
  const afterCooldown = await sweepExpiredZoomClasses({
    db,
    now: new Date(db.logs[0].created_at.getTime() + 35_000),
    endMeetingFn: async () => ({ ended: true, alreadyEnded: false }),
  });
  assert.equal(afterCooldown.ended, 1);
  assert.equal(db.logs.some((l) => l.action === 'ZOOM_MEETING_ENDED'), true);
});
