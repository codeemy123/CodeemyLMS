import { authenticated } from '@/lib/server/auth';
import { jsonBody, text, uuid, roleAllowed, ApiError } from '@/lib/server/api';
export const runtime = 'nodejs';
export const GET = authenticated(async (_request, _context, actor, db) => ({
  batches: await db.batches.findMany({
    where:
      actor.role === 'ADMIN'
        ? {}
        : actor.role === 'MENTOR'
          ? { mentor_id: actor.id }
          : { batch_members: { some: { student_id: actor.id } } },
    include: {
      courses: { select: { id: true, title: true } },
      users: { select: { id: true, full_name: true } },
      batch_members: {
        where: actor.role === 'STUDENT' ? { student_id: actor.id } : {},
        include: { users: { select: { id: true, full_name: true } } },
      },
    },
    orderBy: { name: 'asc' },
  }),
}));
export const POST = authenticated(async (request, _context, actor, db) => {
  roleAllowed(actor, ['ADMIN']);
  const body = await jsonBody(request);
  const courseId = uuid(body.courseId),
    mentorId = uuid(body.mentorId);
  if (
    !(await db.courses.findUnique({ where: { id: courseId } })) ||
    !(await db.users.findFirst({ where: { id: mentorId, role: 'MENTOR', status: 'ACTIVE' } }))
  )
    throw new ApiError(400, 'Select a valid course and active mentor.');
  if (!Array.isArray(body.studentIds) || body.studentIds.length > 2000)
    throw new ApiError(400, 'Select students.');
  const studentIds = [...new Set(body.studentIds.map(uuid))];
  if (
    (await db.users.count({
      where: { id: { in: studentIds }, role: 'STUDENT', status: 'ACTIVE' },
    })) !== studentIds.length
  )
    throw new ApiError(400, 'Select active students.');
  const batch = await db.$transaction(async (tx) => {
    const created = await tx.batches.create({
      data: {
        name: text(body.name, 150),
        course_id: courseId,
        mentor_id: mentorId,
        batch_members: { create: studentIds.map((student_id) => ({ student_id })) },
      },
    });
    for (const studentId of studentIds) {
      await tx.enrollments.upsert({
        where: { student_id_course_id: { student_id: studentId, course_id: courseId } },
        create: { student_id: studentId, course_id: courseId, status: 'ACTIVE' },
        update: { status: 'ACTIVE' },
      });
    }
    return created;
  });
  return { batch };
});

