import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { assertOrigin, ApiError, jsonBody } from '@/lib/server/api';
import { getLogoutReportType, validateReportPayload, isWithin24Hours, getTodayISTDate } from '@/lib/server/logout-reports';
export const runtime = 'nodejs';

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

  const existing = await db.daily_logout_reports.findFirst({
    where: {
      employee_id: actor.id,
      report_date: todayDate,
    },
  });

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

    return {
      success: true,
      message: 'Daily logout report updated successfully.',
      report: { ...updated, canEdit: true },
    };
  }

  const report = await db.daily_logout_reports.create({
    data: {
      employee_id: actor.id,
      report_type: reportType,
      report_date: todayDate,
      metrics,
      confirmation: true,
    },
  });

  return {
    success: true,
    message: 'Daily logout report submitted successfully.',
    report: { ...report, canEdit: true },
  };
});
