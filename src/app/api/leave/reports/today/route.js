import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { getLogoutReportType, isWithin24Hours, getTodayISTDate } from '@/lib/server/logout-reports';
export const runtime = 'nodejs';

export const GET = leaveAuthenticated(async (_req, _ctx, actor, db) => {
  const reportType = getLogoutReportType(actor);
  if (!reportType) {
    return { required: false, reportType: null, submitted: false, report: null, canEdit: false };
  }

  // Today in Indian Standard Time (IST)
  const todayDate = getTodayISTDate();

  const report = await db.daily_logout_reports.findFirst({
    where: {
      employee_id: actor.id,
      report_date: todayDate,
    },
    orderBy: { created_at: 'desc' },
  });

  return {
    required: true,
    reportType,
    submitted: Boolean(report),
    report: report ? {
      ...report,
      canEdit: isWithin24Hours(report.created_at),
    } : null,
    canEdit: report ? isWithin24Hours(report.created_at) : false,
  };
});
