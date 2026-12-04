import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { assertOrigin, ApiError, jsonBody } from '@/lib/server/api';
import { getLogoutReportType, validateReportPayload, isWithin24Hours, getTodayISTDate, getTodayISTString } from '@/lib/server/logout-reports';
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
  const detectedType = getLogoutReportType(actor);
  if (!detectedType) {
    throw new ApiError(400, 'Logout report is only required for Sales & Marketing teams.');
  }

  const body = await jsonBody(request);
  const reportType = body.reportType || detectedType;
  const metrics = validateReportPayload(reportType, body);

  const todayDate = getTodayISTDate();
  const todayStr = getTodayISTString();
  const startOfDay = new Date(`${todayStr}T00:00:00.000Z`);
  const endOfDay = new Date(`${todayStr}T23:59:59.999Z`);

  const existing = await db.daily_logout_reports.findFirst({
    where: {
      employee_id: actor.id,
      report_date: todayDate,
    },
  });

  let reportResult;
  try {
    if (existing) {
      if (!isWithin24Hours(existing.created_at)) {
        throw new ApiError(403, 'Your 24-hour edit window for today’s logout report has expired.');
      }

      const updated = await db.daily_logout_reports.update({
        where: { id: existing.id },
        data: {
          report_type: reportType,
          metrics,
          confirmation: true,
          updated_at: new Date(),
        },
      });

      reportResult = {
        success: true,
        message: 'Daily logout report updated successfully.',
        report: { ...updated, canEdit: true },
      };
    } else {
      const created = await db.daily_logout_reports.create({
        data: {
          employee_id: actor.id,
          report_type: reportType,
          report_date: todayDate,
          metrics,
          confirmation: true,
        },
      });

      reportResult = {
        success: true,
        message: 'Daily logout report submitted successfully.',
        report: { ...created, canEdit: true },
      };
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err?.code === 'P2002') {
      const raced = await db.daily_logout_reports.findFirst({
        where: { employee_id: actor.id, report_date: todayDate },
      });
      if (raced && isWithin24Hours(raced.created_at)) {
        const updated = await db.daily_logout_reports.update({
          where: { id: raced.id },
          data: { report_type: reportType, metrics, confirmation: true, updated_at: new Date() },
        });
        reportResult = {
          success: true,
          message: 'Daily logout report updated successfully.',
          report: { ...updated, canEdit: true },
        };
      } else {
        throw new ApiError(409, 'Today’s logout report already exists.');
      }
    } else if (err?.code === 'P2021' || err?.code === 'P2022') {
      throw new ApiError(503, 'Daily logout reports table schema is out of date. Run prisma migrate deploy.');
    } else {
      throw err;
    }
  }

  // Auto-record shift_out on today's attendance record
  try {
    const todayAtt = await db.employee_attendance.findFirst({
      where: {
        employee_id: actor.id,
        OR: [
          { att_date: todayDate },
          { att_date: { gte: startOfDay, lte: endOfDay } },
        ],
      },
    });
    const nowISTTime = formatCurrentISTTime();

    if (todayAtt && !todayAtt.shift_out) {
      await db.employee_attendance.update({
        where: { id: todayAtt.id },
        data: { shift_out: nowISTTime, updated_at: new Date() },
      });
    } else if (!todayAtt) {
      await db.employee_attendance.create({
        data: {
          employee_id: actor.id,
          att_date: todayDate,
          shift: 'GENERAL',
          shift_in: nowISTTime,
          shift_out: nowISTTime,
          att_status: 'PRESENT',
          reason: 'Daily Logout Attendance',
          status: initialEmployeeRequestStatus(actor),
          created_at: new Date(),
          updated_at: new Date(),
        },
      });
    }
  } catch (attErr) {
    console.error('Failed to auto-update attendance on logout report:', attErr);
  }

  return reportResult;
});
