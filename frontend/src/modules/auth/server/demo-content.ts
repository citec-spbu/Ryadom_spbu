import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { CurrentUser } from '../model/types';
import { DEMO_USERS } from '../model/demo-accounts.ts';
import { surnameFirst } from '../../education/lib/author.ts';

export type Kind = 'wall' | 'article';
export type SubmissionStatus = 'pending' | 'approved' | 'rejected';
export interface DemoSubmission {
  id: string;
  kind: Kind;
  title?: string;
  videoUrl?: string;
  body: string;
  authorId: string;
  authorName?: string; // Public display name for approved articles; not exposed on wall.
  status: SubmissionStatus | 'private' | 'sent' | 'answered';
  comment?: string;
  createdAt: string;
}
const file = () => path.join(process.cwd(), '.demo-data', 'submissions.json');
let queue: Promise<unknown> = Promise.resolve();
async function readAll(): Promise<DemoSubmission[]> {
  try {
    const value: unknown = JSON.parse(await readFile(file(), 'utf8'));
    if (!Array.isArray(value)) throw new Error('Invalid demo content');
    return value as DemoSubmission[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}
async function persist(items: DemoSubmission[]): Promise<void> {
  await mkdir(path.dirname(file()), { recursive: true });
  const temporary = `${file()}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(items, null, 2), { encoding: 'utf8', mode: 0o600 });
  await rename(temporary, file());
}
function serialize<T>(action: () => Promise<T>): Promise<T> {
  const next = queue.then(action, action);
  queue = next.then(() => undefined, () => undefined);
  return next;
}
export async function listWall(user: CurrentUser, inbox: boolean) {
  if (!user.roles.includes(inbox ? 'psychologist' : 'student')) return [];
  const entries = (await readAll()).filter(item => item.kind === 'wall' && (inbox
    ? item.status === 'sent' && item.authorId !== user.id
    : item.authorId === user.id));
  return entries.map(({ id, body, createdAt, status, comment }) => ({
    id, body, createdAt,
    // Legacy moderation states do not grant access to psychologists.
    status: status === 'sent' || status === 'answered' ? status : 'private',
    ...(status === 'answered' ? { comment } : {}),
  }));
}

export function updateWall(user: CurrentUser, id: string, change: { action: 'send' } | { comment: string }) {
  return serialize(async () => {
    const all = await readAll();
    const item = all.find(entry => entry.kind === 'wall' && entry.id === id);
    if (!item) return null;
    if ('action' in change) {
      if (!user.roles.includes('student') || item.authorId !== user.id ||
          item.status === 'sent' || item.status === 'answered') return null;
      item.status = 'sent';
    } else {
      if (!user.roles.includes('psychologist') || item.authorId === user.id || item.status !== 'sent') return null;
      item.comment = change.comment;
      item.status = 'answered';
    }
    await persist(all);
    return { id, status: item.status };
  });
}

/** Published demo articles, never exposing their authors' account identifiers. */
export async function listApprovedArticles(): Promise<Array<Pick<DemoSubmission, 'id' | 'title' | 'body' | 'authorName' | 'videoUrl'>>> {
  return (await readAll())
    .filter(item => item.kind === 'article' && item.status === 'approved')
    .map(({ id, title, body, authorName, authorId, videoUrl }) => ({
      id, title, body, videoUrl,
      authorName: authorName ?? surnameFirst(DEMO_USERS.find(user => user.id === authorId)?.displayName ?? ''),
    }));
}

/** Only the author can see their own drafts, publication history and rejected articles. */
export async function listOwnArticles(user: CurrentUser): Promise<DemoSubmission[]> {
  return (await readAll()).filter(item => item.kind === 'article' && item.authorId === user.id);
}

/** Editing an approved article withdraws it from the public catalog until re-approval. */
export function reviseOwnArticle(user: CurrentUser, id: string, title: string, body: string, videoUrl?: string | null): Promise<DemoSubmission | null> {
  return serialize(async () => {
    const all = await readAll();
    const article = all.find(item => item.id === id && item.kind === 'article' && item.authorId === user.id);
    if (!article) return null;
    article.title = title;
    article.body = body;
    if (videoUrl !== undefined) article.videoUrl = videoUrl ?? undefined;
    article.status = 'pending';
    article.authorName = surnameFirst(user.displayName);
    await persist(all);
    return article;
  });
}

/** A submitted article is removable by its owner, regardless of review status. */
export function deleteOwnArticle(user: CurrentUser, id: string): Promise<boolean> {
  return serialize(async () => {
    const all = await readAll();
    const index = all.findIndex(item => item.id === id && item.kind === 'article' && item.authorId === user.id);
    if (index === -1) return false;
    all.splice(index, 1);
    await persist(all);
    return true;
  });
}

export async function listForReview(kind: 'article'): Promise<DemoSubmission[]> {
  return (await readAll()).filter(x => kind === 'article' && x.kind === kind && x.status === 'pending');
}
export function createSubmission(kind: Kind, user: CurrentUser, title: string, body: string, videoUrl?: string): Promise<DemoSubmission> {
  return serialize(async () => {
    const item: DemoSubmission = {
      id: randomUUID(), kind, authorId: user.id,
      authorName: kind === 'article' ? surnameFirst(user.displayName) : undefined,
      title: kind === 'article' ? title : undefined, body,
      videoUrl: kind === 'article' ? videoUrl : undefined,
      status: kind === 'wall' ? 'private' : 'pending', createdAt: new Date().toISOString(),
    };
    const all = await readAll();
    all.unshift(item);
    await persist(all);
    return item;
  });
}
export function reviewSubmission(kind: 'article', id: string, status: 'approved' | 'rejected'): Promise<DemoSubmission | null> {
  return serialize(async () => {
    const all = await readAll();
    const item = all.find(x => x.id === id && kind === 'article' && x.kind === kind && x.status === 'pending');
    if (!item) return null;
    item.status = status;
    await persist(all);
    return item;
  });
}
