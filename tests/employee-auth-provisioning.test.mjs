import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getLeaveRoleDashboard } from '../src/lib/leave-roles.js';

const ROOT = process.cwd();
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('routes every employee role tier to the correct role-based dashboard', () => {
  assert.equal(getLeaveRoleDashboard('TRAINING_INTERN'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('EMPLOYEE'), '/leave/employee/dashboard');
  assert.equal(getLeaveRoleDashboard('TL_SALES'), '/leave/tl/dashboard');
  assert.equal(getLeaveRoleDashboard('TEAM_LEADER'), '/leave/tl/dashboard');
  assert.equal(getLeaveRoleDashboard('HR'), '/leave/hr/dashboard');
  assert.equal(getLeaveRoleDashboard('HR_TL'), '/leave/hr/dashboard');
  assert.equal(getLeaveRoleDashboard('BRANCH_MANAGER'), '/leave/admin/dashboard');
  assert.equal(getLeaveRoleDashboard('MANAGER'), '/leave/admin/dashboard');
  assert.equal(getLeaveRoleDashboard('ADMIN'), '/leave/admin/dashboard');
});

test('leave session route returns exact messages and accepts verified Google Sign-In', () => {
  const src = read('src/app/api/leave/session/route.js');
  const authHelper = read('src/lib/server/leave-auth.js');
  assert.ok(src.includes('Your email is not registered. Please contact your admin team.'));
  assert.ok(src.includes('Your account is inactive. Please contact your admin team.'));
  assert.ok(src.includes('isVerifiedEmployeeToken(token)'));
  assert.ok(authHelper.includes("token?.firebase?.sign_in_provider === 'google.com'"));
  assert.ok(src.includes('department: actor.department'));
});

test('leave login page supports Admin-provisioned email/password and Google Sign-In without self-signup or password reset flows', () => {
  const src = read('src/app/leave/login/page.js');
  const helperSrc = read('src/features/auth/google-browser.js');
  assert.ok(src.includes('signInWithEmailAndPassword'));
  assert.ok(src.includes('startGoogleAuth'));
  assert.ok(src.includes('readGoogleRedirectResult'));
  assert.ok(helperSrc.includes('GoogleAuthProvider'));
  assert.ok(helperSrc.includes('signInWithPopup'));
  assert.ok(helperSrc.includes('signInWithRedirect'));
  assert.ok(src.includes('Your account is inactive. Please contact your admin team.'));
  assert.ok(!src.includes('createUserWithEmailAndPassword'));
  assert.ok(!src.includes('sendPasswordResetEmail'));
  assert.ok(!src.includes('/api/leave/activate'));
});

test('employees manager renders required columns and Allowed/Blocked login status', () => {
  const src = read('src/features/leave/components/employees-manager.js');
  const rolesSrc = read('src/lib/leave-roles.js');
  for (const col of [
    'Name &amp; Email',
    'Department',
    'Role',
    'Team Name',
    'Status',
    'Login',
    'Actions',
  ]) {
    assert.ok(src.includes(`<th>${col}</th>`), `Missing column ${col}`);
  }
  assert.ok(src.includes("isAllowed ? 'Allowed' : 'Blocked'"));
  assert.ok(src.includes('<option value="ACTIVE">Active</option>'));
  assert.ok(src.includes('<option value="INACTIVE">Inactive</option>'));
  assert.ok(src.includes('TEAMS.map'));
  assert.ok(src.includes('startEdit'));
  assert.ok(src.includes('deleteEmployee'));
  assert.ok(rolesSrc.includes('Phoenix'));
  assert.ok(rolesSrc.includes('Spartans'));
  assert.ok(rolesSrc.includes('Hogwards'));
  assert.ok(!src.includes('Send Invite'));
  assert.ok(!src.includes('/api/leave/activate'));
});

test('employees API enforces role permissions and computes Allowed/Blocked without firebase_uid leak', () => {
  const listRoute = read('src/app/api/leave/employees/route.js');
  const patchRoute = read('src/app/api/leave/employees/[id]/route.js');
  assert.ok(!listRoute.includes('employee-firebase'));
  assert.ok(!patchRoute.includes('employee-firebase'));
  assert.ok(listRoute.includes("emp.status === 'ACTIVE' ? 'Allowed' : 'Blocked'"));
  assert.ok(patchRoute.includes("employee.status === 'ACTIVE' ? 'Allowed' : 'Blocked'"));
  assert.ok(listRoute.includes('ADMIN_ONLY_ROLES'));
  assert.ok(patchRoute.includes('ADMIN_ONLY_ROLES'));
  assert.ok(listRoute.includes('MANAGER_ROLES'));
  assert.ok(patchRoute.includes('MANAGER_ROLES'));
});

test('employees API supports team_name and employee deletion', () => {
  const listRoute = read('src/app/api/leave/employees/route.js');
  const patchRoute = read('src/app/api/leave/employees/[id]/route.js');
  assert.ok(listRoute.includes('team_name: emp.phone ||'));
  assert.ok(patchRoute.includes('export const DELETE'));
  assert.ok(patchRoute.includes('body.teamName'));
  assert.ok(patchRoute.includes("status: 'DELETED'"));
});

test('leave-auth blocks inactive employees even with an existing session cookie', () => {
  const src = read('src/lib/server/leave-auth.js');
  assert.ok(src.includes("if (!actor || actor.status !== 'ACTIVE') throw new ApiError(403, 'Your account is inactive. Please contact your admin team.');"));
  assert.ok(src.includes("if (emp && emp.status !== 'ACTIVE')"));
  assert.ok(src.includes("if (!actor || actor.status !== 'ACTIVE')"));
  assert.ok(src.includes('department: true'));
});
