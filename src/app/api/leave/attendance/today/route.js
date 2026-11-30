import { leaveAuthenticated } from '@/lib/server/leave-auth';
import { getTodayISTDate, getTodayISTString } from '@/lib/server/logout-reports';
export const runtime = 'nodejs';

export const GET = leaveAuthenticated(async (_req, _ctx, actor, db) => {
  const todayDate = getTodayISTDate();
  const todayStr = getTodayISTString();
  const startOfDay = new Date(`${todayStr}T00:00:00.000Z`);
  const endOfDay = new Date(`${todayStr}T23:59:59.999Z`);

  const record = await db.employee_attendance.findFirst({
    where: {
      employee_id: actor.id,
      OR: [
        { att_date: todayDate },
        { att_date: { gte: startOfDay, lte: endOfDay } },
      ],
    },
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      att_date: true,
      shift: true,
      shift_in: true,
      shift_out: true,
      att_status: true,
      status: true,
      reason: true,
      created_at: true,
      updated_at: true,
    },
  });

  const hasCheckedIn = Boolean(record && record.shift_in);
  const hasCheckedOut = Boolean(record && record.shift_out);

  return {
    today: todayStr,
    hasCheckedIn,
    hasCheckedOut,
    record: record ? {
      ...record,
      att_date: record.att_date ? record.att_date.toISOString().slice(0, 10) : todayStr,
    } : null,
  };
});
