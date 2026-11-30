import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { assertOrigin, ApiError, jsonBody } from '@/lib/server/api';
import { validateReportPayload, isWithin24Hours } from '@/lib/server/logout-reports';
import { MANAGER_ROLES, HR_ROLES } from '@/lib/leave-roles';
export const runtime = 'nodejs';

export const GET = leaveAuthenticated(async (_req, { params }, actor, db) => {
  const { id } = await params;
  const report = await db.daily_logout_reports.findUnique({
    where: { id },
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

  if (!report) throw new ApiError(404, 'Report not found.');

  const isOwner = report.employee_id === actor.id;
  const isPrivileged = [...MANAGER_ROLES, ...HR_ROLES].includes(actor.emp_role);
  if (!isOwner && !isPrivileged) {
    throw new ApiError(403, 'You are not authorized to view this report.');
  }

  return {
    report: {
      ...report,
      canEdit: isOwner && isWithin24Hours(report.created_at),
    },
  };
});

export const PATCH = leaveAuthenticated(async (request, { params }, actor, db) => {
  assertOrigin(request);
  const { id } = await params;
  const existing = await db.daily_logout_reports.findUnique({
    where: { id },
  });

  if (!existing) throw new ApiError(404, 'Report not found.');

  const isOwner = existing.employee_id === actor.id;
  const isManager = MANAGER_ROLES.includes(actor.emp_role);

  if (!isOwner && !isManager) {
    throw new ApiError(403, 'You are not authorized to modify this report.');
  }

  if (isOwner && !isManager && !isWithin24Hours(existing.created_at)) {
    throw new ApiError(403, 'Editing window (24 hours) has expired. This report is now locked.');
  }

  const body = await jsonBody(request);
  const reportType = body.reportType || existing.report_type;
  const metrics = validateReportPayload(reportType, body);

  const updated = await db.daily_logout_reports.update({
    where: { id },
    data: {
      metrics,
      ...(body.tlNote !== undefined ? { tl_note: String(body.tlNote).trim() } : {}),
      ...(body.tlStatus !== undefined ? { tl_status: String(body.tlStatus).trim() } : {}),
      updated_at: new Date(),
    },
  });

  return {
    success: true,
    message: 'Report updated successfully.',
    report: {
      ...updated,
      canEdit: isOwner && isWithin24Hours(updated.created_at),
    },
  };
});
