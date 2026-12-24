// GET /api/leave/attendance/overview?date=YYYY-MM-DD — Admin/HR/TL daily attendance overview
import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { ApiError } from '@/lib/server/api';
import { MANAGER_ROLES, HR_ROLES, TL_ROLES } from '@/lib/leave-roles';
import { buildTLEmployeeFilter } from '@/lib/server/tl-matching';
import { getTodayISTString } from '@/lib/server/logout-reports';
export const runtime = 'nodejs';

export const GET = leaveAuthenticated(async (request, _ctx, actor, db) => {
  const isManagerOrHR = MANAGER_ROLES.includes(actor.emp_role) || HR_ROLES.includes(actor.emp_role);
  const isTL = TL_ROLES.includes(actor.emp_role);
  if (!isManagerOrHR && !isTL) {
    throw new ApiError(403, 'Attendance overview access required.');
  }

  const url = new URL(request.url);
  const dateParam = url.searchParams.get('date') || getTodayISTString();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    throw new ApiError(400, 'Invalid date format. Use YYYY-MM-DD.');
  }

  const dayStart = new Date(`${dateParam}T00:00:00.000Z`);
  const dayEnd = new Date(`${dateParam}T23:59:59.999Z`);
  if (Number.isNaN(dayStart.getTime())) {
    throw new ApiError(400, 'Invalid date.');
  }

  const empWhere = isManagerOrHR
    ? { status: 'ACTIVE' }
    : { status: 'ACTIVE', ...buildTLEmployeeFilter(actor) };

  const [employees, attendances, permissions, leaves] = await Promise.all([
    db.employees.findMany({
      where: empWhere,
      orderBy: [{ full_name: 'asc' }],
      select: {
        id: true,
        full_name: true,
        email: true,
        emp_role: true,
        department: true,
        phone: true,
        team_leader: { select: { full_name: true } },
      },
    }),
    db.employee_attendance.findMany({
      where: { att_date: { gte: dayStart, lte: dayEnd } },
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        employee_id: true,
        att_date: true,
        att_status: true,
        week_off: true,
        shift: true,
        shift_in: true,
        shift_out: true,
        status: true,
        reason: true,
      },
    }),
    db.permission_od_requests.findMany({
      where: {
        from_date: { lte: dayEnd },
        to_date: { gte: dayStart },
        status: { not: 'REJECTED' },
      },
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        employee_id: true,
        od_type: true,
        day_type: true,
        session_type: true,
        from_time: true,
        to_time: true,
        status: true,
        reason: true,
      },
    }),
    db.leave_applications.findMany({
      where: {
        from_date: { lte: dayEnd },
        to_date: { gte: dayStart },
        status: { not: 'REJECTED' },
      },
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        employee_id: true,
        leave_type: true,
        status: true,
        subject: true,
      },
    }),
  ]);

  const attByEmp = new Map();
  for (const a of attendances) {
    if (!attByEmp.has(a.employee_id)) attByEmp.set(a.employee_id, a);
  }

  const permByEmp = new Map();
  for (const p of permissions) {
    if (!permByEmp.has(p.employee_id)) permByEmp.set(p.employee_id, []);
    permByEmp.get(p.employee_id).push(p);
  }

  const leaveByEmp = new Map();
  for (const l of leaves) {
    if (!leaveByEmp.has(l.employee_id)) leaveByEmp.set(l.employee_id, l);
  }

  const summary = {
    total: employees.length,
    present: 0,
    half_day: 0,
    absent: 0,
    week_off: 0,
    on_leave: 0,
    permission: 0,
    od: 0,
  };

  const rows = employees.map((emp) => {
    const att = attByEmp.get(emp.id) || null;
    const empPerms = permByEmp.get(emp.id) || [];
    const empLeave = leaveByEmp.get(emp.id) || null;

    let effective_status = 'ABSENT';
    if (att) {
      if (att.status === 'REJECTED') {
        effective_status = 'ABSENT';
      } else if (att.week_off || att.att_status === 'WEEK_OFF') {
        effective_status = 'WEEK_OFF';
      } else {
        effective_status = att.att_status || 'PRESENT';
      }
    } else if (empLeave) {
      effective_status = 'ON_LEAVE';
    }

    if (effective_status === 'PRESENT') summary.present += 1;
    else if (effective_status === 'HALF_DAY') summary.half_day += 1;
    else if (effective_status === 'WEEK_OFF') summary.week_off += 1;
    else if (effective_status === 'ON_LEAVE') summary.on_leave += 1;
    else summary.absent += 1;

    const has_permission = empPerms.some((p) => p.od_type === 'PERMISSION');
    const has_od = empPerms.some((p) => p.od_type === 'ON_DUTY');
    if (has_permission) summary.permission += 1;
    if (has_od) summary.od += 1;

    return {
      employee: {
        id: emp.id,
        full_name: emp.full_name,
        email: emp.email,
        emp_role: emp.emp_role,
        department: emp.department || '—',
        team_name: emp.phone || '—',
        team_leader: emp.team_leader?.full_name || '—',
      },
      effective_status,
      has_permission,
      has_od,
      attendance: att,
      permissions: empPerms,
      leave: empLeave,
    };
  });

  return { date: dateParam, summary, employees: rows };
});
