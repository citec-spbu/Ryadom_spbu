'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { RoleGate } from './RoleGate';
import { useAuth } from './AuthProvider';
import { Pagination, PAGE_SIZES, usePaginatedItems } from '@/modules/ui/pagination/Pagination';
import { hasValidArticleVideos } from '@/modules/education/lib/article-video';
import { VideoUrlField } from '@/modules/video/VideoUrlField';
import { isOptionalVideoUrl } from '@/modules/video/source';
import { articleText } from '@/modules/education/lib/article-markup';
import { ArticleTagsField } from './ArticleTagsField';
import { parseArticleTags } from '@/modules/education/lib/article-tags';
import { ArticleBodyField } from './ArticleBodyField';

type MyArticle = Readonly<{
  id: string;
  title?: string;
  body: string;
  tags?: string[];
  videoUrl?: string;
  createdAt: string;
  status: 'pending' | 'approved' | 'rejected';
}>;
const LABELS: Record<MyArticle['status'], string> = {
  pending: 'На проверке', approved: 'Одобрено', rejected: 'Не одобрено',
};

export function MyArticles({ refreshKey }: { refreshKey: number }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [items, setItems] = useState<MyArticle[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [body, setBody] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const paged = usePaginatedItems(items, PAGE_SIZES.staff, userId ?? '');
  const load = useCallback(async (signal?: AbortSignal) => {
    setState('loading');
    try {
      const response = await fetch('/api/demo-content/article?view=mine', { cache: 'no-store', credentials: 'same-origin', signal });
      if (!response.ok) throw new Error('unavailable');
      const data: { items: MyArticle[] } = await response.json();
      if (!signal?.aborted) { setItems(data.items); setLoadedFor(userId); setState('ready'); }
    } catch { if (!signal?.aborted) setState('error'); }
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, refreshKey, userId]);

  const edit = (article: MyArticle) => {
    setEditing(article.id); setConfirming(null); setTitle(article.title ?? ''); setBody(article.body);
    setTagInput(article.tags?.join(', ') ?? '');
    setVideoUrl(article.videoUrl ?? '');
    setAccepted(false); setError(''); setNotice('');
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing || !accepted || title.trim().length < 1 || body.trim().length < 1 || busy) {
      setError('Проверьте текст и подтвердите отправку на проверку.'); return;
    }
    if (!isOptionalVideoUrl(videoUrl) || !hasValidArticleVideos(body)) {
      setError('Проверьте ссылки на видео.');
      return;
    }
    const tags = parseArticleTags(tagInput);
    if (!tags) { setError('Укажите до 8 тегов по 32 символа каждый.'); return; }
    const nextVideoUrl = videoUrl.trim() || null;
    setBusy(editing); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/demo-content/article/${encodeURIComponent(editing)}`, {
        method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), body: body.trim(), tags, videoUrl: nextVideoUrl }),
      });
      if (!response.ok) throw new Error(response.status === 404 ? 'Статья не найдена или недоступна.' : 'Не удалось отправить изменения.');
      setItems(current => current.map(article => article.id === editing
        ? { ...article, title: title.trim(), body: body.trim(), tags, videoUrl: nextVideoUrl ?? undefined, status: 'pending' } : article));
      setEditing(null); setNotice('Изменения отправлены на проверку. До одобрения статья не отображается в каталоге.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Ошибка при сохранении.'); }
    finally { setBusy(null); }
  };
  const remove = async (id: string) => {
    setBusy(id); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/demo-content/article/${encodeURIComponent(id)}`, {
        method: 'DELETE', credentials: 'same-origin',
      });
      if (!response.ok) throw new Error(response.status === 404 ? 'Статья не найдена или уже удалена.' : 'Не удалось удалить статью.');
      setItems(current => current.filter(article => article.id !== id));
      setConfirming(null); if (editing === id) setEditing(null);
      setNotice('Статья удалена.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Ошибка при удалении.'); }
    finally { setBusy(null); }
  };
  return <RoleGate role="consultant">
    <section id="my-articles" className="staffPage myArticles" aria-labelledby="own-articles-title">
      <Link className="backLink" href="/psychoeducation">← Назад в психопросвет</Link>
      <div className="staffActions myArticlesHeading">
        <h2 id="own-articles-title">Мои статьи</h2>
        <div className="myArticlesHeadingActions">
          <Link className="uiButton" href="/psychoeducation/create">Добавить статью</Link>
          <button type="button" className="uiButtonSecondary" disabled={busy !== null} onClick={() => void load()}>Обновить список</button>
        </div>
      </div>
      <p className="staffHint">Вы можете редактировать и удалять свои статьи. Изменённая статья повторно направляется на рецензирование.</p>
      {notice && <p role="status" className="meetingNotice">{notice}</p>}
      {error && <p role="alert" className="staffError">{error}</p>}
      {(state === 'loading' || loadedFor !== userId) && <p role="status">Загружаем статьи…</p>}
      {state === 'error' && userId !== null && <p role="alert">Не удалось загрузить статьи. <button type="button" onClick={() => void load()}>Повторить</button></p>}
      {state === 'ready' && loadedFor === userId && (items.length === 0 ? <p className="staffNotice">Вы ещё не отправляли статьи.</p> :
        <div className="staffFeed">{paged.pageItems.map(article => {
          const excerpt = articleText(article.body);
          return <article className="staffCard" key={article.id}>
          <h3>{article.title}</h3>
          <p className="staffHint">{LABELS[article.status]} · {new Date(article.createdAt).toLocaleDateString('ru-RU')}</p>
          {editing === article.id ? <form className="staffForm" onSubmit={event => void submit(event)}>
            <label htmlFor={`edit-title-${article.id}`}>Название статьи (1–160 символов)</label>
            <input id={`edit-title-${article.id}`} value={title} onChange={event => setTitle(event.target.value)} minLength={1} maxLength={160} required />
            <ArticleTagsField id={`edit-tags-${article.id}`} value={tagInput} onChange={setTagInput} />
            <ArticleBodyField id={`edit-body-${article.id}`} body={body} onChange={setBody} />
            {article.videoUrl && <VideoUrlField id={`edit-video-${article.id}`} value={videoUrl} onChange={setVideoUrl} />}
            <label className="staffCheckbox"><input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} /><span>Подтверждаю отправку на повторное рецензирование (обязательно)</span></label>
            <div className="staffActions">
              <button className="uiButton" type="submit" disabled={busy !== null || !accepted || title.trim().length < 1 || body.trim().length < 1 || title.trim().length > 160}>Отправить на проверку</button>
              <button className="uiButtonSecondary" type="button" disabled={busy !== null} onClick={() => setEditing(null)}>Отмена</button>
            </div>
          </form> : <>
            {!!article.tags?.length && <p>Теги: {article.tags.join(', ')}</p>}
            <p className="staffPreserveLines myArticleExcerpt">{excerpt.slice(0, 250)}{excerpt.length > 250 ? '…' : ''}</p>
            <div className="staffActions">
              {article.status === 'approved' && <Link className="uiButtonSecondary" href={`/psychoeducation/article-${article.id}`}>Открыть</Link>}
              <button type="button" className="uiButtonSecondary" disabled={busy !== null} onClick={() => edit(article)}>Изменить</button>
              <button type="button" className="uiButtonSecondary" disabled={busy !== null} onClick={() => { setConfirming(article.id); setError(''); }}>Удалить</button>
            </div>
          </>}
          {confirming === article.id && <div className="myArticleDeleteConfirm">
            <p>Удалить статью «{article.title}» без возможности восстановления?</p>
            <div className="staffActions">
              <button type="button" className="uiButton" disabled={busy !== null} onClick={() => void remove(article.id)}>{busy === article.id ? 'Удаляем…' : 'Да, удалить'}</button>
              <button type="button" className="uiButtonSecondary" disabled={busy !== null} onClick={() => setConfirming(null)}>Отмена</button>
            </div>
          </div>}
        </article>; })}</div>)}
      {state === 'ready' && loadedFor === userId && <Pagination {...paged} onPageChange={paged.setPage} label="мои статьи" />}
    </section>
  </RoleGate>;
}
