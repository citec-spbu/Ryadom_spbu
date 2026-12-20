'use client';
import { useEffect, useState } from 'react';
import { formatEventDate, meetingSortKey, nowInSpbuTimeZone, type MeetingView, type StaffMeeting, type EventUser } from '../model/types';

export function EventCard({ event, onRegister, onRemove, removeBusy = false, removeLabel = 'Удалить встречу' }: {
  event: MeetingView;
  onRegister?: (id: string) => void;
  onRemove?: (id: string) => void;
  removeBusy?: boolean;
  removeLabel?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [, , day] = event.date.split('-');
  const monthName = new Intl.DateTimeFormat('ru-RU', { month: 'short', timeZone: 'UTC' })
    .format(new Date(`${event.date}T12:00:00Z`)).replace('.', '');
  return <article className="meetingCard" data-notice={'registered' in event && !event.registered ? `event:${event.id}` : undefined}>
    <div className="meetingDateBadge" aria-label={formatEventDate(event.date)}>
      <strong>{day}</strong><span>{monthName}</span>
    </div>
    <div className="meetingCardContent">
      <h3>{event.title}</h3>
      <p className="meetingDetails"><time dateTime={`${event.date}T${event.time}`}>{event.time} · {formatEventDate(event.date)}</time></p>
      <p className="meetingDetails">{event.address}</p>
      {'invitedCount' in event ? <Attendees event={event} /> : event.registered ? <p>Вы записаны</p>
        : meetingSortKey(event) <= nowInSpbuTimeZone() ? <p>Запись закрыта</p>
        : !onRegister && <p>Приглашение</p>}
      <div className="meetingCardActions">
        {'registered' in event && !event.registered && !confirming && onRegister &&
          meetingSortKey(event) > nowInSpbuTimeZone() &&
          <button type="button" className="uiButton" disabled={removeBusy}
            onClick={() => onRegister(event.id)}>Записаться</button>}
        {onRemove && <>
        {!confirming ? <button type="button" className="uiButtonSecondary" disabled={removeBusy} onClick={() => setConfirming(true)}>{removeLabel}</button>
          : <div className="meetingRemoveConfirm">
            <p>{removeLabel === 'Удалить встречу' ? 'Удалить встречу для всех участников?' : 'registered' in event && event.registered ? 'Отменить ваше участие во встрече?' : 'Отклонить приглашение?'}</p>
            <div className="staffActions">
              <button type="button" className="uiButton" disabled={removeBusy} onClick={() => onRemove(event.id)}>{removeBusy ? 'Удаляем…' : 'Подтвердить'}</button>
              <button type="button" className="uiButtonSecondary" disabled={removeBusy} onClick={() => setConfirming(false)}>Отмена</button>
            </div>
          </div>}
        </>}
      </div>
    </div>
  </article>;
}

function Attendees({ event }: { event: StaffMeeting }) {
  const [offset, setOffset] = useState<number | null>(null);
  const [page, setPage] = useState<EventUser[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (offset === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    void fetch(`/api/demo-events/${encodeURIComponent(event.id)}?offset=${offset}`, { cache: 'no-store', signal })
      .then(async response => {
        if (!response.ok) throw new Error('unavailable');
        return response.json() as Promise<{ participants: EventUser[] }>;
      })
      .then(data => { if (!signal.aborted) setPage(data.participants); })
      .catch(() => { if (!signal.aborted) setError(true); });
    return () => controller.abort();
  }, [event.id, offset]);
  const show = (next: number | null) => {
    setError(false);
    setPage(null);
    setOffset(next);
  };
  return <div className="meetingAttendees">
    <p>Приглашено — {event.invitedCount}. Записались — {event.registeredCount}.</p>
    {event.registeredCount > 0 && <button type="button" className="uiButtonSecondary"
      aria-expanded={offset !== null} onClick={() => show(offset === null ? 0 : null)}>
      {offset === null ? 'Показать записавшихся' : 'Скрыть список'}
    </button>}
    {offset !== null && (error ? <p role="alert">Не удалось загрузить список.</p>
      : !page ? <p role="status">Загружаем список…</p> : <>
        <ul>{page.map(person => <li key={person.id}>{person.displayName} ({person.username})</li>)}</ul>
        <div className="staffActions">
          {offset > 0 && <button type="button" onClick={() => show(offset - 50)}>Назад</button>}
          {offset + page.length < event.registeredCount && page.length === 50 &&
            <button type="button" onClick={() => show(offset + 50)}>Далее</button>}
        </div>
      </>)}
  </div>;
}
