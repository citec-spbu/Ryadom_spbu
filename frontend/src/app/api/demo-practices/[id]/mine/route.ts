import { NextRequest, NextResponse } from 'next/server';
import { backendAuthEnabled, forwardBackendAuth } from '@/modules/auth/server/backend-auth';
import { demoEnabled, getDemoUser } from '@/modules/auth/server/demo-auth';
import { hasRole } from '@/modules/auth/model/types';
import { changeMyPractice, parsePracticeDraft } from '@/modules/practices/server/demo-practices';

async function change(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) {
    return NextResponse.json({ error: 'invalid_id' }, { status: 400 });
  }
  if (backendAuthEnabled()) return forwardBackendAuth(req, `/api/v1/practices/${id}/mine`);
  if (!demoEnabled()) return NextResponse.json({ error: 'demo_disabled' }, { status: 503 });
  const user = await getDemoUser();
  if (!user || !hasRole(user, 'consultant')) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  let draft = null;
  if (req.method === 'PATCH') {
    if (Number(req.headers.get('content-length')) > 30000) return NextResponse.json({ error: 'too_large' }, { status: 413 });
    draft = parsePracticeDraft(await req.json().catch(() => null));
    if (!draft) return NextResponse.json({ error: 'invalid_content' }, { status: 400 });
  }
  if (!await changeMyPractice(id, user.id, draft)) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return NextResponse.json(draft ? { status: 'pending' } : { id });
}

export { change as PATCH, change as DELETE };
