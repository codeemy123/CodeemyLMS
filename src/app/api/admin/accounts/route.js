import { randomBytes } from 'node:crypto';
import { authenticated } from '@/lib/server/auth';
import { firebaseAuth } from '@/lib/server/firebase';
import { roleAllowed, jsonBody, text, choice, uuid, ApiError } from '@/lib/server/api';
import { ensureAcademicIdentity } from '@/lib/server/academic-identity';
export const runtime = 'nodejs';

export const POST = authenticated(async (request, _context, actor, db) => {
  roleAllowed(actor, ['ADMIN']);
  const body = await jsonBody(request);

  // Mode 1: Direct user creation by Admin (Manage Users -> + Create User)
  if (!body.firebaseUid && body.email) {
    const email = text(body.email, 255).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ApiError(400, 'Enter a valid email address.');
    }
    const fullName = text(body.fullName, 150);
    const phone = body.phone ? text(body.phone, 25, false) : null;
    const gender = body.gender ? text(body.gender, 20, false) : null;
    const role = choice(body.role || 'STUDENT', ['ADMIN', 'MENTOR', 'STUDENT']);
    const rawPassword = typeof body.password === 'string' ? body.password.trim() : '';
    if (rawPassword && (rawPassword.length < 6 || rawPassword.length > 128)) {
      throw new ApiError(400, 'Password must be between 6 and 128 characters.');
    }
    const password = rawPassword || randomBytes(24).toString('base64url');
    const batchId = body.batchId ? uuid(body.batchId) : null;
    const expertise = body.expertise ? text(body.expertise, 200, false) : null;
    const college = body.college ? text(body.college, 200, false) : null;

    const existing = await db.users.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existing) {
      throw new ApiError(409, 'An account with this email already exists.');
    }

    const auth = firebaseAuth();
      let fbUser;
      try {
        fbUser = await auth.getUserByEmail(email);
        const updatePayload = { displayName: fullName, disabled: false };
        if (rawPassword) updatePayload.password = rawPassword;
        fbUser = await auth.updateUser(fbUser.uid, updatePayload);
      } catch (err) {
        if (err?.code === 'auth/user-not-found') {
          fbUser = await auth.createUser({
            email,
            password,
            displayName: fullName,
            emailVerified: true,
          });
        } else {
          throw new ApiError(400, err?.message || 'Could not provision Firebase authentication account.');
        }
      }

    const user = await db.$transaction(async (tx) => {
      const created = await tx.users.create({
        data: {
          firebase_uid: fbUser.uid,
          email,
          full_name: fullName,
          phone,
          role,
          status: 'ACTIVE',
        },
        select: { id: true, email: true, full_name: true, phone: true, role: true, status: true, created_at: true },
      });

      if (role === 'STUDENT' || role === 'MENTOR') {
        await ensureAcademicIdentity(tx, created, { createdAt: new Date() });
      }
      if (role === 'MENTOR' && expertise) {
        await tx.mentor_profiles.upsert({
          where: { user_id: created.id },
          create: { user_id: created.id, specialization: expertise },
          update: { specialization: expertise },
        });
      }
      if (role === 'STUDENT' && college) {
        await tx.student_profiles.upsert({
          where: { user_id: created.id },
          create: { user_id: created.id, college_name: college },
          update: { college_name: college },
        });
      }
      if (batchId) {
        const batch = await tx.batches.findUnique({ where: { id: batchId }, select: { id: true, course_id: true } });
        if (!batch) throw new ApiError(400, 'Selected batch was not found.');
        if (role === 'STUDENT') {
          await tx.batch_members.upsert({
            where: { batch_id_student_id: { batch_id: batchId, student_id: created.id } },
            create: { batch_id: batchId, student_id: created.id },
            update: {},
          });
          if (batch.course_id) {
            await tx.enrollments.upsert({
              where: { student_id_course_id: { student_id: created.id, course_id: batch.course_id } },
              create: { student_id: created.id, course_id: batch.course_id, status: 'ACTIVE' },
              update: { status: 'ACTIVE' },
            });
          }
        } else if (role === 'MENTOR') {
          await tx.batches.update({
            where: { id: batchId },
            data: { mentor_id: created.id, updated_at: new Date() },
          });
        }
      }

      await tx.audit_logs.create({
        data: {
          user_id: actor.id,
          entity_id: created.id,
          entity_type: 'people',
          action: 'ADMIN_USER_CREATED',
          details: { role, email, ...(gender ? { gender } : {}) },
        },
      });
      return created;
    });

    return { user };
  }

  // Mode 2: Existing Firebase UID mapping
  const uid = text(body.firebaseUid, 128);
  const role = choice(body.role, ['STUDENT', 'MENTOR']);
  let identity;
  try {
    identity = await firebaseAuth().getUser(uid);
  } catch {
    throw new ApiError(400, 'Firebase user could not be verified.');
  }
  if (!identity.email || identity.disabled)
    throw new ApiError(400, 'An active Firebase user with email is required.');
  const existing = await db.users.findFirst({
    where: { OR: [{ firebase_uid: uid }, { email: identity.email }] },
  });
  if (existing)
    throw new ApiError(409, 'Account already mapped. Existing permissions were preserved.');
  const user = await db.$transaction(async (tx) => {
    const user = await tx.users.create({
      data: {
        firebase_uid: uid,
        email: identity.email,
        full_name: text(body.fullName, 150),
        role,
        status: 'ACTIVE',
        created_at: new Date(identity.metadata.creationTime),
      },
      select: { id: true, email: true, role: true, status: true },
    });
    await ensureAcademicIdentity(tx, user, { createdAt: new Date(identity.metadata.creationTime) });
    return user;
  });
  return { user };
});

export const PATCH = authenticated(async (request, _context, actor, db) => {
  roleAllowed(actor, ['ADMIN']);
  const body = await jsonBody(request);
  const userId = uuid(body.userId);
  const nextStatus = choice(body.status, ['ACTIVE', 'INACTIVE']);

  if (userId === actor.id) {
    throw new ApiError(400, 'You cannot deactivate your own Admin account.');
  }

  const target = await db.users.findUnique({
    where: { id: userId },
    select: { id: true, role: true, firebase_uid: true },
  });
  if (!target) throw new ApiError(404, 'User not found.');
  if (!['MENTOR', 'STUDENT'].includes(target.role)) {
    throw new ApiError(403, 'Only Mentor and Student accounts can be toggled here.');
  }

  const updated = await db.users.update({
    where: { id: userId },
    data: { status: nextStatus, updated_at: new Date() },
    select: { id: true, full_name: true, email: true, role: true, status: true },
  });

  if (target.firebase_uid && !target.firebase_uid.startsWith('pending:')) {
    try {
      await firebaseAuth().updateUser(target.firebase_uid, { disabled: nextStatus === 'INACTIVE' });
    } catch {
      // DB status already blocks login and API access; ignore Firebase sync failures for mock/unlinked accounts
    }
  }

  return { user: updated };
});
