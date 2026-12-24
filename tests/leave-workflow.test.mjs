import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { initialEmployeeRequestStatus } from '../src/lib/server/leave-workflow.js';
import { buildTLEmployeeFilter, canTLReviewEmployee } from '../src/lib/server/tl-matching.js';

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('Team Leader and HR roles submit directly to Admin approval', () => {
  for (const role of [
    'TEAM_LEADER',
    'Team Leader',
    'TEAM LEADER',
    'TL',
    'Team Lead',
    'Team Lead Sales',
    'TL_SALES',
    'SR_TL_SALES',
    'TL_MARKETING',
    'HR',
    'HR_TL',
    'SR_HR',
    'Human Resource',
    { emp_role: 'TEAM_LEADER' },
    { emp_role: 'EMPLOYEE', department: 'HR' },
    { emp_role: 'COORDINATOR', department: 'Human Resource' },
  ]) {
    assert.equal(initialEmployeeRequestStatus(role), 'PENDING_ADMIN', typeof role === 'object' ? JSON.stringify(role) : role);
  }
});

test('employees and interns retain the TL to HR to Admin workflow', () => {
  for (const role of [
    'TRAINING_INTERN',
    'INTERN',
    'EMPLOYEE',
    'FULLTIME',
    undefined,
    { emp_role: 'TRAINING_INTERN', department: 'Sales' },
    { emp_role: 'EMPLOYEE', department: 'Marketing' },
  ]) {
    assert.equal(initialEmployeeRequestStatus(role), 'PENDING_TL', typeof role === 'object' ? JSON.stringify(role) : String(role));
  }
});

test('all employee request APIs use the role-aware initial approval status', () => {
  for (const relativePath of [
    'src/app/api/leave/apply/route.js',
    'src/app/api/leave/permission/apply/route.js',
    'src/app/api/leave/attendance/apply/route.js',
  ]) {
    assert.match(read(relativePath), /initialEmployeeRequestStatus\(actor(\.emp_role)?\)/, relativePath);
  }
});

test('buildTLEmployeeFilter creates appropriate scope for various TL roles', () => {
  // 1. Admin/Manager global scope
  const adminFilter = buildTLEmployeeFilter({ id: 'admin-1', emp_role: 'ADMIN' });
  assert.deepEqual(adminFilter, { id: { not: 'admin-1' } });

  // 2. General TL without department or team restriction
  const generalTLFilter = buildTLEmployeeFilter({ id: 'tl-gen', emp_role: 'TEAM_LEADER' });
  assert.deepEqual(generalTLFilter, { id: { not: 'tl-gen' } });

  // 3. Marketing TL
  const mktTLFilter = buildTLEmployeeFilter({ id: 'tl-mkt', emp_role: 'TL_MARKETING' });
  assert.equal(mktFilterHasDept(mktTLFilter, 'Marketing'), true);

  // 4. Sales TL
  const salesTLFilter = buildTLEmployeeFilter({ id: 'tl-sales', emp_role: 'TL_SALES' });
  assert.equal(mktFilterHasDept(salesTLFilter, 'Sales'), true);

  // 5. Team-assigned TL (e.g. Phoenix)
  const phoenixFilter = buildTLEmployeeFilter({ id: 'tl-phx', emp_role: 'TEAM_LEADER', phone: 'Phoenix' });
  assert.equal(mktFilterHasPhone(phoenixFilter, 'Phoenix'), true);
});

function matchesKeyValue(node, key, expected) {
  if (!node || typeof node !== 'object') return false;
  if (node[key]?.equals?.toLowerCase() === expected.toLowerCase()) return true;
  if (Array.isArray(node.AND)) return node.AND.some((c) => matchesKeyValue(c, key, expected));
  if (Array.isArray(node.OR)) return node.OR.some((c) => matchesKeyValue(c, key, expected));
  return false;
}

function mktFilterHasDept(filter, deptName) {
  return matchesKeyValue(filter, 'department', deptName);
}

function mktFilterHasPhone(filter, phoneVal) {
  return matchesKeyValue(filter, 'phone', phoneVal);
}

