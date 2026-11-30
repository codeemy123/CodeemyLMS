import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { initialEmployeeRequestStatus } from '../src/lib/server/leave-workflow.js';

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('Team Leader and HR roles submit directly to Admin approval', () => {
  for (const role of [
    'TEAM_LEADER',
    'TL_SALES',
    'SR_TL_SALES',
    'TL_MARKETING',
    'HR',
    'HR_TL',
    'SR_HR',
  ]) {
    assert.equal(initialEmployeeRequestStatus(role), 'PENDING_ADMIN', role);
  }
});

test('employees and interns retain the TL to HR to Admin workflow', () => {
  for (const role of ['TRAINING_INTERN', 'INTERN', 'EMPLOYEE', 'FULLTIME', undefined]) {
    assert.equal(initialEmployeeRequestStatus(role), 'PENDING_TL', String(role));
  }
});

test('all employee request APIs use the role-aware initial approval status', () => {
  for (const relativePath of [
    'src/app/api/leave/apply/route.js',
    'src/app/api/leave/permission/apply/route.js',
    'src/app/api/leave/attendance/apply/route.js',
  ]) {
    assert.match(read(relativePath), /initialEmployeeRequestStatus\(actor\.emp_role\)/, relativePath);
  }
});
