import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { isWithin24Hours } from '@/lib/server/logout-reports';
export const runtime = 'nodejs';

export const GET = leaveAuthenticated(async (_req, _ctx, actor, db) => {
  const rows = await db.daily_logout_reports.findMany({
    where: { employee_id: actor.id },
    orderBy: { report_date: 'desc' },
  });

  const reports = rows.map((r) => ({
    ...r,
    canEdit: isWithin24Hours(r.created_at),
  }));

  return { reports };
});
