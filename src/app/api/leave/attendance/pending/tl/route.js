// GET /api/leave/attendance/pending/tl
import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { ApiError } from '@/lib/server/api';
import { TL_ROLES, HR_ROLES, MANAGER_ROLES } from '@/lib/leave-roles';
import { buildTLEmployeeFilter } from '@/lib/server/tl-matching';
export const runtime = 'nodejs';

export const GET = leaveAuthenticated(async (_req, _ctx, actor, db) => {
  const isAuthorized = [...TL_ROLES, ...HR_ROLES, ...MANAGER_ROLES].includes(actor.emp_role);
  if (!isAuthorized) throw new ApiError(403, 'TL access required.');

  const where = {
    status: 'PENDING_TL',
    employee: buildTLEmployeeFilter(actor),
  };

  const records = await db.employee_attendance.findMany({
    where,
    orderBy: { att_date: 'asc' },
    select: {
      id: true, att_date: true, week_off: true, shift: true,
      shift_in: true, shift_out: true, request_in: true, request_out: true,
      att_status: true, reason: true, status: true, created_at: true,
      employee: { select: { id: true, full_name: true, emp_role: true, department: true, phone: true } },
    },
  });
  return { records };
});
