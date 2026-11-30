import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('useDashboardNavigation hook exists and manages popstate and view history', () => {
  const code = read('src/features/leave/hooks/use-dashboard-navigation.js');
  assert.ok(code.includes('useDashboardNavigation'), 'Must export useDashboardNavigation');
  assert.ok(code.includes('popstate'), 'Must listen to popstate event');
  assert.ok(code.includes('pushState'), 'Must push state on navigation');
  assert.ok(code.includes('replaceState'), 'Must replace baseline state');
  assert.ok(code.includes('setModal(null)'), 'Must close modal on popstate when modal is open');
});

test('Employee, TL, and HR dashboards use useDashboardNavigation and render Back button', () => {
  for (const file of [
    'src/features/leave/components/employee-dashboard.js',
    'src/features/leave/components/tl-dashboard.js',
    'src/features/leave/components/hr-dashboard.js',
  ]) {
    const code = read(file);
    assert.ok(code.includes('useDashboardNavigation'), `${file} must import and use useDashboardNavigation`);
    assert.ok(code.includes('ess-back-btn'), `${file} must render ess-back-btn for returning from sub-views`);
    assert.ok(code.includes("window.location.replace('/leave/login')"), `${file} signout must replace location`);
  }
});

test('Leave login page redirects authenticated users and uses location.replace', () => {
  const code = read('src/app/leave/login/page.js');
  assert.ok(code.includes('/api/leave/session'), 'Login page must verify existing session');
  assert.ok(code.includes('window.location.replace'), 'Login page must use location.replace');
  assert.ok(!code.includes('window.location.assign'), 'Login page must not use location.assign');
});

test('Session API supports GET for active session discovery and role routing', () => {
  const code = read('src/app/api/leave/session/route.js');
  assert.ok(code.includes('export async function GET'), 'Session route must export GET handler');
  assert.ok(code.includes('requireLeaveActor'), 'Session GET must authenticate actor');
  assert.ok(code.includes('getLeaveRoleDashboard'), 'Session GET must return target dashboard');
});
