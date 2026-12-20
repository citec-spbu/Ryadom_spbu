import { NextRequest, NextResponse } from 'next/server';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { backendAuthEnabled, backendAuthError, forwardBackendAuth } from '@/modules/auth/server/backend-auth';
import { demoEnabled, getDemoUser } from '@/modules/auth/server/demo-auth';
import { listApprovedArticles, listForReview, listJournal } from '@/modules/auth/server/demo-content';
import { listAssignedMeetings } from '@/modules/events/server/demo-events';
import { meetingSortKey, nowInSpbuTimeZone } from '@/modules/events/model/types';
import { bundledArticles } from '@/modules/education/mock/bundled-articles';
import { practices } from '@/modules/practices/mock/practices';
import { listPublishedPractices, listPendingPractices } from '@/modules/practices/server/demo-practices';

export const dynamic = 'force-dynamic';

async function menu(req: NextRequest) {
  if (backendAuthEnabled()) return forwardBackendAuth(req, '/api/v1/menu');
  if (!demoEnabled()) return backendAuthError(503, 'demo_disabled');
  const user = await getDemoUser();
  if (!user) return backendAuthError(401, 'unauthorized');
  const student = user.roles.includes('student');
  const reviewer = user.roles.includes('reviewer');
  const [articles, custom, journal, meetings, inbox, pendingArticles, pendingPractices] = await Promise.all([
    listApprovedArticles(), listPublishedPractices(), student ? listJournal(user, false) : [],
    student ? listAssignedMeetings(user) : [], user.roles.includes('psychologist') ? listJournal(user, true) : [],
    reviewer ? listForReview('article') : [], reviewer ? listPendingPractices() : [],
  ]);
  const now = nowInSpbuTimeZone();
  const keys = new Map([
    ['/psychoeducation', [...bundledArticles.map(a => 'article:' + a.slug), ...articles.map(a => 'article:article-' + a.id)]],
    ['/practices', [...practices, ...custom].map(p => 'practice:' + p.slug)],
    ['/wall', journal.filter(e => e.comment).map(e => 'reply:' + e.id)],
    ['/events', meetings.filter(e => !e.registered && meetingSortKey(e) > now).map(e => 'event:' + e.id)],
  ]);
  const file = '.demo-data/menu-' + createHash('sha256').update(user.id).digest('hex') + '.txt';
  const stored = await readFile(file, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  const seen = new Set(stored.split('\n'));
  if (req.method === 'POST') {
    const body = await req.json().catch(() => null);
    if (!Array.isArray(body?.seen) || body.seen.length > 50) return backendAuthError(400, 'invalid_seen');
    const visible = new Set([...keys.values()].flat());
    const added = [...new Set<string>(body.seen)].filter(key => visible.has(key) && !seen.has(key));
    if (added.length) {
      await mkdir('.demo-data', { recursive: true });
      await appendFile(file, added.join('\n') + '\n', { mode: 0o600 });
      added.forEach(key => seen.add(key));
    }
  }
  return NextResponse.json({
    ...Object.fromEntries([...keys].map(([href, values]) => [href, values.filter(k => !seen.has(k)).length])),
    '/moderation': inbox.filter(e => !e.comment).length,
    '/reviews': pendingArticles.length + pendingPractices.length,
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export { menu as GET, menu as POST };