test('canTLReviewEmployee correctly authorizes TLs, Teams, and Departments', () => {
  const marketingIntern = {
    id: 'emp-tester',
    full_name: 'Tester',
    department: 'Marketing',
    phone: 'Marketing',
    emp_role: 'TRAINING_INTERN',
    team_leader_id: null,
  };

  const salesIntern = {
    id: 'emp-sales-1',
    full_name: 'Abdul',
    department: 'Sales',
    phone: 'None',
    emp_role: 'BDA_INTERN',
    team_leader_id: null,
  };

  const phoenixMember = {
    id: 'emp-phx-1',
    full_name: 'John',
    department: 'Operations',
    phone: 'Phoenix',
    emp_role: 'EMPLOYEE',
    team_leader_id: null,
  };

  const spartansMember = {
    id: 'emp-spartans-1',
    full_name: 'Leonidas',
    department: 'Sales',
    phone: 'Spartans',
    emp_role: 'TRAINING_INTERN',
    team_leader_id: null,
  };

  // TL testers
  const marketingTL = { id: 'tl-mkt', emp_role: 'TL_MARKETING', department: 'Marketing' };
  const salesTL = { id: 'tl-sales', emp_role: 'TL_SALES', department: 'Sales' };
  const generalTL = { id: 'tl-tester11', emp_role: 'TEAM_LEADER' };
  const phoenixTL = { id: 'tl-phx', emp_role: 'TEAM_LEADER', phone: 'Phoenix' };
  const spartansTL = { id: 'tl-spartans', emp_role: 'TEAM_LEADER', phone: 'Spartans' };
  const adminActor = { id: 'admin-1', emp_role: 'ADMIN' };
  const hrActor = { id: 'hr-1', emp_role: 'HR' };

  // Marketing Intern can be reviewed by:
  assert.equal(canTLReviewEmployee(marketingTL, marketingIntern), true, 'Marketing TL reviews Marketing intern');
  assert.equal(canTLReviewEmployee(generalTL, marketingIntern), true, 'General TL reviews Marketing intern');
  assert.equal(canTLReviewEmployee(adminActor, marketingIntern), true, 'Admin reviews Marketing intern');
  assert.equal(canTLReviewEmployee(hrActor, marketingIntern), true, 'HR reviews Marketing intern');
  assert.equal(canTLReviewEmployee(salesTL, marketingIntern), false, 'Sales TL cannot review Marketing intern');

  // Sales Intern can be reviewed by:
  assert.equal(canTLReviewEmployee(salesTL, salesIntern), true, 'Sales TL reviews Sales intern');
  assert.equal(canTLReviewEmployee(generalTL, salesIntern), true, 'General TL reviews Sales intern');
  assert.equal(canTLReviewEmployee(marketingTL, salesIntern), false, 'Marketing TL cannot review Sales intern');

  // Phoenix Member can be reviewed by Phoenix TL, but not Spartans TL:
  assert.equal(canTLReviewEmployee(phoenixTL, phoenixMember), true, 'Phoenix TL reviews Phoenix member');
  assert.equal(canTLReviewEmployee(spartansTL, phoenixMember), false, 'Spartans TL cannot review Phoenix member');
  assert.equal(canTLReviewEmployee(spartansTL, spartansMember), true, 'Spartans TL reviews Spartans member');
  assert.equal(canTLReviewEmployee(phoenixTL, spartansMember), false, 'Phoenix TL cannot review Spartans member');
  assert.equal(canTLReviewEmployee(generalTL, phoenixMember), true, 'General TL reviews Phoenix member');

  // Self review is always blocked:
  assert.equal(canTLReviewEmployee(marketingIntern, marketingIntern), false, 'Cannot review own leave');
});

test('all TL pending routes use buildTLEmployeeFilter and action routes use canTLReviewEmployee', () => {
  for (const relativePath of [
    'src/app/api/leave/pending/tl/route.js',
    'src/app/api/leave/permission/pending/tl/route.js',
    'src/app/api/leave/attendance/pending/tl/route.js',
    'src/app/api/leave/attendance/muster/route.js',
  ]) {
    assert.match(read(relativePath), /buildTLEmployeeFilter/, relativePath);
  }

  for (const relativePath of [
    'src/app/api/leave/[id]/tl-action/route.js',
    'src/app/api/leave/permission/[id]/action/route.js',
    'src/app/api/leave/attendance/[id]/action/route.js',
  ]) {
    assert.match(read(relativePath), /canTLReviewEmployee/, relativePath);
  }
});
