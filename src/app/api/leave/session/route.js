// Leave Management Auth API — session create/delete
import { NextResponse } from 'next/server';
import { firebaseAuth } from '@/lib/server/firebase';
import { getPrisma } from '@/lib/prisma';
import { assertOrigin, ApiError, jsonBody, errorResponse } from '@/lib/server/api';
import { isConfiguredAdminEmail } from '@/lib/server/admin-identity';
import { isVerifiedEmployeeToken, leaveSessionCookie, requireLeaveActor } from '@/lib/server/leave-auth';
import { getLeaveRoleDashboard } from '@/lib/leave-roles';
import { getLogoutReportType, getTodayISTDate } from '@/lib/server/logout-reports';
export const runtime = 'nodejs';

function cookieOptions(request, maxAge) {
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' || proto === 'https',
    sameSite: 'lax',
    path: '/',
    maxAge,
  };
}

export async function GET(request) {
  try {
    const actor = await requireLeaveActor(request);
    return NextResponse.json({
      authenticated: true,
      role: actor.emp_role,
      department: actor.department,
      dashboard: getLeaveRoleDashboard(actor.emp_role),
    });
  } catch {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
}

export async function POST(request) {
  try {
    assertOrigin(request);
    const body = await jsonBody(request);
    if (typeof body.idToken !== 'string' || body.idToken.length > 10000)
      throw new ApiError(400, 'Missing identity token.');
    const auth = firebaseAuth();
    let token;
    try { token = await auth.verifyIdToken(body.idToken, false); }
    catch { throw new ApiError(401, 'Invalid sign-in token.'); }
    if (Date.now() / 1000 - token.auth_time > 600)
      throw new ApiError(401, 'Sign in again to create a session.');

    const db = getPrisma();
    let actor = await db.employees.findUnique({ where: { firebase_uid: token.uid }, select: { id: true, emp_role: true, department: true, status: true } });
    if (!actor && token.email) {
      if (!isVerifiedEmployeeToken(token)) {
        console.warn('[LEAVE/SESSION] Blocked unverified non-Google login:', {
          provider: token.firebase?.sign_in_provider || 'unknown',
          emailVerified: Boolean(token.email_verified),
        });
        throw new ApiError(403, 'Verify your email address before signing in.');
      }
      actor = await db.employees.findFirst({ where: { email: { equals: token.email.trim().toLowerCase(), mode: 'insensitive' } }, select: { id: true, emp_role: true, department: true, status: true } });
      if (actor) await db.employees.update({ where: { id: actor.id }, data: { firebase_uid: token.uid } }).catch(() => {});
    }
    if (!actor && token.email_verified === true && isConfiguredAdminEmail(token.email)) {
      actor = await db.employees.create({
        data: {
          firebase_uid: token.uid,
          email: token.email.trim().toLowerCase(),
          full_name: token.name || 'System Administrator',
          emp_role: 'ADMIN',
          status: 'ACTIVE',
        },
        select: { id: true, emp_role: true, department: true, status: true },
      }).catch(() => null);
    }
    if (!actor) throw new ApiError(403, 'Your email is not registered. Please contact your admin team.');
    if (actor.status !== 'ACTIVE') throw new ApiError(403, 'Your account is inactive. Please contact your admin team.');

    let cookieValue;
    try { cookieValue = await auth.createSessionCookie(body.idToken, { expiresIn: 5 * 24 * 60 * 60 * 1000 }); }
    catch { cookieValue = body.idToken; }

    const response = NextResponse.json({ role: actor.emp_role, department: actor.department });
    response.cookies.set(leaveSessionCookie, cookieValue, cookieOptions(request, 5 * 24 * 60 * 60));
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request) {
  try {
    assertOrigin(request);

    // Verify if the active user is in Sales or Marketing
    let actor = null;
    try {
      actor = await requireLeaveActor(request);
    } catch {
      // If there is no valid session / token, allow clearing the cookie
    }

    if (actor) {
      const reportType = getLogoutReportType(actor);
      if (reportType) {
        // Sales or Marketing user: enforce today's report submission in IST
        const db = getPrisma();
        const todayDate = getTodayISTDate();

        const report = await db.daily_logout_reports.findFirst({
          where: {
            employee_id: actor.id,
            report_date: todayDate,
          },
        });

        if (!report) {
          throw new ApiError(
            403,
            'Mandatory Daily Logout Report required: Sales & Marketing team members must submit today’s logout report before signing out.'
          );
        }
      }
    }

    const response = NextResponse.json({ signedOut: true });
    response.cookies.set(leaveSessionCookie, '', cookieOptions(request, 0));
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
