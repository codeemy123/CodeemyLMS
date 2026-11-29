import { leaveAdminAuthenticated } from '@/lib/server/leave-auth';
import { assertOrigin, ApiError, jsonBody } from '@/lib/server/api';
import { provisionEmployeeFirebaseAuth } from '@/lib/server/employee-firebase';
import { ALL_VALID_LEAVE_ROLES, ADMIN_ONLY_ROLES, HR_ROLES, MANAGER_ROLES } from '@/lib/leave-roles';
export const runtime = 'nodejs';

const VALID_ROLES = ALL_VALID_LEAVE_ROLES;
const VALID_STATUSES = ['ACTIVE', 'INACTIVE'];
const ALLOWED_ADMIN_ROLES = [...HR_ROLES, ...MANAGER_ROLES];

export const PATCH = leaveAdminAuthenticated(async (request, { params }, actor, db) => {
  assertOrigin(request);
  const { id } = await params;
  const target = await db.employees.findUnique({
    where: { id },
    select: { id: true, email: true, full_name: true, emp_role: true, status: true, firebase_uid: true },
  });
  if (!target) throw new ApiError(404, 'Employee not found.');
  if (ADMIN_ONLY_ROLES.includes(target.emp_role) && !ADMIN_ONLY_ROLES.includes(actor.emp_role))
    throw new ApiError(403, 'Only Admin can modify Admin accounts.');
  if (MANAGER_ROLES.includes(target.emp_role) && !MANAGER_ROLES.includes(actor.emp_role))
    throw new ApiError(403, 'Only Management or Admin can modify Manager accounts.');

  const body = await jsonBody(request);
  const data = {};

  if (body.empRole !== undefined) {
    if (!VALID_ROLES.includes(body.empRole)) throw new ApiError(400, 'Invalid role.');
    if (ADMIN_ONLY_ROLES.includes(body.empRole) && !ADMIN_ONLY_ROLES.includes(actor.emp_role))
      throw new ApiError(403, 'Only Admin can assign the Admin role.');
    if (MANAGER_ROLES.includes(body.empRole) && !MANAGER_ROLES.includes(actor.emp_role))
      throw new ApiError(403, 'Only Management or Admin can assign Manager roles.');
    data.emp_role = body.empRole;
  }
  if (body.status !== undefined) {
    if (!VALID_STATUSES.includes(body.status)) throw new ApiError(400, 'Invalid status.');
    data.status = body.status;
  }
  if (body.teamLeaderId !== undefined) {
    data.team_leader_id = body.teamLeaderId || null;
  }
  if (body.department !== undefined) {
    data.department = typeof body.department === 'string' ? body.department.trim() || null : null;
  }
  if (body.fullName !== undefined && typeof body.fullName === 'string' && body.fullName.trim()) {
    data.full_name = body.fullName.trim();
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (password && password.length < 6) {
    throw new ApiError(400, 'Password must be at least 6 characters.');
  }

  const nextStatus = data.status ?? target.status;
  if (password) {
    // HR/Admin may set an initial password via Admin SDK.
    // emailVerified stays false — employee must still verify via email link or Google.
    const uid = await provisionEmployeeFirebaseAuth({
      email: target.email,
      fullName: data.full_name ?? target.full_name,
      password,
      active: nextStatus === 'ACTIVE',
    });
    if (uid) data.firebase_uid = uid;
  } else if (body.status !== undefined && target.firebase_uid && !target.firebase_uid.startsWith('pending:')) {
    await provisionEmployeeFirebaseAuth({
      email: target.email,
      active: nextStatus === 'ACTIVE',
    }).catch(() => {});
  }

  const employee = await db.employees.update({
    where: { id },
    data,
    select: {
      id: true,
      firebase_uid: true,
      email: true,
      full_name: true,
      emp_role: true,
      status: true,
      department: true,
      team_leader_id: true,
    },
  });
  const { firebase_uid, ...rest } = employee;
  return {
    success: true,
    employee: {
      ...rest,
      has_auth_account: Boolean(firebase_uid && !firebase_uid.startsWith('pending:')),
    },
  };
}, ALLOWED_ADMIN_ROLES);
