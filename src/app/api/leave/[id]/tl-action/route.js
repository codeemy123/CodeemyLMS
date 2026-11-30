// POST /api/leave/[id]/tl-action — TL approve or reject
import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { assertOrigin, ApiError, jsonBody } from '@/lib/server/api';
import { TL_ROLES, HR_ROLES, MANAGER_ROLES } from '@/lib/leave-roles';
import { canTLReviewEmployee } from '@/lib/server/tl-matching';
export const runtime = 'nodejs';

export const POST = leaveAuthenticated(async (request, { params }, actor, db) => {
  assertOrigin(request);
  if (![...TL_ROLES, ...HR_ROLES, ...MANAGER_ROLES].includes(actor.emp_role))
    throw new ApiError(403, 'Only Team Leaders and HR can review at this stage.');
  const { id } = await params;
  const body = await jsonBody(request);
  const { action, note } = body;
  if (!['APPROVE', 'REJECT'].includes(action)) throw new ApiError(400, 'Invalid action.');

  const leave = await db.leave_applications.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      employee: {
        select: {
          id: true,
          team_leader_id: true,
          department: true,
          phone: true,
          emp_role: true,
        },
      },
    },
  });
  if (!leave) throw new ApiError(404, 'Leave not found.');
  if (leave.status !== 'PENDING_TL') throw new ApiError(409, 'Leave is not pending TL review.');

  if (!canTLReviewEmployee(actor, leave.employee)) {
    throw new ApiError(403, 'You are not authorized to review this employee’s request.');
  }

  const updated = await db.leave_applications.update({
    where: { id },
    data: {
      tl_action: action,
      tl_note: note?.trim() || null,
      tl_reviewed_at: new Date(),
      tl_reviewed_by: actor.id,
      status: action === 'APPROVE' ? 'PENDING_HR' : 'REJECTED',
    },
    select: { id: true, status: true },
  });
  return { success: true, leave: updated };
});
