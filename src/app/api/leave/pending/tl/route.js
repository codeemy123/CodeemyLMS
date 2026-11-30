// GET /api/leave/pending/tl — TL sees team's pending leaves
import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { ApiError } from '@/lib/server/api';
import { TL_ROLES, HR_ROLES, MANAGER_ROLES } from '@/lib/leave-roles';
import { buildTLEmployeeFilter } from '@/lib/server/tl-matching';
export const runtime = 'nodejs';

export const GET = leaveAuthenticated(async (_req, _ctx, actor, db) => {
  if (![...TL_ROLES, ...HR_ROLES, ...MANAGER_ROLES].includes(actor.emp_role))
    throw new ApiError(403, 'Only Team Leaders can view this.');

  // TL sees leaves of their assigned team members, department colleagues, or team members.
  // Managers, Admins, and general TLs have full visibility into pending TL requests.
  const where = {
    status: 'PENDING_TL',
    employee: buildTLEmployeeFilter(actor),
  };

  const leaves = await db.leave_applications.findMany({
    where,
    orderBy: { created_at: 'asc' },
    select: {
      id: true, leave_type: true, from_date: true, to_date: true,
      subject: true, reason: true, document_url: true, status: true, created_at: true,
      employee: { select: { id: true, full_name: true, email: true, department: true, phone: true, emp_role: true } },
    },
  });
  return { leaves };
});
