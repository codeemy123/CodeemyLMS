// POST /api/leave/attendance/apply — Employee applies for attendance regularization / check-in
import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { assertOrigin, ApiError, jsonBody } from '@/lib/server/api';
import { initialEmployeeRequestStatus, resolveEmployeeInitialStatus } from '@/lib/server/leave-workflow';
import { getTodayISTDate, getTodayISTString } from '@/lib/server/logout-reports';
export const runtime = 'nodejs';

const VALID_ATT_STATUS = ['PRESENT', 'HALF_DAY', 'ABSENT', 'WEEK_OFF'];
const VALID_SHIFTS = ['GENERAL', 'MORNING', 'EVENING', 'NIGHT'];

function formatCurrentISTTime() {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date());
}

export const POST = leaveAuthenticated(async (request, _ctx, actor, db) => {
  assertOrigin(request);
  // Company Wi-Fi restriction removed per user request: check-in is allowed from all mobile data & Wi-Fi networks
  const body = await jsonBody(request);
  const {
    att_date, week_off, shift,
    shift_in, shift_out,
    request_in, request_out,
    att_status, reason,
  } = body;

  if (!att_date) throw new ApiError(400, 'Attendance date is required.');
  const date = new Date(att_date);
  if (isNaN(date.getTime())) throw new ApiError(400, 'Invalid attendance date.');
  if (att_status && !VALID_ATT_STATUS.includes(att_status))
    throw new ApiError(400, 'Invalid attendance status.');

  const todayIST = getTodayISTDate();
  const todayStr = getTodayISTString();
  const dateStr = typeof att_date === 'string' ? att_date.slice(0, 10) : '';
  const isToday = dateStr === todayStr || (
    date.getUTCDate() === todayIST.getUTCDate() &&
    date.getUTCMonth() === todayIST.getUTCMonth() &&
    date.getUTCFullYear() === todayIST.getUTCFullYear()
  );

  // Employee / intern attendance enters TL review (PENDING_TL) when a TL exists, or PENDING_HR if no TL is assigned.
  // TL / HR attendances enter Admin review (PENDING_ADMIN).
  const approvalStatus = await resolveEmployeeInitialStatus(db, actor, initialEmployeeRequestStatus(actor));

  // Upsert by [employee_id, att_date]
  const existing = await db.employee_attendance.findFirst({
    where: { employee_id: actor.id, att_date: date },
  });

  const nowTime = formatCurrentISTTime();

  const data = {
    employee_id: actor.id,
    att_date: date,
    week_off: week_off === true || week_off === 'Yes',
    shift: shift || (existing ? existing.shift : 'GENERAL'),
    shift_in: existing?.shift_in || nowTime,
    shift_out: existing?.shift_out || null,
    request_in: request_in || (existing ? existing.request_in : null),
    request_out: request_out || (existing ? existing.request_out : null),
    att_status: att_status || (existing ? existing.att_status : 'PRESENT'),
    reason: (reason && reason.trim()) || (existing ? existing.reason : 'Office Check-In'),
    status: existing && existing.status === 'APPROVED' ? 'APPROVED' : approvalStatus,
    updated_at: new Date(),
  };

  let record;
  if (existing) {
    record = await db.employee_attendance.update({
      where: { id: existing.id },
      data,
      select: { id: true, status: true, att_date: true, shift_in: true, shift_out: true },
    });
  } else {
    record = await db.employee_attendance.create({
      data: { ...data, created_at: new Date() },
      select: { id: true, status: true, att_date: true, shift_in: true, shift_out: true },
    });
  }
  return { success: true, record };
});
