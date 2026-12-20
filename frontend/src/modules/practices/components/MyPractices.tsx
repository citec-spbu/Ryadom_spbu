'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { RoleGate } from '@/modules/auth/components/RoleGate';
import { useAuth } from '@/modules/auth/components/AuthProvider';
import { Pagination, PAGE_SIZES, usePaginatedItems } from '@/modules/ui/pagination/Pagination';
import type { Practice } from '../model/types';
import { PracticeCreateForm } from './PracticeCreateForm';

const labels = { approved: 'Одобрено', pending: 'На проверке', rejected: 'Не одобрено' };
type Submission = { id: string; createdAt: string; status: keyof typeof labels; practice: Practice };

export function MyPractices() {
  const { user } = useAuth();
  return <RoleGate role="consultant"><PracticeList key={user?.id} /></RoleGate>;
}

function PracticeList() {
  const [items, setItems] = useState<Submission[]>([]);
  const [attempt, retry] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [editing, setEditing] = useState<Submission | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const paged = usePaginatedItems(items, PAGE_SIZES.staff);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setState('loading');
    void fetch('/api/demo-practices?view=mine', { cache: 'no-store', signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!signal.aborted) { setItems(data.items); setState('ready'); }
      })
      .catch(() => { if (!signal.aborted) setState('error'); });
    return () => controller.abort();
  }, [attempt]);

  async function remove(id: string) {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(`/api/demo-practices/${encodeURIComponent(id)}/mine`, { method: 'DELETE' });
      if (!response.ok) throw new Error();
      setItems(current => current.filter(item => item.id !== id));
      setConfirming(null);
      setNotice('Практика удалена.');
    } catch { setNotice('Не удалось удалить практику. Обновите список и попробуйте снова.'); }
    finally { setBusy(false); }
  }

  return <section className="staffPage myArticles">
    <Link className="backLink" href="/practices">← Все практики</Link>
    <div className="staffActions myPracticesHeading">
      <h1>Мои практики</h1>
      <div className="myArticlesHeadingActions">
        <Link className="uiButton" href="/practices/create">Добавить практику</Link>
        <button className="uiButtonSecondary" disabled={busy || state === 'loading'}
          onClick={() => { setConfirming(null); retry(n => n + 1); }}>Обновить список</button>
      </div>
    </div>
    <p className="staffHint">После изменения практика будет скрыта из каталога до повторного одобрения.</p>
    {notice && <p role="status" className="meetingNotice">{notice}</p>}
    {editing ? <PracticeCreateForm editing={editing} onCancel={() => setEditing(null)} onSaved={() => {
      setEditing(null);
      setNotice('Изменения отправлены на рецензирование.');
      retry(n => n + 1);
    }} /> : <>
      {state === 'loading' && <p role="status">Загружаем практики…</p>}
      {state === 'error' && <p role="alert">Не удалось загрузить практики. Обновите список.</p>}
      {state === 'ready' && <>
        {!items.length && <p className="staffNotice">Вы ещё не отправляли практики.</p>}
        <div className="staffFeed">{paged.pageItems.map(item => {
          const { id, practice, status } = item;
          return <article className="staffCard" key={id}>
            <h2>{practice.title}</h2>
            <p className="staffHint">{labels[status]} · {new Date(item.createdAt).toLocaleDateString('ru-RU')}</p>
            <p className="staffPreserveLines">{practice.summary}</p>
            {!!practice.tags.length && <p>Теги: {practice.tags.join(', ')}</p>}
            {confirming === id ? <div className="myArticleDeleteConfirm">
              <p>Удалить практику «{practice.title}» без возможности восстановления?</p>
              <div className="staffActions">
                <button className="uiButton" disabled={busy} onClick={() => void remove(id)}>Да, удалить</button>
                <button className="uiButtonSecondary" disabled={busy} onClick={() => setConfirming(null)}>Отмена</button>
              </div>
            </div> : <div className="staffActions">
              {status === 'approved' && <Link className="uiButtonSecondary" href={`/practices/${practice.slug}`}>Открыть</Link>}
              <button className="uiButtonSecondary" disabled={busy} onClick={() => {
                setNotice(''); setConfirming(null); setEditing(item);
              }}>Изменить</button>
              <button className="uiButtonSecondary" disabled={busy} onClick={() => setConfirming(id)}>Удалить</button>
            </div>}
          </article>;
        })}</div>
        <Pagination {...paged} label="мои практики" onPageChange={page => {
          if (!busy) { setConfirming(null); paged.setPage(page); }
        }} />
      </>}
    </>}
  </section>;
}
