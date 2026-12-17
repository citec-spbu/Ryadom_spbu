'use client';
import { useState } from 'react';
import { formatEventDate, meetingSortKey, nowInSpbuTimeZone, type MeetingView } from '../model/types';

export function EventCard({ event, onRegister, onRemove, removeBusy = false, removeLabel = 'Удалить встречу' }: {
  event: MeetingView;
  onRegister?: (id: string) => void;
  onRemove?: (id: string) => void;
  removeBusy?: boolean;
  removeLabel?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const registered = 'participants' in event ? event.participants.filter(p => p.registered) : [];
  const [, , day] = event.date.split('-');
  const monthName = new Intl.DateTimeFormat('ru-RU', { month: 'short', timeZone: 'UTC' })
    .format(new Date(`${event.date}T12:00:00Z`)).replace('.', '');
  return <article className="meetingCard">
    <div className="meetingDateBadge" aria-label={formatEventDate(event.date)}>
      <strong>{day}</strong><span>{monthName}</span>
    </div>
    <div className="meetingCardContent">
      <h3>{event.title}</h3>
      <p className="meetingDetails"><time dateTime={`${event.date}T${event.time}`}>{event.time} · {formatEventDate(event.date)}</time></p>
      <p className="meetingDetails">{event.address}</p>
      {'participants' in event ? <div className="meetingAttendees">
        <p>Приглашено — {event.participants.length}</p>
        <p><strong>Записались ({registered.length})</strong> {registered.map(p => `${p.displayName} (${p.username})`).join(', ') || 'Пока никто'}</p>
      </div> : event.registered ? <p>Вы записаны</p>
        : meetingSortKey(event) <= nowInSpbuTimeZone() ? <p>Запись закрыта</p>
        : onRegister ? <button type="button" className="uiButton" disabled={removeBusy || confirming}
          onClick={() => onRegister(event.id)}>Записаться</button> : <p>Приглашение</p>}
      {onRemove && <div className="meetingCardActions">
        {!confirming ? <button type="button" className="uiButtonSecondary" disabled={removeBusy} onClick={() => setConfirming(true)}>{removeLabel}</button>
          : <div className="meetingRemoveConfirm">
            <p>{removeLabel === 'Удалить встречу' ? 'Удалить встречу для всех участников?' : 'registered' in event && event.registered ? 'Отменить ваше участие во встрече?' : 'Отклонить приглашение?'}</p>
            <div className="staffActions">
              <button type="button" className="uiButton" disabled={removeBusy} onClick={() => onRemove(event.id)}>{removeBusy ? 'Удаляем…' : 'Подтвердить'}</button>
              <button type="button" className="uiButtonSecondary" disabled={removeBusy} onClick={() => setConfirming(false)}>Отмена</button>
            </div>
          </div>}
      </div>}
    </div>
  </article>;
}
