import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  allowedZoomProHosts,
  allocateZoomProHost,
  verifyZoomProUser,
} from '../src/lib/server/zoom-pro-pool.js';

function mockPoolDb(overlappingSessions = [], hostLogs = []) {
  return {
    $executeRaw: async () => 1,
    class_sessions: {
      findMany: async () => overlappingSessions,
    },
    audit_logs: {
      findMany: async () => hostLogs,
    },
  };
}

test('allowedZoomProHosts defaults strictly to info.codeemy@gmail.com and support@codeemy.in', () => {
  assert.deepEqual(allowedZoomProHosts({}), ['info.codeemy@gmail.com', 'support@codeemy.in']);
});

test('verifyZoomProUser rejects Zoom Basic (type 1) accounts', async () => {
  await assert.rejects(
    verifyZoomProUser('krishna@codeemy.in', async () => ({ id: 'u1', type: 1, status: 'active' })),
    (err) => err.status === 400 && /Zoom Pro/i.test(err.message),
  );
  const ok = await verifyZoomProUser('info.codeemy@gmail.com', async () => ({
    id: 'pro1',
    type: 2,
    status: 'active',
  }));
  assert.equal(ok.id, 'pro1');
});

test('allocateZoomProHost rejects Basic mentor email and allocates two simultaneous Pro hosts then rejects 3rd', async () => {
  const start = new Date('2026-12-19T18:30:00+05:30');
  const end = new Date('2026-12-19T19:30:00+05:30');
  const proLookup = async (email) => ({ id: `id-${email}`, type: 2, status: 'active' });

  // Basic mentor email rejected
  await assert.rejects(
    allocateZoomProHost({
      db: mockPoolDb(),
      start,
      end,
      requestedHostEmail: 'krishna@codeemy.in',
      getUserFn: proLookup,
    }),
    (err) => err.status === 400 && /Basic mentor/i.test(err.message),
  );

  // 1st class -> info.codeemy@gmail.com
  const first = await allocateZoomProHost({
    db: mockPoolDb([], []),
    start,
    end,
    getUserFn: proLookup,
  });
  assert.equal(first.hostEmail, 'info.codeemy@gmail.com');

  // 2nd overlapping class -> support@codeemy.in
  const second = await allocateZoomProHost({
    db: mockPoolDb([{ id: 's1', start_at: start, end_at: end }], [
      { entity_id: 's1', details: { hostEmail: 'info.codeemy@gmail.com' } },
    ]),
    start,
    end,
    getUserFn: proLookup,
  });
  assert.equal(second.hostEmail, 'support@codeemy.in');

  // 3rd overlapping class -> rejected 409
  await assert.rejects(
    allocateZoomProHost({
      db: mockPoolDb(
        [
          { id: 's1', start_at: start, end_at: end },
          { id: 's2', start_at: start, end_at: end },
        ],
        [
          { entity_id: 's1', details: { hostEmail: 'info.codeemy@gmail.com' } },
          { entity_id: 's2', details: { hostEmail: 'support@codeemy.in' } },
        ],
      ),
      start,
      end,
      getUserFn: proLookup,
    }),
    (err) => err.status === 409 && /All 2 Zoom Pro licences/i.test(err.message),
  );
});

test('start_url endpoint restricts access to ADMIN and MENTOR and never stores start_url in audit logs', () => {
  const startSrc = fs.readFileSync(
    path.resolve('src/app/api/class-sessions/[id]/start/route.js'),
    'utf8',
  );
  const createSrc = fs.readFileSync(
    path.resolve('src/app/api/class-sessions/route.js'),
    'utf8',
  );
  assert.ok(startSrc.includes("roleAllowed(actor, ['ADMIN', 'MENTOR'])"));
  assert.ok(startSrc.includes('requireSession(db, actor, sessionId)'));
  assert.ok(!startSrc.includes('console.log(meeting.start_url'));
  assert.ok(!createSrc.includes('meeting.start_url'));
});