export const PATCH = authenticated(async (request, _context, actor, db) => {
  roleAllowed(actor, ['ADMIN']);
  const body = await jsonBody(request);
  const batchId = uuid(body.batchId);
  const batch = await db.batches.findUnique({ where: { id: batchId } });
  if (!batch) throw new ApiError(404, 'Batch not found.');

  // Full batch update (name / courseId / mentorId / studentIds)
  if (body.name !== undefined || body.courseId !== undefined || Array.isArray(body.studentIds)) {
    const nextName = body.name !== undefined ? text(body.name, 150) : batch.name;
    const nextCourseId = body.courseId !== undefined ? uuid(body.courseId) : batch.course_id;
    const nextMentorId = body.mentorId !== undefined ? uuid(body.mentorId) : batch.mentor_id;

    if (nextCourseId && !(await db.courses.findUnique({ where: { id: nextCourseId } }))) {
      throw new ApiError(400, 'Select a valid course.');
    }
    if (
      nextMentorId &&
      !(await db.users.findFirst({ where: { id: nextMentorId, role: 'MENTOR', status: 'ACTIVE' } }))
    ) {
      throw new ApiError(400, 'Select an active mentor.');
    }

    let nextStudentIds = null;
    if (Array.isArray(body.studentIds)) {
      if (body.studentIds.length > 2000) throw new ApiError(400, 'Too many students selected.');
      nextStudentIds = [...new Set(body.studentIds.map(uuid))];
      if (
        nextStudentIds.length > 0 &&
        (await db.users.count({
          where: { id: { in: nextStudentIds }, role: 'STUDENT', status: 'ACTIVE' },
        })) !== nextStudentIds.length
      ) {
        throw new ApiError(400, 'Select active students only.');
      }
    }

    const updated = await db.$transaction(async (tx) => {
      const u = await tx.batches.update({
        where: { id: batchId },
        data: {
          name: nextName,
          course_id: nextCourseId,
          mentor_id: nextMentorId,
          updated_at: new Date(),
        },
        select: { id: true, name: true, course_id: true, mentor_id: true },
      });

      if (nextStudentIds !== null) {
        await tx.batch_members.deleteMany({
          where: {
            batch_id: batchId,
            ...(nextStudentIds.length > 0 ? { student_id: { notIn: nextStudentIds } } : {}),
          },
        });
        for (const studentId of nextStudentIds) {
          await tx.batch_members.upsert({
            where: { batch_id_student_id: { batch_id: batchId, student_id: studentId } },
            create: { batch_id: batchId, student_id: studentId },
            update: {},
          });
          if (nextCourseId) {
            await tx.enrollments.upsert({
              where: { student_id_course_id: { student_id: studentId, course_id: nextCourseId } },
              create: { student_id: studentId, course_id: nextCourseId, status: 'ACTIVE' },
              update: { status: 'ACTIVE' },
            });
          }
        }
      } else if (nextCourseId && nextCourseId !== batch.course_id) {
        const members = await tx.batch_members.findMany({
          where: { batch_id: batchId },
          select: { student_id: true },
        });
        for (const m of members) {
          await tx.enrollments.upsert({
            where: { student_id_course_id: { student_id: m.student_id, course_id: nextCourseId } },
            create: { student_id: m.student_id, course_id: nextCourseId, status: 'ACTIVE' },
            update: { status: 'ACTIVE' },
          });
        }
      }

      return u;
    });

    return { mapped: true, batch: updated };
  }

  if (body.action === 'remove') {
    if (body.unassignMentor || body.mentorId) {
      const updated = await db.batches.update({
        where: { id: batchId },
        data: { mentor_id: null, updated_at: new Date() },
        select: { id: true, name: true, mentor_id: true },
      });
      return { removed: true, batch: updated };
    }
    if (body.studentId) {
      const studentId = uuid(body.studentId);
      await db.$transaction(async (tx) => {
        await tx.batch_members.deleteMany({
          where: { batch_id: batchId, student_id: studentId },
        });
        if (batch.course_id) {
          const remainingInCourse = await tx.batch_members.count({
            where: {
              student_id: studentId,
              batches: { course_id: batch.course_id },
            },
          });
          if (remainingInCourse === 0) {
            await tx.enrollments.deleteMany({
              where: { student_id: studentId, course_id: batch.course_id },
            });
          }
        }
      });
      return { removed: true, batchId, studentId };
    }
    throw new ApiError(400, 'Specify studentId or unassignMentor to remove.');
  }

  const replaceExisting = body.replaceExisting === true;

  if (body.mentorId) {
    const mentorId = uuid(body.mentorId);
    const mentor = await db.users.findFirst({ where: { id: mentorId, role: 'MENTOR' } });
    if (!mentor) throw new ApiError(400, 'Select a valid teacher.');
    const updated = await db.$transaction(async (tx) => {
      if (replaceExisting) {
        await tx.batches.updateMany({
          where: { mentor_id: mentorId, id: { not: batchId } },
          data: { mentor_id: null, updated_at: new Date() },
        });
      }
      return tx.batches.update({
        where: { id: batchId },
        data: { mentor_id: mentorId, updated_at: new Date() },
        select: { id: true, name: true, mentor_id: true },
      });
    });
    return { mapped: true, replaced: replaceExisting, batch: updated };
  }

  if (body.studentId) {
    const studentId = uuid(body.studentId);
    const student = await db.users.findFirst({ where: { id: studentId, role: 'STUDENT' } });
    if (!student) throw new ApiError(400, 'Select a valid student.');
    await db.$transaction(async (tx) => {
      if (replaceExisting) {
        const previousMemberships = await tx.batch_members.findMany({
          where: { student_id: studentId, batch_id: { not: batchId } },
          select: {
            batch_id: true,
            batches: { select: { course_id: true } },
          },
        });
        if (previousMemberships.length > 0) {
          await tx.batch_members.deleteMany({
            where: { student_id: studentId, batch_id: { not: batchId } },
          });
          const oldCourseIds = Array.from(
            new Set(
              previousMemberships
                .map((m) => m.batches?.course_id)
                .filter((cid) => cid && cid !== batch.course_id),
            ),
          );
          if (oldCourseIds.length > 0) {
            await tx.enrollments.deleteMany({
              where: { student_id: studentId, course_id: { in: oldCourseIds } },
            });
          }
        }
      }
      await tx.batch_members.upsert({
        where: { batch_id_student_id: { batch_id: batchId, student_id: studentId } },
        create: { batch_id: batchId, student_id: studentId },
        update: {},
      });
      if (batch.course_id) {
        await tx.enrollments.upsert({
          where: { student_id_course_id: { student_id: studentId, course_id: batch.course_id } },
          create: { student_id: studentId, course_id: batch.course_id, status: 'ACTIVE' },
          update: { status: 'ACTIVE' },
        });
      }
    });
    return { mapped: true, replaced: replaceExisting, batchId, studentId };
  }

  throw new ApiError(400, 'Specify mentorId or studentId to map.');
});
