import { leaveAdminAuthenticated } from '@/lib/server/leave-auth';
import { assertOrigin, ApiError, jsonBody } from '@/lib/server/api';
import { ALL_VALID_LEAVE_ROLES, ADMIN_ONLY_ROLES, HR_ROLES, MANAGER_ROLES } from '@/lib/leave-roles';
import { provisionFirebaseAccount, validateAdminPassword } from '@/lib/server/firebase-accounts';
export const runtime = 'nodejs';

const VALID_ROLES = ALL_VALID_LEAVE_ROLES;
const VALID_STATUSES = ['ACTIVE', 'INACTIVE'];
const ALLOWED_ADMIN_ROLES = [...HR_ROLES, ...MANAGER_ROLES];

export const PATCH = leaveAdminAuthenticated(async (request, { params }, actor, db) => {
  assertOrigin(request);
  const { id } = await params;
  const target = await db.employees.findUnique({
    where: { id },
    select: { id: true, email: true, full_name: true, emp_role: true, status: true },
  });
  if (!target) throw new ApiError(404, 'Employee not found.');
  if (ADMIN_ONLY_ROLES.includes(target.emp_role) && !ADMIN_ONLY_ROLES.includes(actor.emp_role))
    throw new ApiError(403, 'Only Admin can modify Admin accounts.');
  if (MANAGER_ROLES.includes(target.emp_role) && !MANAGER_ROLES.includes(actor.emp_role))
    throw new ApiError(403, 'Only Management or Admin can modify Manager accounts.');

  const body = await jsonBody(request);
  const password = validateAdminPassword(body.password);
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
  if (body.teamName !== undefined) {
    data.phone = typeof body.teamName === 'string' ? body.teamName.trim() || 'None' : 'None';
  }
  if (body.email !== undefined && typeof body.email === 'string' && body.email.includes('@')) {
    const newEmail = body.email.trim().toLowerCase();
    if (newEmail !== target.email) {
      const conflict = await db.employees.findFirst({
        where: { email: { equals: newEmail, mode: 'insensitive' } },
        select: { id: true },
      });
      if (conflict && conflict.id !== id) {
        throw new ApiError(409, 'An employee with this email already exists.');
      }
      data.email = newEmail;
    }
  }

  if (password) {
    const nextEmail = data.email || target.email;
    const nextName = data.full_name || target.full_name;
    const nextDisabled = (data.status || target.status) === 'INACTIVE';
    data.firebase_uid = await provisionFirebaseAccount(nextEmail, {
      password,
      displayName: nextName,
      disabled: nextDisabled,
    });
  }

  const employee = await db.employees.update({
    where: { id },
    data,
    select: {
      id: true,
      email: true,
      full_name: true,
      emp_role: true,
      status: true,
      department: true,
      phone: true,
      team_leader_id: true,
    },
  });
  return {
    success: true,
    employee: {
      ...employee,
      team_name: employee.phone || 'None',
      login_status: employee.status === 'ACTIVE' ? 'Allowed' : 'Blocked',
    },
  };
}, ALLOWED_ADMIN_ROLES);

export const DELETE = leaveAdminAuthenticated(async (request, { params }, actor, db) => {
  assertOrigin(request);
  const { id } = await params;
  const target = await db.employees.findUnique({
    where: { id },
    select: { id: true, email: true, full_name: true, emp_role: true },
  });
  if (!target) throw new ApiError(404, 'Employee not found.');
  if (ADMIN_ONLY_ROLES.includes(target.emp_role) && !ADMIN_ONLY_ROLES.includes(actor.emp_role))
    throw new ApiError(403, 'Only Admin can delete Admin accounts.');
  if (target.id === actor.id)
    throw new ApiError(400, 'You cannot delete your own account.');

  // Soft delete preserves all historical attendance records, leave history, and approvals
  await db.employees.update({
    where: { id },
    data: { status: 'DELETED', updated_at: new Date() },
  });
  return {
    success: true,
    message: `Deleted employee ${target.full_name} (${target.email}). Historical attendance and leave records preserved.`,
  };
}, ALLOWED_ADMIN_ROLES);
