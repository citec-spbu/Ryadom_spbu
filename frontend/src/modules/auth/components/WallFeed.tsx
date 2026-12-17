'use client';
import { useEffect, useState } from 'react';
import { Pagination, PAGE_SIZES, usePaginatedItems } from '@/modules/ui/pagination/Pagination';
import { RoleGate } from './RoleGate';
import { useAuth } from './AuthProvider';

type Entry = {
  id: string;
  body: string;
  createdAt: string;
  status: 'private' | 'sent' | 'answered';
  comment?: string;
};

const labels = { private: 'Только для меня', sent: 'Отправлено психологу', answered: 'Есть ответ' };

export function WallFeed({ inbox = false }: { inbox?: boolean }) {
  const { user } = useAuth();
  return <RoleGate role={inbox ? 'psychologist' : 'student'}>
    <Entries key={user?.id} inbox={inbox} />
  </RoleGate>;
}

function Entries({ inbox }: { inbox: boolean }) {
  const [posts, setPosts] = useState<Entry[]>([]);
  const paged = usePaginatedItems(posts, PAGE_SIZES.staff);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const response = await fetch(`/api/demo-content/wall?view=${inbox ? 'queue' : 'mine'}`, { cache: 'no-store', signal });
        if (!response.ok) throw new Error();
        const json: { items: Entry[] } = await response.json();
        if (!signal.aborted) { setPosts(json.items); setState('ready'); }
      } catch { if (!signal.aborted) setState('error'); }
    }
    void load();
    return () => controller.abort();
  }, [inbox, attempt]);

  function onSuccess(id: string) {
    setNotice(inbox ? 'Ответ отправлен автору.' : 'Запись отправлена психологу.');
    setPosts(items => inbox ? items.filter(item => item.id !== id)
      : items.map(item => item.id === id ? { ...item, status: 'sent' } : item));
  }

  if (state === 'loading') return <p role="status">Загружаем записи…</p>;
  if (state === 'error') return <p role="alert">Не удалось загрузить записи. <button type="button" onClick={() => {
    setState('loading'); setAttempt(value => value + 1);
  }}>Повторить</button></p>;
  return <>
    {notice && <p role="status">{notice}</p>}
    {!posts.length && <div className="staffCard">{inbox ? 'Нет записей, ожидающих ответа.' : 'Здесь появятся ваши сохранённые записи.'}</div>}
    <div className="staffFeed">{paged.pageItems.map(post =>
      <article className="staffCard" key={post.id}>
        <small>{inbox ? 'Ожидает ответа' : labels[post.status]} · {new Date(post.createdAt).toLocaleDateString('ru-RU')}</small>
        <p className="staffPreserveLines">{post.body}</p>
        {post.comment && <><h2>Ответ психолога</h2><p className="staffPreserveLines">{post.comment}</p></>}
        {(inbox || post.status === 'private') && <WallAction id={post.id} inbox={inbox} onSuccess={onSuccess} />}
      </article>
    )}</div>
    <Pagination {...paged} onPageChange={paged.setPage} label="записи раздела Накопилось" />
  </>;
}

function WallAction({ id, inbox, onSuccess }: { id: string; inbox: boolean; onSuccess: (id: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    if (busy || (inbox && !comment.trim())) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/demo-content/wall/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inbox ? { comment: comment.trim() } : { action: 'send' }),
      });
      if (response.status === 404) {
        setError('Запись уже обработана или недоступна. Обновите страницу.');
        return;
      }
      if (!response.ok) throw new Error();
      onSuccess(id);
    } catch { setError('Не удалось отправить. Попробуйте ещё раз.'); }
    finally { setBusy(false); }
  }
  if (!inbox && !confirming) return <button type="button" className="uiButton" onClick={() => setConfirming(true)}>Отправить психологу</button>;
  return <form className="staffForm" onSubmit={event => { event.preventDefault(); void submit(); }}>
    {inbox ? <>
      <label htmlFor={id}>Комментарий для автора</label>
      <textarea id={id} required maxLength={5000} disabled={busy} value={comment} onChange={event => setComment(event.target.value)} />
    </> : <p>Психологи увидят текст этой записи без вашего имени. Ответит один из них. Отправить запись?</p>}
    {error && <p role="alert">{error}</p>}
    <div className="staffActions">
      <button className="uiButton" disabled={busy || (inbox && !comment.trim())}>{busy ? 'Отправляем…' : inbox ? 'Отправить ответ' : 'Да, отправить'}</button>
      {!inbox && <button type="button" className="uiButtonSecondary" disabled={busy} onClick={() => setConfirming(false)}>Отмена</button>}
    </div>
  </form>;
}
