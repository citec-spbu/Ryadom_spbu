import { NextRequest, NextResponse } from 'next/server';
import { backendAuthEnabled, backendAuthError, backendContentPath, forwardBackendAuth } from '@/modules/auth/server/backend-auth';
import { demoEnabled, getDemoUser } from '@/modules/auth/server/demo-auth';
import { deleteOwnArticle, reviseOwnArticle, reviewSubmission, updateWall } from '@/modules/auth/server/demo-content';
import { hasValidArticleVideos } from '@/modules/education/lib/article-video';
import { isOptionalVideoUrl } from '@/modules/video/source';
import { hasRole } from '@/modules/auth/model/types';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (kind !== 'wall' && kind !== 'article') return NextResponse.json({ error: 'not_found' }, { status: 404 });
  if (backendAuthEnabled()) {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return backendAuthError(404, 'not_found');
    return forwardBackendAuth(req, backendContentPath(kind, id));
  }
  if (!demoEnabled()) return NextResponse.json({ error: 'demo_disabled' }, { status: 503 });
  const user = await getDemoUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  let payload: unknown;
  try { payload = await req.json(); } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  if (kind === 'wall') {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Object.keys(payload).length !== 1)
      return backendAuthError(400, 'invalid_request');
    const { action, comment } = payload as Record<string, unknown>;
    const send = action === 'send';
    if (!send && (typeof comment !== 'string' || !comment.trim() || comment.trim().length > 5000 || comment.includes('\0')))
      return backendAuthError(400, 'invalid_request');
    if (!hasRole(user, send ? 'student' : 'psychologist')) return backendAuthError(403, 'forbidden');
    const result = await updateWall(user, id, send ? { action: 'send' } : { comment: (comment as string).trim() });
    if (!result) return backendAuthError(404, 'not_found');
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (payload && typeof payload === 'object' && !Array.isArray(payload) &&
      ('title' in payload || 'body' in payload || 'videoUrl' in payload)) {
    if (!hasRole(user, 'consultant')) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    const data = payload as Record<string, unknown>;
    if ('status' in data) return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
    const title = typeof data.title === 'string' ? data.title.trim() : '';
    const body = typeof data.body === 'string' ? data.body.trim() : '';
    if (title.length < 1 || title.length > 160 || body.length < 1 || body.length > 5000)
      return NextResponse.json({ error: 'invalid_content' }, { status: 400 });
    const videoUrl = data.videoUrl;
    if (!isOptionalVideoUrl(videoUrl) || !hasValidArticleVideos(body)) return NextResponse.json({ error: 'invalid_video_url' }, { status: 400 });
    const updated = await reviseOwnArticle(user, id, title, body,
      videoUrl === undefined ? undefined : videoUrl?.trim() || null);
    if (!updated) return NextResponse.json({ error: 'not_found' }, { status: 404 });
    return NextResponse.json({ id: updated.id, status: updated.status }, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (!hasRole(user, 'reviewer'))
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const status = (payload as { status?: unknown } | null)?.status;
  if (status !== 'approved' && status !== 'rejected') return NextResponse.json({ error: 'invalid_status' }, { status: 400 });
  const updated = await reviewSubmission(kind, id, status);
  if (!updated) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return NextResponse.json({ id: updated.id, status: updated.status }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (kind !== 'article') return NextResponse.json({ error: 'not_found' }, { status: 404 });
  if (backendAuthEnabled()) {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return backendAuthError(404, 'not_found');
    return forwardBackendAuth(req, backendContentPath(kind, id));
  }
  if (!demoEnabled()) return NextResponse.json({ error: 'demo_disabled' }, { status: 503 });
  const user = await getDemoUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!hasRole(user, 'consultant')) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const deleted = await deleteOwnArticle(user, id);
  if (!deleted) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return NextResponse.json({ deleted: true }, { headers: { 'Cache-Control': 'no-store' } });
}
