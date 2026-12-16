import { NextResponse } from 'next/server';
import { authenticated } from '@/lib/server/auth';
import { roleAllowed } from '@/lib/server/api';
import { sweepExpiredZoomClasses } from '@/lib/server/class-auto-end';

export const runtime = 'nodejs';

export async function POST(request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const headerSecret =
    request.headers.get('x-cron-secret') ||
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

  if (cronSecret && headerSecret === cronSecret) {
    const summary = await sweepExpiredZoomClasses();
    return NextResponse.json(summary, { headers: { 'Cache-Control': 'no-store' } });
  }

  return authenticated(async (_req, _ctx, actor, db) => {
    roleAllowed(actor, ['ADMIN']);
    return sweepExpiredZoomClasses({ db });
  })(request);
}
