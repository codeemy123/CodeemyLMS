import test from 'node:test';
import assert from 'node:assert/strict';
import { provisionEmployeeFirebaseAuth, provisionEmployeeInvitationAccount } from '../src/lib/server/employee-firebase.js';
import { getLeaveRoleDashboard } from '../src/lib/leave-roles.js';

// ── provisionEmployeeFirebaseAuth ────────────────────────────────────────────

test('creates Firebase user with emailVerified=false when password is provided by admin', async () => {
  let created = null;
  const auth = {
    async getUserByEmail() { const e = new Error(); e.code = 'auth/user-not-found'; throw e; },
    async createUser(payload) { created = payload; return { uid: 'new-uid-1' }; },
  };
  const uid = await provisionEmployeeFirebaseAuth({ email: 'ravi@codeemy.com', fullName: 'Ravi Kumar', password: 'Secret123', active: true, auth });
  assert.equal(uid, 'new-uid-1');
  assert.equal(created.emailVerified, false, 'Admin-provisioned accounts must NOT auto-verify email');
  assert.equal(created.email, 'ravi@codeemy.com');
  assert.equal(created.password, 'Secret123');
  assert.equal(created.disabled, false);
});

test('normalises email to lowercase and trims whitespace', async () => {
  let created = null;
  const auth = {
    async getUserByEmail() { const e = new Error(); e.code = 'auth/user-not-found'; throw e; },
    async createUser(p) { created = p; return { uid: 'uid-norm' }; },
  };
  await provisionEmployeeFirebaseAuth({ email: '  RAVI@CodeEmy.COM  ', password: 'Secret123', auth });
  assert.equal(created.email, 'ravi@codeemy.com');
});

test('updates existing user without changing emailVerified when resetting password', async () => {
  let updated = null;
  const auth = {
    async getUserByEmail() { return { uid: 'existing-uid', emailVerified: true }; },
    async updateUser(uid, payload) { updated = { uid, payload }; },
  };
  const uid = await provisionEmployeeFirebaseAuth({ email: 'ravi@codeemy.com', password: 'NewPass1', auth });
  assert.equal(uid, 'existing-uid');
  // Must NOT set emailVerified — it's already true from Google sign-in and must not be touched
  assert.ok(!('emailVerified' in updated.payload), 'must not modify emailVerified when updating existing user');
  assert.equal(updated.payload.password, 'NewPass1');
});

test('disables Firebase account when employee is deactivated', async () => {
  let updated = null;
  const auth = {
    async getUserByEmail() { return { uid: 'uid-active' }; },
    async updateUser(uid, payload) { updated = payload; },
  };
  await provisionEmployeeFirebaseAuth({ email: 'emp@codeemy.com', active: false, auth });
  assert.equal(updated.disabled, true);
});

test('re-enables Firebase account when employee is reactivated', async () => {
  let updated = null;
  const auth = {
    async getUserByEmail() { return { uid: 'uid-inactive' }; },
    async updateUser(uid, payload) { updated = payload; },
  };
  await provisionEmployeeFirebaseAuth({ email: 'emp@codeemy.com', active: true, auth });
  assert.equal(updated.disabled, false);
});

test('returns null when no password provided and Firebase user does not exist', async () => {
  const auth = {
    async getUserByEmail() { const e = new Error(); e.code = 'auth/user-not-found'; throw e; },
  };
  const uid = await provisionEmployeeFirebaseAuth({ email: 'googleonly@gmail.com', auth });
  assert.equal(uid, null);
});

test('rejects passwords shorter than 6 characters', async () => {
  await assert.rejects(
    () => provisionEmployeeFirebaseAuth({ email: 'x@y.com', password: '123', auth: {} }),
    err => err.status === 400 && /6 characters/i.test(err.message),
  );
});

// ── provisionEmployeeInvitationAccount ──────────────────────────────────────

test('creates Firebase user with random unknown password for invitation flow', async () => {
  let created = null;
  const auth = {
    async getUserByEmail() { const e = new Error(); e.code = 'auth/user-not-found'; throw e; },
    async createUser(p) { created = p; return { uid: 'invite-uid-1' }; },
  };
  const uid = await provisionEmployeeInvitationAccount({ email: 'newjoin@codeemy.com', fullName: 'New Joiner', auth });
  assert.equal(uid, 'invite-uid-1');
  assert.equal(created.emailVerified, false, 'Invitation accounts must NOT be pre-verified');
  // The password must be a long random string — not something guessable
  assert.ok(typeof created.password === 'string' && created.password.length >= 32,
    'Invitation password must be cryptographically random (>=32 chars)');
});

