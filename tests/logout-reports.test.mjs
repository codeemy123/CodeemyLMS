import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getLogoutReportType,
  isWithin24Hours,
  validateReportPayload,
  getTodayISTString,
  getTodayISTDate,
} from '../src/lib/server/logout-reports.js';

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('getLogoutReportType detects Sales Employee and Sales TL', () => {
  // Sales Employee
  assert.equal(getLogoutReportType({ department: 'Sales', emp_role: 'EMPLOYEE' }), 'SALES_EMP');
  assert.equal(getLogoutReportType({ phone: 'Sales Team A', emp_role: 'TRAINING_INTERN' }), 'SALES_EMP');
  assert.equal(getLogoutReportType({ emp_role: 'BDA_INTERN' }), 'SALES_EMP');
  assert.equal(getLogoutReportType({ emp_role: 'BDE_FULLTIME' }), 'SALES_EMP');

  // Sales TL
  assert.equal(getLogoutReportType({ department: 'Sales', emp_role: 'TEAM_LEADER' }), 'SALES_TL');
  assert.equal(getLogoutReportType({ phone: 'Sales Alpha', emp_role: 'TL_SALES' }), 'SALES_TL');
  assert.equal(getLogoutReportType({ emp_role: 'SR_TL_SALES' }), 'SALES_TL');
});

test('getLogoutReportType detects Marketing Employee and Marketing TL', () => {
  // Marketing Employee
  assert.equal(getLogoutReportType({ department: 'Marketing', emp_role: 'EMPLOYEE' }), 'MKT_EMP');
  assert.equal(getLogoutReportType({ phone: 'Digital Marketing', emp_role: 'INTERN' }), 'MKT_EMP');
  assert.equal(getLogoutReportType({ emp_role: 'LGA_INTERN' }), 'MKT_EMP');
  assert.equal(getLogoutReportType({ emp_role: 'LGE_FULLTIME' }), 'MKT_EMP');

  // Marketing TL
  assert.equal(getLogoutReportType({ department: 'Marketing', emp_role: 'TEAM_LEADER' }), 'MKT_TL');
  assert.equal(getLogoutReportType({ emp_role: 'TL_MARKETING' }), 'MKT_TL');
  assert.equal(getLogoutReportType({ emp_role: 'SR_TL_MARKETING' }), 'MKT_TL');
});

test('getLogoutReportType returns null for non-sales and non-marketing staff', () => {
  assert.equal(getLogoutReportType({ department: 'Development', emp_role: 'EMPLOYEE' }), null);
  assert.equal(getLogoutReportType({ department: 'HR', emp_role: 'HR' }), null);
  assert.equal(getLogoutReportType({ department: 'Operations', emp_role: 'TEAM_LEADER' }), null);
  assert.equal(getLogoutReportType(null), null);
});

test('isWithin24Hours handles boundaries correctly', () => {
  const now = Date.now();
  // 1 hour ago
  assert.equal(isWithin24Hours(new Date(now - 1 * 60 * 60 * 1000)), true);
  // 23 hours ago
  assert.equal(isWithin24Hours(new Date(now - 23 * 60 * 60 * 1000)), true);
  // 24.1 hours ago
  assert.equal(isWithin24Hours(new Date(now - 24.1 * 60 * 60 * 1000)), false);
  // 48 hours ago
  assert.equal(isWithin24Hours(new Date(now - 48 * 60 * 60 * 1000)), false);
  assert.equal(isWithin24Hours(null), false);
});

test('IST date helpers format accurate Asia/Kolkata date', () => {
  const istStr = getTodayISTString();
  assert.match(istStr, /^\d{4}-\d{2}-\d{2}$/);
  const istDate = getTodayISTDate();
  assert.ok(istDate instanceof Date);
  assert.ok(!isNaN(istDate.getTime()));
});

test('validateReportPayload validates SALES_EMP metrics and allows zero values', () => {
  // Valid zero values should be preserved
  const zeroResult = validateReportPayload('SALES_EMP', {
    metrics: {
      totalBookings: '0',
      bookedRevenue: 0,
      creditedRevenue: '0',
      pendingCount: 0,
      pendingRevenue: '0',
      employeeConfirmation: true,
    },
  });

  assert.equal(zeroResult.totalBookings, 0);
  assert.equal(zeroResult.bookedRevenue, 0);
  assert.equal(zeroResult.creditedRevenue, 0);
  assert.equal(zeroResult.pendingCount, 0);
  assert.equal(zeroResult.pendingRevenue, 0);
  assert.equal(zeroResult.totalRevenue, 0);
  assert.equal(zeroResult.employeeConfirmation, true);

  // Normal positive values
  const posResult = validateReportPayload('SALES_EMP', {
    metrics: {
      totalBookings: '3',
      bookedRevenue: '15000',
      creditedRevenue: '10000',
      pendingCount: '1',
      pendingRevenue: '5000',
      employeeConfirmation: true,
    },
  });

  assert.equal(posResult.totalBookings, 3);
  assert.equal(posResult.bookedRevenue, 15000);
  assert.equal(posResult.creditedRevenue, 10000);
  assert.equal(posResult.totalRevenue, 25000); // auto-summed
});

