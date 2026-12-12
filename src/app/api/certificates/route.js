import crypto from 'node:crypto';
import { authenticated } from '@/lib/server/auth';
import { ApiError, jsonBody, roleAllowed, uuid, text, choice } from '@/lib/server/api';
export const GET = authenticated(async (_request, _context, actor, db) => {
  roleAllowed(actor, ['ADMIN', 'STUDENT']);
  const certificates = await db.certificates.findMany({
    where: actor.role === 'STUDENT' ? { student_id: actor.id } : {},
    orderBy: { issued_at: 'desc' },
    include: {
      courses: { select: { id: true, title: true } },
      users: { select: { id: true, full_name: true, email: true } },
    },
  });
  const ids = certificates.map((c) => c.id);
  const events = ids.length
    ? await db.audit_logs.findMany({
        where: {
          entity_type: { in: ['certificate_history', 'certificate_meta'] },
          entity_id: { in: ids },
        },
        orderBy: { created_at: 'desc' },
      })
    : [];
  return {
    certificates: certificates.map((c) => {
      const history = events.filter((e) => e.entity_id === c.id && e.entity_type === 'certificate_history');
      const meta = events.find((e) => e.entity_id === c.id && e.entity_type === 'certificate_meta')?.details || null;
      return {
        ...c,
        meta,
        revoked: history[0]?.action === 'CERTIFICATE_REVOKED',
        history: history.map((e) => ({
          action: e.action,
          created_at: e.created_at,
          reason: e.details?.reason,
        })),
      };
    }),
  };
});
export const POST = authenticated(async (request, _context, actor, db) => {
  roleAllowed(actor, ['ADMIN']);
  const body = await jsonBody(request),
    action = choice(body.action, ['issue', 'revoke', 'reissue']);

  if (action === 'issue') {
    const studentId = uuid(body.studentId);
    const courseId = uuid(body.courseId);
    const templateType = choice(body.templateType || 'COURSE', ['COURSE', 'INTERNSHIP']);
    const studentName = text(body.studentName, 150);
    const domainTitle = text(body.domainTitle, 200);
    const durationText = text(body.durationText, 100);
    const issuedDateText = text(body.issuedDateText, 50);
    const bodyText = body.bodyText ? text(body.bodyText, 2000, false) : '';
    const footerNote = body.footerNote ? text(body.footerNote, 500, false) : '';
    const requestedNumber = body.certificateNumber ? text(body.certificateNumber, 90, false) : '';
    const certificateNumber = requestedNumber || 'CE-' + crypto.randomUUID().slice(0, 8).toUpperCase();

    return db.$transaction(async (tx) => {
      const [student, course] = await Promise.all([
        tx.users.findUnique({ where: { id: studentId }, select: { id: true, role: true } }),
        tx.courses.findUnique({ where: { id: courseId }, select: { id: true, title: true } }),
      ]);
      if (!student) throw new ApiError(404, 'Selected student was not found.');
      if (!course) throw new ApiError(404, 'Selected course/program was not found.');

      const cert = await tx.certificates.upsert({
        where: { student_id_course_id: { student_id: studentId, course_id: courseId } },
        create: {
          student_id: studentId,
          course_id: courseId,
          certificate_number: certificateNumber,
          issued_at: new Date(),
        },
        update: {
          ...(requestedNumber ? { certificate_number: requestedNumber } : {}),
          issued_at: new Date(),
        },
      });

      await tx.audit_logs.create({
        data: {
          user_id: actor.id,
          action: 'CERTIFICATE_META_SAVED',
          entity_type: 'certificate_meta',
          entity_id: cert.id,
          details: {
            templateType,
            studentName,
            domainTitle,
            durationText,
            issuedDateText,
            bodyText,
            footerNote,
          },
        },
      });

      await tx.notifications.create({
        data: {
          user_id: studentId,
          title: `${templateType === 'INTERNSHIP' ? 'Internship' : 'Course'} certificate issued`,
          message: `Your certificate for ${domainTitle} (${cert.certificate_number}) is ready.`,
          type: 'CERTIFICATE',
          reference_id: cert.id,
        },
      });

      return { saved: true, certificate: cert };
    });
  }
  return db.$transaction(async (tx) => {
    const id = uuid(body.id);
    await tx.$queryRaw`SELECT id FROM certificates WHERE id = ${id}::uuid FOR UPDATE`;
    const certificate = await tx.certificates.findUnique({ where: { id: uuid(body.id) } });
    if (!certificate) throw new ApiError(404, 'Certificate not found.');
    const reason = text(body.reason, 2000);
    await tx.audit_logs.create({
      data: {
        user_id: actor.id,
        action: action === 'revoke' ? 'CERTIFICATE_REVOKED' : 'CERTIFICATE_REISSUED',
        entity_type: 'certificate_history',
        entity_id: certificate.id,
        details: { reason, previousNumber: certificate.certificate_number },
      },
    });
    if (action === 'reissue')
      await tx.certificates.update({
        where: { id: certificate.id },
        data: {
          certificate_number: 'CE-' + crypto.randomUUID(),
          issued_at: new Date(),
          certificate_url: null,
        },
      });
    await tx.notifications.create({
      data: {
        user_id: certificate.student_id,
        title: 'Certificate ' + (action === 'revoke' ? 'revoked' : 'reissued'),
        message: reason,
        type: 'CERTIFICATE',
        reference_id: certificate.id,
      },
    });
    return { saved: true };
  });
});
