// POST /api/leave/attendance/[id]/action — TL/HR/Admin approves or rejects attendance request
import { NextResponse } from 'next/server';
import { getPrisma } from '@/lib/prisma';
import { requireLeaveOrLmsAdmin } from '@/lib/server/leave-auth';
import { assertOrigin, ApiError, jsonBody } from '@/lib/server/api';
import { ALL_VALID_LEAVE_ROLES, TL_ROLES, HR_ROLES, MANAGER_ROLES } from '@/lib/leave-roles';
import { canTLReviewEmployee } from '@/lib/server/tl-matching';
export const runtime = 'nodejs';

export async function POST(request, context) {
  try {
    assertOrigin(request);
    let actor = await requireLeaveOrLmsAdmin(request, ALL_VALID_LEAVE_ROLES);
    const { id } = await context.params;
    if (!id) throw new ApiError(400, 'Missing ID.');

    const body = await jsonBody(request);
    const { action, note, att_status } = body;
    if (!['APPROVE', 'REJECT'].includes(action)) throw new ApiError(400, 'Action must be APPROVE or REJECT.');
    const VALID_ATT_STATUS = ['PRESENT', 'HALF_DAY', 'ABSENT', 'WEEK_OFF'];
    if (att_status !== undefined && att_status !== null && !VALID_ATT_STATUS.includes(att_status)) {
      throw new ApiError(400, 'Invalid attendance status.');
    }

    const db = getPrisma();
    const record = await db.employee_attendance.findUnique({
      where: { id },
      include: {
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
    if (!record) throw new ApiError(404, 'Attendance record not found.');

    // If browser has both an employee/TL/HR leave cookie and an LMS Admin session,
    // allow LMS Admin to take over when the leave actor is not a manager for this stage.
    if (!MANAGER_ROLES.includes(actor.emp_role)) {
      const canActAsNonManager =
        (record.status === 'PENDING_TL' &&
          (TL_ROLES.includes(actor.emp_role) || HR_ROLES.includes(actor.emp_role)) &&
          canTLReviewEmployee(actor, record.employee)) ||
        (record.status === 'PENDING_HR' && HR_ROLES.includes(actor.emp_role));
      if (!canActAsNonManager) {
        try {
          actor = await requireLeaveOrLmsAdmin(request, MANAGER_ROLES);
        } catch {
          // Keep original actor to return the standard 403 below
        }
      }
    }

    const isTL = TL_ROLES.includes(actor.emp_role);
    const isHR = HR_ROLES.includes(actor.emp_role);
    const isManager = MANAGER_ROLES.includes(actor.emp_role);

    let updateData;
    if (isManager && ['PENDING_TL', 'PENDING_HR', 'PENDING_ADMIN'].includes(record.status)) {
      updateData = {
        admin_action: action,
        admin_note: note?.trim() || null,
        admin_reviewed_at: new Date(),
        admin_reviewed_by: actor.id,
        ...(action === 'REJECT' ? { att_status: 'ABSENT' } : att_status ? { att_status } : {}),
        status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        updated_at: new Date(),
      };
    } else if (record.status === 'PENDING_TL' && (isTL || isHR)) {
      if (!canTLReviewEmployee(actor, record.employee)) {
        throw new ApiError(403, 'You are not authorized to review this employee’s request.');
      }
      updateData = {
        tl_action: action,
        tl_note: note?.trim() || null,
        tl_reviewed_at: new Date(),
        tl_reviewed_by: actor.id,
        att_status: action === 'REJECT' ? 'ABSENT' : att_status || record.att_status,
        status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        updated_at: new Date(),
      };
    } else if (record.status === 'PENDING_HR' && isHR) {
      updateData = {
        hr_action: action,
        hr_note: note?.trim() || null,
        hr_reviewed_at: new Date(),
        hr_reviewed_by: actor.id,
        ...(action === 'REJECT' ? { att_status: 'ABSENT' } : att_status ? { att_status } : {}),
        status: action === 'APPROVE' ? 'PENDING_ADMIN' : 'REJECTED',
        updated_at: new Date(),
      };
    } else {
      throw new ApiError(403, 'You cannot act on this request at this stage.');
    }

    const updated = await db.employee_attendance.update({
      where: { id },
      data: updateData,
      select: { id: true, status: true, att_date: true, updated_at: true },
    });
    return NextResponse.json({ success: true, record: updated }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = error.status || 500;
    const message = error.status ? error.message : 'Request failed.';
    return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}
