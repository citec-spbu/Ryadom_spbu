import { NextRequest, NextResponse } from 'next/server';
import { backendAuthEnabled, backendAuthError, forwardBackendAuth } from '@/modules/auth/server/backend-auth';
import { getDemoUser } from '@/modules/auth/server/demo-auth';
import { canManageMeetings, listAttendees, registerForMeeting, removeMeetingForUser } from '@/modules/events/server/demo-events';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const participationOnly = request.nextUrl.searchParams.get('scope') === 'assigned';
  const decline = participationOnly && request.nextUrl.searchParams.get('decline') === 'true';
  if (backendAuthEnabled()) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return backendAuthError(404, 'not_found');
    const suffix = participationOnly ? '/participation' : '';
    return forwardBackendAuth(request, `/api/v1/events/${encodeURIComponent(id)}${suffix}`,
      decline ? new URLSearchParams({ decline: 'true' }) : undefined);
  }
  const user = await getDemoUser();
  if (!user) return NextResponse.json({ error: 'unauthenticated' }, { status: 401, headers });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'not_found' }, { status: 404, headers });
  try {
    const result = await removeMeetingForUser(user, id, participationOnly, decline);
    if (!result) return NextResponse.json({ error: 'not_found' }, { status: 404, headers });
    return NextResponse.json({ action: result }, { headers });
  } catch {
    return NextResponse.json({ error: 'storage_unavailable' }, { status: 503, headers });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return backendAuthError(404, 'not_found');
  if (backendAuthEnabled()) return forwardBackendAuth(request, `/api/v1/events/${id}/participation`);
  const user = await getDemoUser();
  if (!user) return backendAuthError(401, 'unauthenticated');
  if (!user.roles.includes('student')) return backendAuthError(403, 'forbidden');
  try {
    if (!await registerForMeeting(user, id)) return backendAuthError(404, 'not_found');
    return NextResponse.json({ registered: true }, { headers });
  } catch {
    return backendAuthError(503, 'storage_unavailable');
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return backendAuthError(404, 'not_found');
  const offset = Number(request.nextUrl.searchParams.get('offset') ?? '0');
  if (!Number.isSafeInteger(offset) || offset < 0) return backendAuthError(400, 'invalid_fields');
  if (backendAuthEnabled()) {
    return forwardBackendAuth(request, `/api/v1/events/${id}/participants`, new URLSearchParams({ offset: String(offset) }));
  }
  const user = await getDemoUser();
  if (!user) return backendAuthError(401, 'unauthenticated');
  if (!canManageMeetings(user)) return backendAuthError(403, 'forbidden');
  try {
    const participants = await listAttendees(user, id, offset);
    if (!participants) return backendAuthError(404, 'not_found');
    return NextResponse.json({ participants }, { headers });
  } catch {
    return backendAuthError(503, 'storage_unavailable');
  }
}
