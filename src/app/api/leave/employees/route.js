import { leaveAdminAuthenticated } from '@/lib/server/leave-auth';
import { assertOrigin, ApiError, jsonBody } from '@/lib/server/api';
import { ALL_VALID_LEAVE_ROLES, ADMIN_ONLY_ROLES, HR_ROLES, MANAGER_ROLES } from '@/lib/leave-roles';
import { provisionFirebaseAccount, validateAdminPassword } from '@/lib/server/firebase-accounts';
export const runtime = 'nodejs';

const VALID_ROLES = ALL_VALID_LEAVE_ROLES;
const ALLOWED_ADMIN_ROLES = [...HR_ROLES, ...MANAGER_ROLES];

export const GET = leaveAdminAuthenticated(async (_req, _ctx, _actor, db) => {
  const rows = await db.employees.findMany({
    where: { status: { not: 'DELETED' } },
    orderBy: [{ emp_role: 'asc' }, { full_name: 'asc' }],
    select: {
      id: true,
      email: true,
      full_name: true,
      phone: true,
      emp_role: true,
      status: true,
      department: true,
      team_leader_id: true,
      created_at: true,
      team_leader: { select: { id: true, full_name: true } },
    },
  });
  const employees = rows.map(emp => ({
    ...emp,
    team_name: emp.phone || 'None',
    login_status: emp.status === 'ACTIVE' ? 'Allowed' : 'Blocked',
  }));
  return { employees };
}, ALLOWED_ADMIN_ROLES);

export const POST = leaveAdminAuthenticated(async (request, _ctx, actor, db) => {
  assertOrigin(request);
  const body = await jsonBody(request);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const empRole = body.empRole || 'EMPLOYEE';
  const department = typeof body.department === 'string' ? body.department.trim() : null;
  const teamName = typeof body.teamName === 'string' ? body.teamName.trim() : (typeof body.phone === 'string' ? body.phone.trim() : 'None');
  const teamLeaderId = body.teamLeaderId || null;
  const password = validateAdminPassword(body.password);

  if (!email || !email.includes('@')) throw new ApiError(400, 'Valid email is required.');
  if (!fullName) throw new ApiError(400, 'Full name is required.');
  if (!VALID_ROLES.includes(empRole)) throw new ApiError(400, 'Invalid employee role.');
  if (ADMIN_ONLY_ROLES.includes(empRole) && !ADMIN_ONLY_ROLES.includes(actor.emp_role))
    throw new ApiError(403, 'Only Admin can create Admin accounts.');
  if (MANAGER_ROLES.includes(empRole) && !MANAGER_ROLES.includes(actor.emp_role))
    throw new ApiError(403, 'Only Management or Admin can create Manager accounts.');

  const existing = await db.employees.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { id: true },
  });
  if (existing) throw new ApiError(409, 'An employee with this email already exists.');

  const firebaseUid = password
    ? await provisionFirebaseAccount(email, { password, displayName: fullName })
    : 'pending:' + email;

  const employee = await db.employees.create({
    data: {
      firebase_uid: firebaseUid,
      email,
      full_name: fullName,
      emp_role: empRole,
      department: department || null,
      phone: teamName || 'None',
      team_leader_id: teamLeaderId || null,
      status: 'ACTIVE',
    },
    select: {
      id: true,
      email: true,
      full_name: true,
      emp_role: true,
      department: true,
      phone: true,
      team_leader_id: true,
      status: true,
    },
  });
  return {
    success: true,
    employee: { ...employee, team_name: employee.phone || 'None', login_status: 'Allowed' },
  };
}, ALLOWED_ADMIN_ROLES);
