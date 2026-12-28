import { authenticated } from '@/lib/server/auth';
import { courseScope } from '@/lib/server/data-access';
import { ApiError, choice, jsonBody, roleAllowed, text, uuid } from '@/lib/server/api';
import { requireAssessment } from '@/lib/server/assessment-workflows';
export const GET = authenticated(async (_request, _context, actor, db) => {
  const courses = await db.courses.findMany({ where: courseScope(actor), select: { id: true } });
  const assessments = await db.assessments.findMany({
    where: {
      course_id: { in: courses.map((c) => c.id) },
      ...(actor.role === 'STUDENT'
        ? {
            status: 'PUBLISHED',
            OR: [
              { batch_id: null },
              { batches: { batch_members: { some: { student_id: actor.id } } } },
            ],
          }
        : actor.role === 'MENTOR'
          ? { OR: [{ batch_id: null }, { batches: { mentor_id: actor.id } }] }
          : {}),
    },
    include: {
      batches: { select: { name: true } },
      assessment_attempts: {
        where:
          actor.role === 'STUDENT'
            ? { student_id: actor.id }
            : actor.role === 'MENTOR'
              ? { users: { batch_members: { some: { batches: { mentor_id: actor.id } } } } }
              : {},
        select: {
          id: true,
          student_id: true,
          score: true,
          status: true,
          submitted_at: true,
          ...(actor.role !== 'STUDENT' ? { users: { select: { full_name: true } } } : {}),
        },
        orderBy: [{ started_at: 'desc' }, { created_at: 'desc' }],
        ...(actor.role === 'STUDENT' ? { take: 1 } : {}),
      },
    },
    orderBy: { created_at: 'desc' },
  });
  // Apply the exact course/batch roster to educator attempt summaries.
  if (actor.role === 'MENTOR')
    for (const assessment of assessments) {
      const roster = await db.batch_members.findMany({
        where: {
          batches: {
            mentor_id: actor.id,
            course_id: assessment.course_id,
            ...(assessment.batch_id ? { id: assessment.batch_id } : {}),
          },
        },
        select: { student_id: true },
      });
      const allowed = new Set(roster.map((m) => m.student_id));
      assessment.assessment_attempts = assessment.assessment_attempts.filter((a) =>
        allowed.has(a.student_id),
      );
    }
  return { assessments };
});

