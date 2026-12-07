import { authenticated } from '@/lib/server/auth';
import { courseScope } from '@/lib/server/data-access';
import { jsonBody, roleAllowed, text, choice, uuid, ApiError } from '@/lib/server/api';
export const runtime = 'nodejs';
export const GET = authenticated(async (_request, _context, actor, db) => {
  const courses = await db.courses.findMany({
    where: courseScope(actor),
    orderBy: { created_at: 'desc' },
    include: {
      users: { select: { id: true, full_name: true } },
      batches: {
        where:
          actor.role === 'ADMIN'
            ? {}
            : actor.role === 'MENTOR'
              ? { mentor_id: actor.id }
              : { batch_members: { some: { student_id: actor.id } } },
        select: {
          id: true,
          name: true,
          _count: { select: { batch_members: true } },
        },
      },
      _count: {
        select: {
          assessments: actor.role === 'STUDENT' ? { where: { status: 'PUBLISHED' } } : true,
          resources: { where: { NOT: { resource_type: 'CAREER' } } },
        },
      },
      course_modules: {
        include: {
          lessons: {
            where: actor.role === 'STUDENT' ? { is_published: true } : {},
            select: { id: true, title: true, is_published: true, sort_order: true },
          },
        },
        orderBy: { sort_order: 'asc' },
      },
    },
  });
  return {
    courses: courses.map(({ _count, ...course }) => ({
      ...course,
      activeBatchCount: course.batches?.length || 0,
      studentCount: (course.batches || []).reduce((sum, b) => sum + (b._count?.batch_members || 0), 0),
      quizCount: _count?.assessments || 0,
      materialCount: _count?.resources || 0,
    })),
  };
});
export const POST = authenticated(async (request, _context, actor, db) => {
  roleAllowed(actor, ['ADMIN']);
  const body = await jsonBody(request);
  const title = text(body.title),
    slug = text(
      body.slug ||
        title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
    );
  const mentorId = body.mentorId ? uuid(body.mentorId) : null;
  if (
    mentorId &&
    !(await db.users.findFirst({ where: { id: mentorId, role: 'MENTOR', status: 'ACTIVE' } }))
  )
    throw new ApiError(400, 'Select an active mentor.');

  const thumbnailRaw = typeof body.thumbnail === 'string' ? body.thumbnail.trim() : '';
  let thumbnail = null;
  if (thumbnailRaw) {
    try {
      const parsed = new URL(thumbnailRaw, request.url);
      const isHttps = parsed.protocol === 'https:';
      const isStorage =
        parsed.pathname === '/api/storage/object' &&
        parsed.searchParams.has('key') &&
        parsed.searchParams.has('signature');
      if (!isHttps && !isStorage) throw new Error();
      thumbnail = thumbnailRaw;
    } catch {
      throw new ApiError(400, 'Use a valid course thumbnail image.');
    }
  }

  const level = body.level ? text(body.level, 50, false) : null;
  const durationHours =
    body.durationHours !== undefined && body.durationHours !== ''
      ? Math.max(0, Math.min(10000, Math.round(Number(body.durationHours) || 0)))
      : 0;

  return {
    course: await db.courses.create({
      data: {
        title,
        slug,
        description: body.description === undefined ? null : text(body.description, 20000, false),
        category: body.category === undefined ? null : text(body.category, 150, false),
        thumbnail,
        level,
        duration_hours: durationHours,
        status: choice(body.status || 'PUBLISHED', ['DRAFT', 'PUBLISHED', 'ARCHIVED']),
        mentor_id: mentorId,
      },
    }),
  };
});
