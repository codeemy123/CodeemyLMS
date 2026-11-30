import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { assertOrigin, ApiError, jsonBody } from '@/lib/server/api';
import { getTodayISTDate, getTodayISTString, getLogoutReportType } from '@/lib/server/logout-reports';
import { initialEmployeeRequestStatus } from '@/lib/server/leave-workflow';
export const runtime = 'nodejs';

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
  const body = await jsonBody(request).catch(() => ({}));
  const todayDate = getTodayISTDate();
  const todayStr = getTodayISTString();
  const startOfDay = new Date(`${todayStr}T00:00:00.000Z`);
  const endOfDay = new Date(`${todayStr}T23:59:59.999Z`);

  // If actor is in Sales or Marketing, verify mandatory Daily Logout Report was submitted
  const reportType = getLogoutReportType(actor);
  if (reportType) {
    const report = await db.daily_logout_reports.findFirst({
      where: {
        employee_id: actor.id,
        report_date: todayDate,
      },
    });
    if (!report) {
      throw new ApiError(403, 'Mandatory Daily Logout Report must be submitted before checking out.');
    }
  }

  // Find today's attendance record
  const existing = await db.employee_attendance.findFirst({
    where: {
      employee_id: actor.id,
      OR: [
        { att_date: todayDate },
        { att_date: { gte: startOfDay, lte: endOfDay } },
      ],
    },
    orderBy: { created_at: 'desc' },
  });

  const currentISTTime = formatCurrentISTTime();
  const shift_out = body.shift_out || currentISTTime;

  let record;
  if (!existing) {
    // If no record existed yet today, create one with shift_in & shift_out
    record = await db.employee_attendance.create({
      data: {
        employee_id: actor.id,
        att_date: todayDate,
        shift: 'GENERAL',
        shift_in: body.shift_in || currentISTTime,
        shift_out: shift_out,
        att_status: 'PRESENT',
        reason: 'Office Attendance',
        status: initialEmployeeRequestStatus(actor),
        created_at: new Date(),
        updated_at: new Date(),
      },
      select: { id: true, status: true, att_date: true, shift_in: true, shift_out: true },
    });
  } else {
    record = await db.employee_attendance.update({
      where: { id: existing.id },
      data: {
        shift_out: shift_out,
        updated_at: new Date(),
      },
      select: { id: true, status: true, att_date: true, shift_in: true, shift_out: true },
    });
  }

  return { success: true, message: 'Checked out successfully.', record };
});