export const POST = authenticated(async (request, _context, actor, db) => {
  roleAllowed(actor, ['ADMIN', 'MENTOR']);
  const body = await jsonBody(request);
  const title = text(body.title, 255);
  const description = body.description ? text(body.description, 2000, false) : null;
  const courseId = uuid(body.courseId);
  const batchId = body.batchId ? uuid(body.batchId) : null;

  const course = await db.courses.findUnique({ where: { id: courseId }, select: { id: true } });
  if (!course) throw new ApiError(400, 'Select a valid course.');

  if (batchId) {
    const batch = await db.batches.findFirst({
      where: {
        id: batchId,
        course_id: courseId,
        ...(actor.role === 'MENTOR' ? { mentor_id: actor.id } : {}),
      },
      select: { id: true },
    });
    if (!batch) throw new ApiError(400, 'Select a valid batch for this course.');
  } else if (actor.role === 'MENTOR') {
    const mentorBatch = await db.batches.findFirst({
      where: { course_id: courseId, mentor_id: actor.id },
      select: { id: true },
    });
    if (!mentorBatch) throw new ApiError(403, 'You can only create quizzes for your assigned courses.');
  }

  if (!Array.isArray(body.questions) || body.questions.length === 0 || body.questions.length > 200) {
    throw new ApiError(400, 'Add at least 1 question (max 200).');
  }

  const normalizedQuestions = body.questions.map((q, idx) => {
    const rawType = choice(q.questionType, [
      'MCQ',
      'MULTIPLE_SELECT',
      'TRUE_FALSE',
      'SHORT_ANSWER',
      'LONG_ANSWER',
      'SINGLE_CHOICE',
      'MULTI_CHOICE',
    ]);
    const questionType =
      rawType === 'SINGLE_CHOICE'
        ? 'MCQ'
        : rawType === 'MULTI_CHOICE'
          ? 'MULTIPLE_SELECT'
          : rawType;
    const questionText = text(q.questionText, 2000);
    const marks = Number(q.marks);
    if (!Number.isFinite(marks) || marks <= 0 || marks > 1000) {
      throw new ApiError(400, `Question ${idx + 1}: enter valid marks (> 0).`);
    }

    let options = [];
    if (questionType === 'MCQ' || questionType === 'MULTIPLE_SELECT' || questionType === 'TRUE_FALSE') {
      if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 10) {
        throw new ApiError(400, `Question ${idx + 1}: provide 2 to 10 options.`);
      }
      options = q.options.map((opt, oIdx) => ({
        optionText: text(opt.optionText, 500),
        isCorrect: Boolean(opt.isCorrect),
        sortOrder: oIdx,
      }));
      const correctCount = options.filter((o) => o.isCorrect).length;
      if (correctCount === 0) {
        throw new ApiError(400, `Question ${idx + 1}: select at least one correct option.`);
      }
      if ((questionType === 'MCQ' || questionType === 'TRUE_FALSE') && correctCount > 1) {
        throw new ApiError(400, `Question ${idx + 1}: single-choice allows only one correct option.`);
      }
    }

    return { questionType, questionText, marks, sortOrder: idx, options };
  });

  const computedTotal = normalizedQuestions.reduce((sum, q) => sum + q.marks, 0);
  const passingMarks =
    body.passingMarks !== undefined && body.passingMarks !== ''
      ? Number(body.passingMarks)
      : Math.ceil(computedTotal * 0.4);
  if (!Number.isFinite(passingMarks) || passingMarks < 0 || passingMarks > computedTotal) {
    throw new ApiError(400, 'Passing marks must be between 0 and total marks.');
  }

  const durationMinutes =
    body.durationMinutes !== undefined && body.durationMinutes !== ''
      ? Number(body.durationMinutes)
      : 60;
  if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 480) {
    throw new ApiError(400, 'Duration must be between 5 and 480 minutes.');
  }

  const startAt = body.startAt ? new Date(body.startAt) : new Date();
  const endAt = body.endAt ? new Date(body.endAt) : null;
  if (Number.isNaN(startAt.getTime()) || (endAt && (Number.isNaN(endAt.getTime()) || endAt <= startAt))) {
    throw new ApiError(400, 'Deadline must be after the start time.');
  }

  const status = choice(body.status || 'PUBLISHED', ['DRAFT', 'PUBLISHED']);

  const assessment = await db.$transaction(async (tx) => {
    const created = await tx.assessments.create({
      data: {
        course_id: courseId,
        batch_id: batchId,
        title,
        description,
        total_marks: computedTotal,
        passing_marks: passingMarks,
        duration_minutes: durationMinutes,
        start_at: startAt,
        end_at: endAt,
        status,
      },
    });

    for (const q of normalizedQuestions) {
      const createdQ = await tx.questions.create({
        data: {
          assessment_id: created.id,
          question_text: q.questionText,
          question_type: q.questionType,
          marks: q.marks,
          sort_order: q.sortOrder,
        },
      });
      if (q.options.length > 0) {
        await tx.question_options.createMany({
          data: q.options.map((o) => ({
            question_id: createdQ.id,
            option_text: o.optionText,
            is_correct: o.isCorrect,
            sort_order: o.sortOrder,
          })),
        });
      }
    }

    return created;
  }, { timeout: 30000 });

  return { assessment };
});

export const PATCH = authenticated(async (request, _context, actor, db) => {
  roleAllowed(actor, ['ADMIN', 'MENTOR']);
  const body = await jsonBody(request);
  const id = uuid(body.id);
  const existing = await requireAssessment(db, actor, id);

  const startAt = body.startAt ? new Date(body.startAt) : existing.start_at;
  const endAt = body.endAt === null || body.endAt === '' ? null : body.endAt ? new Date(body.endAt) : existing.end_at;
  if (startAt && Number.isNaN(startAt.getTime())) throw new ApiError(400, 'Invalid start date.');
  if (endAt && Number.isNaN(endAt.getTime())) throw new ApiError(400, 'Invalid deadline.');
  if (startAt && endAt && endAt <= startAt) {
    throw new ApiError(400, 'Deadline must be after the start time.');
  }

  let durationMinutes = existing.duration_minutes;
  if (body.durationMinutes !== undefined && body.durationMinutes !== '') {
    durationMinutes = Number(body.durationMinutes);
    if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 480) {
      throw new ApiError(400, 'Duration must be between 5 and 480 minutes.');
    }
  }

  const assessment = await db.assessments.update({
    where: { id },
    data: {
      start_at: startAt,
      end_at: endAt,
      duration_minutes: durationMinutes,
      updated_at: new Date(),
    },
    select: { id: true, start_at: true, end_at: true, duration_minutes: true },
  });
  return { assessment };
});