test('validateReportPayload rejects empty/missing fields and unconfirmed reports', () => {
  // Empty report
  assert.throws(
    () => validateReportPayload('SALES_EMP', { metrics: {} }),
    /Total Bookings is required/
  );

  // Missing confirmation
  assert.throws(
    () => validateReportPayload('SALES_EMP', {
      metrics: {
        totalBookings: '1',
        bookedRevenue: '1000',
        creditedRevenue: '1000',
        pendingCount: '0',
        pendingRevenue: '0',
        employeeConfirmation: false,
      },
    }),
    /Employee confirmation is required/
  );

  // Empty string
  assert.throws(
    () => validateReportPayload('SALES_EMP', {
      metrics: {
        totalBookings: '',
        bookedRevenue: '1000',
        creditedRevenue: '1000',
        pendingCount: '0',
        pendingRevenue: '0',
        employeeConfirmation: true,
      },
    }),
    /Total Bookings is required/
  );
});

test('validateReportPayload validates MKT_EMP metrics with dynamic college visits and allows zero', () => {
  // With 0 college visits
  const zeroCollegeResult = validateReportPayload('MKT_EMP', {
    metrics: {
      employeeId: 'EMP001',
      todayTarget: '30 calls',
      collegeVisits: [],
      whatsappEmail: '20 WA',
      totalLeadCount: 0,
      todayLag: 'Nil',
      employeeSignature: 'Alice',
    },
  });
  assert.equal(zeroCollegeResult.totalCollegeCount, 0);
  assert.equal(zeroCollegeResult.totalLeadCount, 0);
  assert.equal(zeroCollegeResult.employeeSignature, 'Alice');

  // Normal with colleges
  const result = validateReportPayload('MKT_EMP', {
    metrics: {
      employeeId: 'EMP101',
      todayTarget: '50 leads',
      collegeVisits: [
        { collegeName: 'Loyola College', contactDetails: '9876543210' },
        { collegeName: 'Anna University', contactDetails: 'Hod CSE' },
      ],
      whatsappEmail: '30 WA',
      totalLeadCount: '45',
      todayLag: '5 leads',
      employeeSignature: 'John Doe',
    },
  });

  assert.equal(result.employeeId, 'EMP101');
  assert.equal(result.todayTarget, '50 leads');
  assert.equal(result.totalCollegeCount, 2);
  assert.equal(result.collegeVisits.length, 2);
  assert.equal(result.collegeVisits[0].sno, 1);
  assert.equal(result.collegeVisits[0].collegeName, 'Loyola College');
  assert.equal(result.collegeVisits[1].sno, 2);
  assert.equal(result.collegeVisits[1].collegeName, 'Anna University');
  assert.equal(result.totalLeadCount, 45);
  assert.equal(result.todayLag, '5 leads');
  assert.equal(result.employeeSignature, 'John Doe');
});

test('backend session route enforces report check before logout', () => {
  const sessionRoute = read('src/app/api/leave/session/route.js');

  assert.match(sessionRoute, /getLogoutReportType/);
  assert.match(sessionRoute, /getTodayISTDate/);
  assert.match(sessionRoute, /daily_logout_reports\.findFirst/);
  assert.match(sessionRoute, /Mandatory Daily Logout Report required/);
});

test('employee and TL dashboards enforce daily report before logout and preserve form on failure', () => {
  const empDash = read('src/features/leave/components/employee-dashboard.js');
  const tlDash = read('src/features/leave/components/tl-dashboard.js');
  const modalComp = read('src/features/leave/components/logout-report-modal.js');

  assert.match(empDash, /\/api\/leave\/reports\/today/);
  assert.match(empDash, /isEnforcedLogout/);
  assert.match(tlDash, /\/api\/leave\/reports\/today/);
  assert.match(tlDash, /isEnforcedLogout/);

  // Modal preserves form data on error and handles zero values
  assert.match(modalComp, /Please fill in all sales performance fields/);
  assert.match(modalComp, /await onSuccess\(data\.report\)/);
});
