import { leaveAdminAuthenticated } from '@/lib/server/leave-auth';
import { ApiError } from '@/lib/server/api';
import { MANAGER_ROLES, HR_ROLES, TL_ROLES } from '@/lib/leave-roles';
import { buildTLEmployeeFilter } from '@/lib/server/tl-matching';
import { isWithin24Hours } from '@/lib/server/logout-reports';
export const runtime = 'nodejs';

export const GET = leaveAdminAuthenticated(async (request, _ctx, actor, db) => {
  const url = new URL(request.url);
  const department = url.searchParams.get('department');
  const team = url.searchParams.get('team');
  const reportType = url.searchParams.get('reportType');
  const fromDate = url.searchParams.get('from');
  const toDate = url.searchParams.get('to');
  const employeeId = url.searchParams.get('employeeId');

  const isManagerOrHR = MANAGER_ROLES.includes(actor.emp_role) || HR_ROLES.includes(actor.emp_role);
  const where = {};

  if (reportType) {
    where.report_type = reportType;
  }

  if (employeeId) {
    where.employee_id = employeeId;
  }

  if (fromDate || toDate) {
    where.report_date = {};
    if (fromDate) where.report_date.gte = new Date(fromDate);
    if (toDate) where.report_date.lte = new Date(toDate);
  }

  const employeeWhere = isManagerOrHR ? {} : buildTLEmployeeFilter(actor);
  if (isManagerOrHR && department) {
    employeeWhere.department = { equals: department, mode: 'insensitive' };
  }
  if (isManagerOrHR && team) {
    employeeWhere.phone = { equals: team, mode: 'insensitive' };
  }

  if (Object.keys(employeeWhere).length > 0) {
    where.employee = employeeWhere;
  }

  let rows;
  try {
    rows = await db.daily_logout_reports.findMany({
      where,
      orderBy: [{ report_date: 'desc' }, { created_at: 'desc' }],
      include: {
        employee: {
          select: {
            id: true,
            full_name: true,
            email: true,
            department: true,
            phone: true,
            emp_role: true,
          },
        },
      },
    });
  } catch (err) {
    if (err?.code === 'P2021') {
      throw new ApiError(503, 'Daily logout reports table is missing. Run the latest database migration (npx prisma migrate deploy).');
    }
    if (err?.code === 'P2022') {
      const col = err?.meta?.column ? ` (${err.meta.column})` : '';
      throw new ApiError(503, `Daily logout reports column is missing${col}. Run the latest database migration (npx prisma migrate deploy).`);
    }
    if (err?.code === 'P1010') {
      throw new ApiError(503, 'Database permission missing on daily_logout_reports. Apply the latest migration grants.');
    }
    throw err;
  }

  const reports = rows.map((r) => ({
    ...r,
    canEdit: isWithin24Hours(r.created_at),
  }));

  return { reports };
}, [...MANAGER_ROLES, ...HR_ROLES, ...TL_ROLES]);
