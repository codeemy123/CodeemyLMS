// GET /api/leave/pending/hr — HR sees pending employee leaves
import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { ApiError } from '@/lib/server/api';
import { HR_ROLES, MANAGER_ROLES } from '@/lib/leave-roles';
import { buildHREmployeeFilter } from '@/lib/server/tl-matching';
export const runtime = 'nodejs';

export const GET = leaveAuthenticated(async (_req, _ctx, actor, db) => {
  if (![...HR_ROLES, ...MANAGER_ROLES].includes(actor.emp_role))
    throw new ApiError(403, 'Only HR can view this.');
  if (actor.emp_role !== 'HR_TL' && !MANAGER_ROLES.includes(actor.emp_role)) {
    return { leaves: [] };
  }
  const leaves = await db.leave_applications.findMany({
    where: {
      status: 'PENDING_HR',
      employee: buildHREmployeeFilter(actor),
    },
    orderBy: { created_at: 'asc' },
    select: {
      id: true, leave_type: true, from_date: true, to_date: true,
      subject: true, reason: true, document_url: true, status: true, created_at: true,
      tl_action: true, tl_note: true, tl_reviewed_at: true,
      employee: { select: { id: true, full_name: true, email: true, department: true } },
      tl_reviewer: { select: { full_name: true } },
    },
  });
  return { leaves };
});
