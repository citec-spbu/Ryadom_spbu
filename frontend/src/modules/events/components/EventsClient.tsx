'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { hasRole } from '@/modules/auth/model/types';
import { useAuth } from '@/modules/auth/components/AuthProvider';
import { EventCard } from './EventCard';
import { Pagination, PAGE_SIZES, usePaginatedItems } from '@/modules/ui/pagination/Pagination';
import { searchMeetings, searchStudents, sortMeetings,
  type EventUser, type StaffMeeting, type StudentMeeting } from '../model/types';

function StaffEvents({ userId }: { userId: string }) {
  const [meetings, setMeetings] = useState<StaffMeeting[]>([]);
  const [students, setStudents] = useState<EventUser[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [q, setQ] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const [sendToAll, setSendToAll] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [address, setAddress] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setState('loading');
    try {
      const response = await fetch('/api/demo-events?scope=created', { cache: 'no-store', signal });
      if (!response.ok) throw new Error('Не удалось загрузить встречи.');
      const data: { events: StaffMeeting[] } = await response.json();
      if (!signal?.aborted) {
        setMeetings(sortMeetings(data.events));
        setState('ready');
      }
    } catch { if (!signal?.aborted) setState('error'); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, userId]);

  const [directory, setDirectory] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const loadStudents = async () => {
    setDirectory('loading');
    try {
      const response = await fetch('/api/demo-events/students', { cache: 'no-store' });
      if (!response.ok) throw new Error('unavailable');
      setStudents((await response.json()).students);
      setDirectory('ready');
    } catch { setDirectory('error'); }
  };

  const visibleMeetings = useMemo(() => searchMeetings(meetings, q), [meetings, q]);
  const foundStudents = useMemo(() => searchStudents(students, studentQuery), [students, studentQuery]);
  const pagedMeetings = usePaginatedItems(visibleMeetings, PAGE_SIZES.staff, q);
  const pagedStudents = usePaginatedItems(foundStudents, PAGE_SIZES.students, studentQuery);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!sendToAll && !selected.length) { setNotice('Выберите хотя бы одного студента.'); return; }
    setBusy(true); setNotice('');
    try {
      const response = await fetch('/api/demo-events', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, date, time, address, sendToAll, studentIds: sendToAll ? [] : selected }),
      });
      if (!response.ok) {
        const body: { error?: string } = await response.json().catch(() => ({}));
        throw new Error(body.error === 'past_meeting' ? 'Укажите будущие дату и время по Москве.'
          : body.error === 'invalid_students' ? 'Выбранный пользователь больше не имеет роль студента.'
          : 'Проверьте заполнение полей и попробуйте ещё раз.');
      }
      const result: { event: StaffMeeting } = await response.json();
      setMeetings(current => sortMeetings([...current, result.event]));
      setTitle(''); setDate(''); setTime(''); setAddress(''); setSelected([]); setSendToAll(false); setStudentQuery('');
      setShowForm(false);
      setNotice('Встреча создана. Студенты увидят её в своих напоминаниях.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Не удалось создать встречу.'); }
    finally { setBusy(false); }
  };

  const remove = async (id: string) => {
    setRemovingId(id); setNotice('');
    try {
      const response = await fetch(`/api/demo-events/${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin' });
      if (!response.ok) throw new Error('Не удалось удалить встречу. Обновите список и попробуйте ещё раз.');
      setMeetings(current => current.filter(meeting => meeting.id !== id));
      setNotice('Встреча удалена у всех участников.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Ошибка удаления.'); }
    finally { setRemovingId(null); }
  };

  return <div className="meetingLayout">
    <div className="meetingToolbar"><h2>Мои встречи</h2>
      <button type="button" className="uiButton" onClick={() => setShowForm(v => !v)}>
        {showForm ? 'Закрыть форму' : 'Добавить событие'}
      </button>
    </div>
    <p className="staffHint">Показаны только события, созданные вами. Время встреч — московское (СПбГУ).</p>
    {notice && <p className="meetingNotice" role="status">{notice}</p>}
    {showForm && <form onSubmit={e => void submit(e)} className="meetingForm staffCard">
      <h2>Новая встреча</h2>
      <label htmlFor="meeting-title">Заголовок встречи (1–160 символов)</label>
      <input required minLength={1} maxLength={160} id="meeting-title" value={title} onChange={e => setTitle(e.target.value)} placeholder="Например, консультация по адаптации" />
      <div className="meetingFormTwo">
        <div><label htmlFor="meeting-date">Дата</label><input required type="date" min="2020-01-01" max="2100-12-31" id="meeting-date" value={date} onChange={e => setDate(e.target.value)} /></div>
        <div><label htmlFor="meeting-time">Время (МСК)</label><input required type="time" id="meeting-time" value={time} onChange={e => setTime(e.target.value)} /></div>
      </div>
      <small>Все поля обязательны. Укажите дату до конца 2100 года и время по Москве, не раньше текущей минуты.</small>
      <label htmlFor="meeting-address">Адрес встречи (1–300 символов)</label>
      <input required minLength={1} maxLength={300} id="meeting-address" value={address} onChange={e => setAddress(e.target.value)} placeholder="Адрес, аудитория или ссылка на онлайн-встречу" />
      <fieldset className="meetingStudents">
        <legend>Приглашения ({sendToAll ? 'все студенты' : selected.length})</legend>
        <p className="staffHint">Выберите от 1 до 100 студентов или нажмите «Отправить всем».</p>
        {!sendToAll && selected.length > 100 && <p role="alert" className="staffError">Уберите лишних студентов или отправьте приглашение всем.</p>}
        <button type="button" className="uiButtonSecondary" disabled={busy}
          aria-pressed={sendToAll} onClick={() => setSendToAll(v => !v)}>
          {sendToAll ? 'Выбрать вручную' : 'Отправить всем'}
        </button>
        {sendToAll ? <p role="status">Приглашение получат все студенты после создания события.</p> : <>
        {(directory === 'idle' || directory === 'error') && <button type="button" className="uiButtonSecondary"
          onClick={() => void loadStudents()}>{directory === 'idle' ? 'Выбрать студентов' : 'Повторить загрузку'}</button>}
        {directory === 'ready' && <>
        <label htmlFor="student-search">Поиск по ФИ или логину</label>
        <input id="student-search" type="search" value={studentQuery} onChange={e => setStudentQuery(e.target.value)} placeholder="Имя, фамилия или student.demo" autoComplete="off" />
        </>}
        {directory === 'loading' && <p role="status">Загружаем список студентов…</p>}
        {directory === 'error' && <p role="alert">Не удалось получить список студентов.</p>}
        {directory === 'ready' && <div className="meetingStudentsList">
          {foundStudents.length === 0 && <p>Студенты не найдены.</p>}
          {pagedStudents.pageItems.map(student => <label className="meetingStudent" key={student.id}>
            <input type="checkbox" checked={selected.includes(student.id)} onChange={e =>
              setSelected(current => e.target.checked ? [...current, student.id] : current.filter(id => id !== student.id))
            } />
            <span><strong>{student.displayName}</strong><small>{student.username}</small></span>
          </label>)}
        </div>}
        {directory === 'ready' && <Pagination {...pagedStudents} onPageChange={pagedStudents.setPage} label="выбор студентов" />}
        </>}
      </fieldset>
      <button className="uiButton meetingSave" type="submit" disabled={busy || state !== 'ready' || (!sendToAll && (!selected.length || selected.length > 100))}>
        {busy ? 'Сохраняем…' : sendToAll ? 'Создать и отправить всем' : 'Отправить приглашения'}
      </button>
    </form>}
    <label className="meetingSearchLabel" htmlFor="events-search">Поиск по событиям</label>
    <input className="meetingSearch" id="events-search" type="search" value={q} onChange={e => setQ(e.target.value)}
      placeholder="Название, дата, время или адрес" />
    {state === 'loading' && <p role="status">Загружаем события…</p>}
    {state === 'error' && <div role="alert">Встречи временно недоступны. <button type="button" onClick={() => void load()}>Повторить</button></div>}
    {state === 'ready' && <>
      <p className="meetingCount">Найдено: {visibleMeetings.length}. Сортировка: по дате и времени, сначала ближайшие.</p>
      {visibleMeetings.length === 0 ? <p className="staffNotice">{q ? 'По запросу встречи не найдены.' : 'Вы ещё не создавали встречи.'}</p>
        : <div className="meetingList">{pagedMeetings.pageItems.map(event => <EventCard key={event.id} event={event} onRemove={id => void remove(id)} removeBusy={removingId !== null} />)}</div>}
      <Pagination {...pagedMeetings} onPageChange={pagedMeetings.setPage} label="созданные встречи" />
    </>}
  </div>;
}

function StudentEvents({ userId }: { userId: string }) {
  const [events, setEvents] = useState<StudentMeeting[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [q, setQ] = useState('');
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/demo-events?scope=assigned', { signal: controller.signal, cache: 'no-store' })
      .then(async response => { if (!response.ok) throw new Error('unavailable'); return response.json() as Promise<{events: StudentMeeting[]}>; })
      .then(data => { if (!controller.signal.aborted) { setEvents(sortMeetings(data.events)); setStatus('ready'); } })
      .catch(() => { if (!controller.signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [userId]);
  const visible = useMemo(() => searchMeetings(events, q), [events, q]);
  const paged = usePaginatedItems(visible, PAGE_SIZES.staff, q);
  const register = async (id: string) => {
    setRemovingId(id); setNotice('');
    try {
      const response = await fetch(`/api/demo-events/${encodeURIComponent(id)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      if (!response.ok) throw new Error();
      setEvents(current => current.map(e => e.id === id ? { ...e, registered: true } : e));
      setNotice('Вы записаны на встречу.');
    } catch { setNotice('Не удалось записаться. Проверьте, что встреча ещё доступна.'); }
    finally { setRemovingId(null); }
  };
  const remove = async (id: string, decline: boolean) => {
    setRemovingId(id); setNotice('');
    try {
      const query = decline ? 'scope=assigned&decline=true' : 'scope=assigned';
      const response = await fetch(`/api/demo-events/${encodeURIComponent(id)}?${query}`, { method: 'DELETE', credentials: 'same-origin' });
      if (!response.ok) throw new Error('Не удалось изменить участие. Обновите список встреч.');
      setEvents(current => decline ? current.filter(event => event.id !== id)
        : current.map(event => event.id === id ? { ...event, registered: false } : event));
      setNotice(decline ? 'Приглашение отклонено.' : 'Участие отменено. До начала встречи можно записаться снова.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Ошибка отмены.'); }
    finally { setRemovingId(null); }
  };
  return <div className="meetingLayout">
    <h2>Мои встречи</h2><p className="staffHint">Выберите встречу и нажмите «Записаться». Организатор увидит ваше имя и логин. Время московское.</p>
    {notice && <p role="status" className="meetingNotice">{notice}</p>}
    <label className="meetingSearchLabel" htmlFor="assigned-events-search">Поиск по названию, дате, времени и адресу</label>
    <input className="meetingSearch" id="assigned-events-search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Найти встречу" />
    {status === 'loading' && <p role="status">Загружаем напоминания…</p>}
    {status === 'error' && <p role="alert">Не удалось загрузить встречи.</p>}
    {status === 'ready' && <>
      <p className="meetingCount">Найдено: {visible.length}. По дате и времени — хронологически.</p>
      {visible.length === 0 ? <p className="staffNotice">{q ? 'Ничего не найдено.' : 'У вас пока нет приглашений.'}</p>
        : <div className="meetingList">{paged.pageItems.map(event => <EventCard key={event.id + String(event.registered)} event={event} onRegister={register} onRemove={id => void remove(id, !event.registered)} removeBusy={removingId !== null} removeLabel={event.registered ? 'Отменить участие' : 'Отклонить приглашение'} />)}</div>}
      <Pagination {...paged} onPageChange={paged.setPage} label="назначенные встречи" />
    </>}
  </div>;
}

export function EventsClient() {
  const { user, status } = useAuth();
  const [scope, setScope] = useState<'created' | 'assigned'>('created');
  if (status === 'loading') return <p role="status">Проверяем доступ…</p>;
  if (status === 'error') return <p role="alert">Не удалось проверить авторизацию.</p>;
  if (!user) return <div className="staffNotice"><p>Войдите, чтобы увидеть назначенные встречи.</p>
    <Link className="uiButton" href="/auth/sso?returnTo=%2Fevents">Войти через СПбГУ</Link></div>;
  const canManage = hasRole(user, 'psychologist') || hasRole(user, 'consultant');
  const canAttend = hasRole(user, 'student');
  if (!canManage && !canAttend) {
    return <p className="staffNotice">Для просмотра встреч необходима роль студента, психолога или консультанта.</p>;
  }
  const showCreated = canManage && (!canAttend || scope === 'created');
  return <>
    {canManage && canAttend && <div className="staffActions" role="group" aria-label="Список встреч">
      <button type="button" className={showCreated ? 'uiButton' : 'uiButtonSecondary'}
        aria-pressed={showCreated} onClick={() => setScope('created')}>Созданные встречи</button>
      <button type="button" className={showCreated ? 'uiButtonSecondary' : 'uiButton'}
        aria-pressed={!showCreated} onClick={() => setScope('assigned')}>Назначенные встречи</button>
    </div>}
    {showCreated ? <StaffEvents key={user.id} userId={user.id} /> : <StudentEvents key={user.id} userId={user.id} />}
  </>;
}
