import { authenticated } from '@/lib/server/auth';
import { requireCourse } from '@/lib/server/data-access';
import { ApiError, jsonBody, roleAllowed, text, choice, uuid } from '@/lib/server/api';
export const runtime = 'nodejs';
export const GET = authenticated(async (_request, context, actor, db) => ({
  course: await requireCourse(db, actor, uuid((await context.params).id)),
}));
export const PATCH = authenticated(async (request, context, actor, db) => {
  roleAllowed(actor, ['ADMIN']);
  const id = uuid((await context.params).id);
  await requireCourse(db, actor, id);
  const body = await jsonBody(request),
    data = { updated_at: new Date() };
  if ('title' in body) data.title = text(body.title);
  if ('description' in body) data.description = body.description ? text(body.description, 20000, false) : null;
  if ('category' in body) data.category = body.category ? text(body.category, 150, false) : null;
  if ('level' in body) data.level = body.level ? text(body.level, 50, false) : null;
  if ('durationHours' in body) {
    data.duration_hours =
      body.durationHours !== '' && body.durationHours !== null
        ? Math.max(0, Math.min(10000, Math.round(Number(body.durationHours) || 0)))
        : 0;
  }
  if ('thumbnail' in body) {
    const raw = typeof body.thumbnail === 'string' ? body.thumbnail.trim() : '';
    if (!raw) {
      data.thumbnail = null;
    } else {
      try {
        const parsed = new URL(raw, request.url);
        const isHttps = parsed.protocol === 'https:';
        const isStorage =
          parsed.pathname === '/api/storage/object' &&
          parsed.searchParams.has('key') &&
          parsed.searchParams.has('signature');
        if (!isHttps && !isStorage) throw new Error();
        data.thumbnail = raw;
      } catch {
        throw new ApiError(400, 'Use a valid course thumbnail image.');
      }
    }
  }
  if ('status' in body) data.status = choice(body.status, ['DRAFT', 'PUBLISHED', 'ARCHIVED']);
  return { course: await db.courses.update({ where: { id }, data }) };
});
