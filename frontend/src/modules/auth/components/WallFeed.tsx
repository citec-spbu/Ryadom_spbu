'use client';
import { useEffect, useMemo, useState } from 'react';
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
  const [specialistQuery, setSpecialistQuery] = useState('');
  const [selectedSpecialistId, setSelectedSpecialistId] = useState('');
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const selected = specialists.find(person => person.id === selectedSpecialistId);
  const normalizedQuery = specialistQuery.trim().toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
  const matches = useMemo(() => {
    if (!normalizedQuery || selected) return [];
    return specialists.filter(person => person.id !== entry.psychologistId &&
      person.displayName.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').includes(normalizedQuery)
    ).slice(0, 8);
  }, [normalizedQuery, selected, specialists, entry.psychologistId]);
  const send = async (revoke = false) => {
    if (busy || (!revoke && (inbox ? !value.trim() : !selectedSpecialistId))) return;
    setBusy(true);
    setError(false);
    const change = revoke ? { action: 'revoke' } : inbox ? { comment: value.trim() } : { psychologistId: selectedSpecialistId };
    try {
      const response = await fetch(`/api/demo-content/wall/${encodeURIComponent(entry.id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change),
      });
      if (!response.ok) throw new Error('failed');
      window.dispatchEvent(new Event('ryadom:refresh'));
      onChange(inbox ? { ...entry, comment: value.trim() } : {
        ...entry, psychologistId: revoke ? undefined : selected?.id,
        psychologist: revoke ? undefined : selected?.displayName,
      });
      setChanging(false);
      setSpecialistQuery('');
      setSelectedSpecialistId('');
    } catch { setError(true); }
    finally { setBusy(false); }
  };
  return <article className="staffCard staffForm">
    <small>{new Date(entry.createdAt).toLocaleString('ru-RU')}
      {!inbox && (entry.psychologistId ? ` · Психолог — ${entry.psychologist}` : ' · Только для вас')}
    </small>
    <p className="staffPreserveLines">{entry.body}</p>
    {!inbox && entry.psychologistId && !entry.comment && <>
      <p role="status">До ответа можно отозвать запись или выбрать другого психолога. Прежний получатель потеряет доступ к записи, но мог уже прочитать её.</p>
      <div className="staffActions">
        <button type="button" className="uiButtonSecondary" disabled={busy} onClick={() => void send(true)}>Отозвать запись</button>
        <button type="button" className="uiButtonSecondary" disabled={busy} onClick={() => {
          setChanging(!changing);
          setSpecialistQuery('');
          setSelectedSpecialistId('');
          setError(false);
        }}>{changing ? 'Отменить выбор' : 'Сменить психолога'}</button>
      </div>
    </>}
    {entry.comment ? <div role="status" data-notice={!inbox ? `reply:${entry.id}` : undefined}>
      <strong>{inbox ? 'Ваш ответ' : 'Ответ психолога'}</strong>
      <p className="staffPreserveLines">{entry.comment}</p>
    </div> : !inbox && entry.psychologistId && !changing ? null
      : !inbox && !specialists.some(person => person.id !== entry.psychologistId) ? <small>Сейчас нет доступных психологов.</small>
      : <>
        {inbox ? <label>Комментарий автору (1–5000 символов, не только пробелы)
          <textarea rows={4} maxLength={5000} disabled={busy} value={value} onChange={e => setValue(e.target.value)} />
        </label> : <div className="journalSpecialistSearch">
          <label htmlFor={`psychologist-search-${entry.id}`}>Кому отправить запись? Введите имя и выберите одного психолога из результатов.</label>
          {selected ? <div className="journalSelectedSpecialist">
            <span>{selected.displayName}</span>
            <button type="button" disabled={busy} onClick={() => {
              setSelectedSpecialistId('');
              setSpecialistQuery('');
            }}>Изменить</button>
          </div> : <>
            <input
              id={`psychologist-search-${entry.id}`}
              type="search"
              autoComplete="off"
              placeholder="Начните вводить имя психолога"
              disabled={busy}
              value={specialistQuery}
              onChange={event => {
                setSpecialistQuery(event.target.value);
                setSelectedSpecialistId('');
              }}
              aria-controls={`psychologist-results-${entry.id}`}
              aria-expanded={matches.length > 0}
            />
            {normalizedQuery && <div className="journalSpecialistResults" id={`psychologist-results-${entry.id}`} role="list">
              {matches.length ? matches.map(person => <button
                type="button" role="listitem" key={person.id}
                onClick={() => {
                  setSelectedSpecialistId(person.id);
                  setSpecialistQuery(person.displayName);
                }}
              >{person.displayName}</button>) : <p role="status">Психолог не найден. Проверьте написание имени.</p>}
            </div>}
          </>}
        </div>}
        <button className="uiButton" type="button"
          disabled={busy || (inbox ? !value.trim() : !selectedSpecialistId)} onClick={() => void send()}>
          {busy ? 'Отправляем…' : inbox ? 'Отправить комментарий' : changing ? 'Перенаправить запись' : 'Отправить психологу'}
        </button>
      </>}
    {error && <p role="alert">Не удалось изменить запись. Обновите страницу и попробуйте снова.</p>}
  </article>;
}
