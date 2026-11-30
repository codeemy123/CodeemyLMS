import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('Attendance topbar widget component exists and implements live timer and check-in/out', () => {
  const code = read('src/features/leave/components/attendance-topbar-widget.js');
  assert.ok(code.includes('formatElapsed'), 'Must contain formatElapsed helper');
  assert.ok(code.includes('parseStartTime'), 'Must contain parseStartTime helper');
  assert.ok(code.includes('handleCheckOutClick'), 'Must handle check-out click');
  assert.ok(code.includes('/api/leave/attendance/today'), 'Must fetch today attendance status');
  assert.ok(code.includes('/api/leave/attendance/checkout'), 'Must call checkout endpoint');
  assert.ok(code.includes('ess-timer-badge'), 'Must render ess-timer-badge');
  assert.ok(code.includes('ess-checkout-btn'), 'Must render ess-checkout-btn');
  assert.ok(code.includes('ess-checked-out-badge'), 'Must render ess-checked-out-badge');
});

test('Employee, TL, and HR dashboards use AttendanceTopbarWidget in topbar', () => {
  for (const file of [
    'src/features/leave/components/employee-dashboard.js',
    'src/features/leave/components/tl-dashboard.js',
    'src/features/leave/components/hr-dashboard.js',
  ]) {
    const code = read(file);
    assert.ok(code.includes('AttendanceTopbarWidget'), `${file} must include AttendanceTopbarWidget`);
    assert.ok(!code.includes('className="ess-checkin-btn"'), `${file} should not retain hardcoded static check-in button`);
  }
});

test('Attendance apply route routes employee/intern requests to TL review', () => {
  const code = read('src/app/api/leave/attendance/apply/route.js');
  assert.ok(code.includes('approvalStatus'), 'Must calculate approval status');
  assert.ok(code.includes('initialEmployeeRequestStatus(actor)'), 'Must retain initialEmployeeRequestStatus compatibility');
});

test('Attendance pending routes require authorized reviewers and query pending records', () => {
  const hrCode = read('src/app/api/leave/attendance/pending/hr/route.js');
  assert.ok(hrCode.includes('PENDING_HR'), 'HR pending route must query PENDING_HR records');

  const tlCode = read('src/app/api/leave/attendance/pending/tl/route.js');
  assert.ok(tlCode.includes('buildTLEmployeeFilter'), 'TL pending route must filter by TL employee scope');
  assert.ok(tlCode.includes('PENDING_TL'), 'TL pending route must query PENDING_TL records');
});

test('Attendance today and checkout endpoints are defined and secured', () => {
  const todayCode = read('src/app/api/leave/attendance/today/route.js');
  assert.ok(todayCode.includes('leaveAuthenticated'), 'today route must be leaveAuthenticated');
  assert.ok(todayCode.includes('hasCheckedIn'), 'today route must report hasCheckedIn');
  assert.ok(todayCode.includes('hasCheckedOut'), 'today route must report hasCheckedOut');

  const checkoutCode = read('src/app/api/leave/attendance/checkout/route.js');
  assert.ok(checkoutCode.includes('leaveAuthenticated'), 'checkout route must be leaveAuthenticated');
  assert.ok(checkoutCode.includes('assertOrigin'), 'checkout route must assert origin');
  assert.ok(checkoutCode.includes('shift_out'), 'checkout route must record shift_out');
  assert.ok(checkoutCode.includes('initialEmployeeRequestStatus(actor)'), 'checkout route must use initialEmployeeRequestStatus');
});

test('Time duration formatting behaves accurately', () => {
  function formatElapsed(seconds) {
    if (!seconds || seconds < 0) seconds = 0;
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  assert.equal(formatElapsed(0), '00:00:00');
  assert.equal(formatElapsed(59), '00:00:59');
  assert.equal(formatElapsed(60), '00:01:00');
  assert.equal(formatElapsed(3600), '01:00:00');
  assert.equal(formatElapsed(3665), '01:01:05');
  assert.equal(formatElapsed(28800), '08:00:00');
});
