import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  EMPLOYEE_TEAMS as DEFAULT_TEAMS,
  LEAVE_DEPARTMENTS as DEFAULT_DEPARTMENTS,
} from '../src/lib/leave-roles.js';
import { PROTECTED_ROLE_VALUES } from '../src/lib/server/organization-settings.js';

const ROOT = process.cwd();
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('organization-settings service & schema contracts', () => {
  it('defines complete default team list including all company teams', () => {
    assert.ok(Array.isArray(DEFAULT_TEAMS));
    assert.ok(DEFAULT_TEAMS.includes('None'));
    assert.ok(DEFAULT_TEAMS.includes('Phoenix'));
    assert.ok(DEFAULT_TEAMS.includes('Spartans'));
    assert.ok(DEFAULT_TEAMS.includes('Victory'));
    assert.ok(DEFAULT_TEAMS.includes('Evenodds'));
    assert.ok(DEFAULT_TEAMS.includes('Immortals'));
    assert.ok(DEFAULT_TEAMS.includes('Falcon'));
    assert.ok(DEFAULT_TEAMS.includes('Hogwards'));
  });

  it('defines default departments', () => {
    assert.ok(Array.isArray(DEFAULT_DEPARTMENTS));
    assert.ok(DEFAULT_DEPARTMENTS.includes('Sales'));
    assert.ok(DEFAULT_DEPARTMENTS.includes('Operations'));
    assert.ok(DEFAULT_DEPARTMENTS.includes('HR'));
    assert.ok(DEFAULT_DEPARTMENTS.includes('Video Editing'));
  });

  it('protects core system roles from deletion', () => {
    assert.ok(Array.isArray(PROTECTED_ROLE_VALUES));
    assert.ok(PROTECTED_ROLE_VALUES.includes('ADMIN'));
    assert.ok(PROTECTED_ROLE_VALUES.includes('HR'));
    assert.ok(PROTECTED_ROLE_VALUES.includes('EMPLOYEE'));
    assert.ok(PROTECTED_ROLE_VALUES.includes('TL_SALES'));
  });

  it('verifies settings API enforces admin protection and reassignment warning', () => {
    const apiSrc = read('src/app/api/leave/settings/route.js');
    assert.ok(apiSrc.includes('leaveAdminAuthenticated'));
    assert.ok(apiSrc.includes("type === 'team'"));
    assert.ok(apiSrc.includes("type === 'department'"));
    assert.ok(apiSrc.includes("type === 'role'"));
    assert.ok(apiSrc.includes("type === 'attendance_ip'"));
    assert.ok(apiSrc.includes('PROTECTED_ROLE_VALUES.includes(value)'));
    assert.ok(apiSrc.includes('db.employees.updateMany'));
    assert.ok(apiSrc.includes('reassignTo'));
  });

  it('verifies soft delete implementation in employees route', () => {
    const empRoute = read('src/app/api/leave/employees/[id]/route.js');
    assert.ok(empRoute.includes("status: 'DELETED'"));
    assert.ok(empRoute.includes('Historical attendance and leave records preserved'));
  });
});
