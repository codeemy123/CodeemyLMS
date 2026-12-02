import { NextResponse } from 'next/server';
import { getPrisma } from '@/lib/prisma';
import { requireLeaveActor, requireLeaveOrLmsAdmin } from '@/lib/server/leave-auth';
import { assertOrigin, ApiError, jsonBody } from '@/lib/server/api';
import { validateReportPayload, isWithin24Hours } from '@/lib/server/logout-reports';
import { ALL_VALID_LEAVE_ROLES, MANAGER_ROLES, HR_ROLES } from '@/lib/leave-roles';
export const runtime = 'nodejs';

async function resolveActor(request) {
  try {
    return await requireLeaveActor(request);
  } catch {
    return await requireLeaveOrLmsAdmin(request, ALL_VALID_LEAVE_ROLES);
  }
}

export async function GET(request, { params }) {
  try {
    const actor = await resolveActor(request);
    const db = getPrisma();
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

    return NextResponse.json(
      {
        report: {
          ...report,
          canEdit: isOwner && isWithin24Hours(report.created_at),
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error.status ? error.message : 'Request failed.' },
      { status: error.status || 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

export async function PATCH(request, { params }) {
  try {
    assertOrigin(request);
    const actor = await resolveActor(request);
    const db = getPrisma();
    const { id } = await params;
    const existing = await db.daily_logout_reports.findUnique({ where: { id } });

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

    return NextResponse.json(
      {
        success: true,
        message: 'Report updated successfully.',
        report: {
          ...updated,
          canEdit: isOwner && isWithin24Hours(updated.created_at),
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error.status ? error.message : 'Request failed.' },
      { status: error.status || 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

export async function DELETE(request, { params }) {
  try {
    assertOrigin(request);
    const actor = await resolveActor(request);
    if (!MANAGER_ROLES.includes(actor.emp_role)) {
      throw new ApiError(403, 'Only Admin / Management can delete logout reports.');
    }
    const db = getPrisma();
    const { id } = await params;
    const existing = await db.daily_logout_reports.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new ApiError(404, 'Report not found.');
    await db.daily_logout_reports.delete({ where: { id } });
    return NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json(
      { error: error.status ? error.message : 'Request failed.' },
      { status: error.status || 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
