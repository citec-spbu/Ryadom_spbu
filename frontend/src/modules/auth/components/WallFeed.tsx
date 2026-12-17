'use client';
import { useEffect, useState } from 'react';
import { Pagination, PAGE_SIZES, usePaginatedItems } from '@/modules/ui/pagination/Pagination';
import { useAuth } from './AuthProvider';
import { RoleGate } from './RoleGate';

type Specialist = { id: string; displayName: string };
type Entry = {
  id: string; body: string; createdAt: string;
  psychologistId?: string; psychologist?: string; comment?: string;
};

export function WallFeed({ inbox = false }: { inbox?: boolean }) {
  const { user } = useAuth();
  return <RoleGate role={inbox ? 'psychologist' : 'student'}>
    <Journal key={user?.id} inbox={inbox} />
  </RoleGate>;
}

async function items<T>(view: string, signal: AbortSignal): Promise<T[]> {
  const response = await fetch(`/api/demo-content/wall?view=${view}`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error('unavailable');
  return (await response.json()).items;
}

function Journal({ inbox }: { inbox: boolean }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [specialists, setSpecialists] = useState<Specialist[]>([]);
  const [attempt, retry] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const paged = usePaginatedItems(entries, PAGE_SIZES.staff);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void items<Entry>(inbox ? 'inbox' : 'mine', signal).then(data => {
      if (!signal.aborted) { setEntries(data); setState('ready'); }
    }).catch(() => { if (!signal.aborted) setState('error'); });
    if (!inbox) void items<Specialist>('psychologists', signal).then(data => {
      if (!signal.aborted) setSpecialists(data);
    }).catch(() => { if (!signal.aborted) setSpecialists([]); });
    return () => controller.abort();
  }, [inbox, attempt]);

  if (state === 'loading') return <p role="status">Загружаем записи…</p>;
  if (state === 'error') return <p role="alert">Записи недоступны. <button onClick={() => retry(n => n + 1)}>Повторить</button></p>;
  if (!entries.length) return <p className="staffNotice">{inbox ? 'Вам пока не отправляли записи.' : 'В дневнике пока нет записей.'}</p>;
  return <><div className="staffFeed">{paged.pageItems.map(entry =>
    <JournalEntry key={entry.id} entry={entry} inbox={inbox} specialists={specialists}
      onChange={updated => setEntries(all => all.map(e => e.id === updated.id ? updated : e))} />
  )}</div><Pagination {...paged} onPageChange={paged.setPage} label="записи дневника" /></>;
}

function JournalEntry({ entry, inbox, specialists, onChange }: {
  entry: Entry; inbox: boolean; specialists: Specialist[]; onChange: (entry: Entry) => void;
}) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const selected = specialists.find(p => p.id === value);
  const send = async () => {
    if (busy || (inbox ? !value.trim() : !selected)) return;
    setBusy(true);
    setError(false);
    const change = inbox ? { comment: value.trim() } : { psychologistId: value };
    try {
      const response = await fetch(`/api/demo-content/wall/${encodeURIComponent(entry.id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change),
      });
      if (!response.ok) throw new Error('failed');
      onChange({ ...entry, ...change, psychologist: selected?.displayName ?? entry.psychologist });
    } catch { setError(true); }
    finally { setBusy(false); }
  };
  return <article className="staffCard staffForm">
    <small>{new Date(entry.createdAt).toLocaleString('ru-RU')}
      {!inbox && (entry.psychologistId ? ` · Психолог — ${entry.psychologist}` : ' · Только для вас')}
    </small>
    <p className="staffPreserveLines">{entry.body}</p>
    {entry.comment ? <div role="status">
      <strong>{inbox ? 'Ваш ответ' : 'Ответ психолога'}</strong>
      <p className="staffPreserveLines">{entry.comment}</p>
    </div> : !inbox && entry.psychologistId ? <p role="status">Отправлено психологу. Ответ появится здесь.</p>
      : !inbox && !specialists.length ? <small>Сейчас нет доступных психологов.</small>
      : <>
        {inbox ? <label>Комментарий автору
          <textarea rows={4} maxLength={5000} disabled={busy} value={value} onChange={e => setValue(e.target.value)} />
        </label> : <label>Поделиться записью
          <select disabled={busy} value={value} onChange={e => setValue(e.target.value)}>
            <option value="">Выберите психолога</option>
            {specialists.map(p => <option key={p.id} value={p.id}>{p.displayName}</option>)}
          </select>
        </label>}
        <button className="uiButton" type="button" disabled={busy || !value.trim()} onClick={() => void send()}>
          {busy ? 'Отправляем…' : inbox ? 'Отправить комментарий' : 'Отправить психологу'}
        </button>
        {error && <p role="alert">Не удалось отправить. Обновите страницу и попробуйте снова.</p>}
      </>}
  </article>;
}