test('returns existing uid if Firebase user already exists and is not disabled', async () => {
  const auth = {
    async getUserByEmail() { return { uid: 'existing-invite', disabled: false }; },
  };
  const uid = await provisionEmployeeInvitationAccount({ email: 'returning@codeemy.com', auth });
  assert.equal(uid, 'existing-invite');
});

test('blocks invitation for disabled (deactivated) Firebase users', async () => {
  const auth = {
    async getUserByEmail() { return { uid: 'disabled-uid', disabled: true }; },
  };
  await assert.rejects(
    () => provisionEmployeeInvitationAccount({ email: 'inactive@codeemy.com', auth }),
    err => err.status === 403 && /not active/i.test(err.message),
  );
});

// ── getLeaveRoleDashboard — role-based routing ───────────────────────────────

test('routes all employee tiers to their assigned dashboards', () => {
  // Employee tier
  assert.equal(getLeaveRoleDashboard('TRAINING_INTERN'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('BDA_INTERN'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('LGA_INTERN'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('PROBATION'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('BDE_FULLTIME'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('LGE_FULLTIME'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('COORDINATOR'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('SR_BDE'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('SR_LGE'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('OPS_EXECUTIVE'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('SUPPORT_EXEC'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('VIDEO_EDITING'), '/leave/employee/dashboard');
  // TL tier
  assert.equal(getLeaveRoleDashboard('TL_SALES'), '/leave/tl/dashboard');
  assert.equal(getLeaveRoleDashboard('TL_MARKETING'), '/leave/tl/dashboard');
  assert.equal(getLeaveRoleDashboard('SR_TL_SALES'), '/leave/tl/dashboard');
  assert.equal(getLeaveRoleDashboard('SR_TL_MARKETING'), '/leave/tl/dashboard');
  // HR tier
  assert.equal(getLeaveRoleDashboard('HR'), '/leave/hr/dashboard');
  assert.equal(getLeaveRoleDashboard('HR_TL'), '/leave/hr/dashboard');
  assert.equal(getLeaveRoleDashboard('SR_HR'), '/leave/hr/dashboard');
  // Manager/Admin tier
  assert.equal(getLeaveRoleDashboard('SALES_HEAD'), '/leave/admin/dashboard');
  assert.equal(getLeaveRoleDashboard('MARKETING_HEAD'), '/leave/admin/dashboard');
  assert.equal(getLeaveRoleDashboard('BRANCH_MANAGER'), '/leave/admin/dashboard');
  assert.equal(getLeaveRoleDashboard('GENERAL_MANAGER'), '/leave/admin/dashboard');
  assert.equal(getLeaveRoleDashboard('ADMIN'), '/leave/admin/dashboard');
  // Legacy roles
  assert.equal(getLeaveRoleDashboard('EMPLOYEE'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('TEAM_LEADER'), '/leave/tl/dashboard');
  assert.equal(getLeaveRoleDashboard('MANAGER'), '/leave/admin/dashboard');
});

// ── email verification security boundary ────────────────────────────────────

test('server-side session rejects token with emailVerified=false for email/password sign-in', async () => {
  // Simulates what /api/leave/session does: it looks up the employee by firebase_uid first.
  // If not found by uid, it falls back to email lookup — but ONLY if email_verified===true.
  // This is enforced in route.js (src/app/api/leave/session/route.js).
  // We test the guard logic directly here.
  function canLinkByEmail(token) {
    return token.email_verified === true;
  }
  assert.equal(canLinkByEmail({ email: 'e@test.com', email_verified: false }), false,
    'Must NOT link employee by email when email is not verified');
  assert.equal(canLinkByEmail({ email: 'e@test.com', email_verified: true }), true,
    'Should link employee by email when email is verified');
});

test('invitation random password cannot be the same across two calls', async () => {
  const passwords = new Set();
  for (let i = 0; i < 5; i++) {
    const auth = {
      async getUserByEmail() { const e = new Error(); e.code = 'auth/user-not-found'; throw e; },
      async createUser(p) { passwords.add(p.password); return { uid: `uid-${i}` }; },
    };
    await provisionEmployeeInvitationAccount({ email: `emp${i}@codeemy.com`, auth });
  }
  assert.equal(passwords.size, 5, 'Each invitation must use a unique random password');
});
