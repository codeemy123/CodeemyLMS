// POST /api/leave/[id]/hr-action — HR approve or reject
import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { assertOrigin, ApiError, jsonBody } from '@/lib/server/api';
import { MANAGER_ROLES } from '@/lib/leave-roles';
import { canHRReviewEmployee } from '@/lib/server/tl-matching';
export const runtime = 'nodejs';

export const POST = leaveAuthenticated(async (request, { params }, actor, db) => {
  assertOrigin(request);
  if (actor.emp_role !== 'HR_TL' && !MANAGER_ROLES.includes(actor.emp_role))
    throw new ApiError(403, 'Only HR TL can review at this stage.');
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
        select: { id: true, team_leader_id: true, department: true, phone: true, emp_role: true },
      },
    },
  });
  if (!leave) throw new ApiError(404, 'Leave not found.');
  if (leave.status !== 'PENDING_HR') throw new ApiError(409, 'Leave is not pending HR TL review.');
  if (!canHRReviewEmployee(actor, leave.employee))
    throw new ApiError(403, 'You are not authorized to review this department’s request.');

  const updated = await db.leave_applications.update({
    where: { id },
    data: {
      hr_action: action,
      hr_note: note?.trim() || null,
      hr_reviewed_at: new Date(),
      hr_reviewed_by: actor.id,
      status: action === 'APPROVE' ? 'PENDING_ADMIN' : 'REJECTED',
    },
    select: { id: true, status: true },
  });
  return { success: true, leave: updated };
});
