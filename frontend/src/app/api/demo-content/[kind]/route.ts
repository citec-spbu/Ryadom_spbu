import { normalizeArticleTags } from '@/modules/education/lib/article-tags';
import { NextRequest, NextResponse } from 'next/server';
import { backendAuthEnabled, backendAuthError, backendContentPath, forwardBackendAuth } from '@/modules/auth/server/backend-auth';
import { demoEnabled, getDemoUser, listDemoUsers } from '@/modules/auth/server/demo-auth';
import { createSubmission, listForReview, listOwnArticles, listJournal, type Kind } from '@/modules/auth/server/demo-content';
import { hasValidArticleVideos } from '@/modules/education/lib/article-video';
import { isOptionalVideoUrl } from '@/modules/video/source';
import { hasRole } from '@/modules/auth/model/types';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
const validKind = (value: string): value is Kind => value === 'wall' || value === 'article';

export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!validKind(kind)) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const views = req.nextUrl.searchParams.getAll('view');
  const view = views[0];
  const allowed = kind === 'wall' ? ['mine', 'psychologists', 'inbox'] : ['mine', 'queue'];
  if (views.length > 1 || (view !== undefined && !allowed.includes(view))) return backendAuthError(400, 'invalid_query');
  if (backendAuthEnabled()) {
    const search = view ? new URLSearchParams({ view }) : undefined;
    return forwardBackendAuth(req, backendContentPath(kind), search);
  }
  if (!demoEnabled()) return NextResponse.json({ error: 'demo_disabled' }, { status: 503, headers });
  if (kind === 'wall') {
    const user = await getDemoUser();
    if (!user) return backendAuthError(401, 'unauthorized');
    if (!hasRole(user, view === 'inbox' ? 'psychologist' : 'student')) return backendAuthError(403, 'forbidden');
    const items = view === 'psychologists'
      ? (await listDemoUsers()).filter(u => u.id !== user.id && hasRole(u, 'psychologist'))
        .map(({ id, displayName }) => ({ id, displayName }))
      : await listJournal(user, view === 'inbox');
    return NextResponse.json({ items }, { headers });
  }
  if (kind === 'article' && req.nextUrl.searchParams.get('view') === 'mine') {
    const author = await getDemoUser();
    if (!author) return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers });
    if (!hasRole(author, 'consultant')) return NextResponse.json({ error: 'forbidden' }, { status: 403, headers });
    return NextResponse.json({ items: await listOwnArticles(author) }, { headers });
  }
  const user = await getDemoUser();
  if (!hasRole(user, 'reviewer')) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  return NextResponse.json({ items: await listForReview(kind) }, { headers });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!validKind(kind)) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  if (backendAuthEnabled()) return forwardBackendAuth(request, backendContentPath(kind));
  if (!demoEnabled()) return NextResponse.json({ error: 'demo_disabled' }, { status: 503, headers });
  const user = await getDemoUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!hasRole(user, kind === 'wall' ? 'student' : 'consultant')) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  let payload: unknown;
  try { payload = await request.json(); } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  if (!payload || typeof payload !== 'object') return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  const data = payload as Record<string, unknown>;
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const body = typeof data.body === 'string' ? data.body.trim() : '';
  if (body.length < 1 || body.length > 5000 || (kind === 'article' && (title.length < 1 || title.length > 160))) {
    return NextResponse.json({ error: 'invalid_content' }, { status: 400 });
  }
  const tags = kind === 'article' && 'tags' in data ? normalizeArticleTags(data.tags) : undefined;
  if (tags === null) return NextResponse.json({ error: 'invalid_tags' }, { status: 400 });
  const videoUrl = kind === 'article' ? data.videoUrl : undefined;
  if (!isOptionalVideoUrl(videoUrl) || (kind === 'article' && !hasValidArticleVideos(body))) return NextResponse.json({ error: 'invalid_video_url' }, { status: 400 });
  const item = await createSubmission(kind, user, title, body, videoUrl?.trim() || undefined, tags);
  return NextResponse.json({ id: item.id, status: kind === 'article' ? item.status : undefined }, { status: 201, headers });
}
