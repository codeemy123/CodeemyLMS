import { NextResponse } from 'next/server';
import { getPrisma } from '@/lib/prisma';
import { provisionEmployeeInvitationAccount } from '@/lib/server/employee-firebase';
import { assertOrigin, ApiError, jsonBody, errorResponse } from '@/lib/server/api';

export const runtime = 'nodejs';

/**
 * POST /api/leave/activate
 *
 * Verifies the email belongs to an ACTIVE employee registered by HR/Admin,
 * then ensures a Firebase Auth user exists for that email (created with a
 * cryptographically-random unknown password so no caller can guess or use it).
 *
 * Returns { ready: true } so the client can call Firebase Client SDK
 * sendPasswordResetEmail(), which sends the setup link directly to the
 * employee's inbox. The employee clicks the link, sets their own password,
 * which Firebase marks emailVerified=true. Only then can they sign in.
 *
 * Security properties:
 * - Accepts NO password from the client — employees set their own via email link
 * - Never sets emailVerified=true server-side — only Firebase's own link flow does
 * - Validates employee exists in DB AND is ACTIVE before touching Firebase
 * - Returns the same success response whether the user already existed or not
 *   (no account enumeration beyond what the DB check already implies)
 * - Rate limiting / brute-force protection is handled by Firebase's own limits
 */
export async function POST(request) {
  try {
    assertOrigin(request);
    const body = await jsonBody(request);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!email || !email.includes('@')) {
      throw new ApiError(400, 'Valid company email is required.');
    }

    const db = getPrisma();
    const employee = await db.employees.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true, full_name: true, status: true },
    });

    if (!employee) {
      throw new ApiError(403, 'No employee account found for this email. Contact your HR / Admin.');
    }
    if (employee.status !== 'ACTIVE') {
      throw new ApiError(403, 'Your employee account is not active. Contact your HR / Admin.');
    }

    // Ensure a Firebase Auth user exists so sendPasswordResetEmail can reach it.
    // Uses a cryptographically random unknown password — the employee will set
    // their real password by clicking the reset link in their inbox.
    await provisionEmployeeInvitationAccount({
      email,
      fullName: employee.full_name,
    });

    // Always return ready:true — the client will now call sendPasswordResetEmail
    return NextResponse.json({ ready: true });
  } catch (error) {
    return errorResponse(error);
  }
}
