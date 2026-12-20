'use client';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { VideoUrlField } from '@/modules/video/VideoUrlField';
import { isOptionalVideoUrl } from '@/modules/video/source';
import { RoleGate } from '@/modules/auth/components/RoleGate';
import { practiceKindLabels } from '../lib/kinds';
import type { Practice, PracticeKind } from '../model/types';

const kinds = Object.entries(practiceKindLabels) as [PracticeKind, string][];
const lines = (value: string) => value.split('\n').map(s => s.trim()).filter(Boolean);

export function PracticeCreateForm({ editing, onSaved, onCancel }: {
  editing?: { id: string; practice: Practice };
  onSaved?: () => void;
  onCancel?: () => void;
} = {}) {
  const initial = editing?.practice;
  const urls = initial?.videoUrls?.length ? initial.videoUrls : initial?.videoUrl ? [initial.videoUrl] : [];
  const [title, setTitle] = useState(initial?.title ?? '');
  const [summary, setSummary] = useState(initial?.summary ?? '');
  const [videos, setVideos] = useState<{ id: number; url: string }[]>(() => urls.map((url, id) => ({ id, url })));
  const nextVideoId = useRef(urls.length);
  const [kind, setKind] = useState<PracticeKind>(initial?.kind ?? 'breathing');
  const [durationInput, setDurationInput] = useState(String(initial?.durationMinutes ?? 5));
  const duration = Number(durationInput);
  const [tags, setTags] = useState(initial?.tags.join(', ') ?? '');
  const [steps, setSteps] = useState(initial?.steps.join('\n') ?? '');
  const [beforeStart, setBeforeStart] = useState(initial?.beforeStart ?? '');
  const [important, setImportant] = useState(initial?.important ?? '');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const stepsList = lines(steps);
  const tagsList = tags.split(',').map(s => s.trim()).filter(Boolean);
  const valid = title.trim().length >= 1 && title.trim().length <= 120 &&
    summary.trim().length >= 1 && summary.trim().length <= 600 &&
    Number.isInteger(duration) && duration >= 1 && duration <= 60 &&
    stepsList.length >= 1 && stepsList.length <= 16 && stepsList.every(s => s.length <= 600) &&
    beforeStart.trim().length <= 2000 && important.trim().length <= 2000 &&
    videos.every(video => isOptionalVideoUrl(video.url)) && tagsList.length <= 8 && tagsList.every(s => s.length <= 32);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(editing ? `/api/demo-practices/${encodeURIComponent(editing.id)}/mine` : '/api/demo-practices', {
        method: editing ? 'PATCH' : 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
          title: title.trim(), summary: summary.trim(), kind, durationMinutes: duration,
          tags: tagsList, steps: stepsList, boundaries: initial?.boundaries ?? [],
          beforeStart: beforeStart.trim(), important: important.trim(),
          videoUrls: videos.map(video => video.url.trim()).filter(Boolean),
        }) });
      if (response.status === 413) throw new Error('Практика слишком большая. Сократите текст или количество ссылок.');
      if (!response.ok) throw new Error(response.status === 403 ? 'Недостаточно прав.' : 'Не удалось отправить практику.');
      if (editing) onSaved?.();
      else setSent(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Ошибка отправки.'); }
    finally { setBusy(false); }
  }
  return <RoleGate role="consultant">
    {sent ? <div className="staffCard" role="status">
      <h2>Практика отправлена на рецензирование</h2>
      <p>После одобрения она появится в каталоге практик.</p>
      <Link className="uiButton" href="/practices">Вернуться к практикам</Link>
    </div> : <form className="staffCard staffForm practiceCreateForm" onSubmit={e => void submit(e)}>
      <small>Заполните название, описание, тип, продолжительность и шаги. Одни пробелы не учитываются. Общий размер отправки — до 30 000 байт, включая ссылки и разметку.</small>
      <label htmlFor="practice-title">Название (1–120 символов)</label>
      <input id="practice-title" placeholder="Например, дыхание по квадрату" value={title} onChange={e => setTitle(e.target.value)} required minLength={1} maxLength={120}/>
      <label htmlFor="practice-summary">Краткое описание (1–600 символов)</label>
      <textarea id="practice-summary" placeholder="Опишите цель упражнения и кому оно подойдёт" value={summary} onChange={e => setSummary(e.target.value)} rows={3} minLength={1} maxLength={600} required />
      {videos.map((video, index) => <div className="staffForm" key={video.id}>
        <VideoUrlField id={`practice-video-${video.id}`} value={video.url}
          onChange={url => setVideos(current => current.map(item => item.id === video.id ? { ...item, url } : item))} />
        <button type="button" className="uiButtonSecondary" aria-label={`Удалить видео ${index + 1}`}
          onClick={() => setVideos(current => current.filter(item => item.id !== video.id))}>Удалить видео</button>
      </div>)}
      <button type="button" className="uiButtonSecondary" onClick={() => {
        const id = nextVideoId.current++;
        setVideos(current => [...current, { id, url: '' }]);
      }}>Добавить видео</button>
      <label htmlFor="practice-kind">Тип практики</label>
      <select id="practice-kind" value={kind} onChange={e => setKind(e.target.value as PracticeKind)}>
        {kinds.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select>
      <label htmlFor="practice-duration">Продолжительность, минут</label>
      <input id="practice-duration" type="number" min={1} max={60} required value={durationInput}
        onChange={e => setDurationInput(e.target.value)}/>
      <small className={Number.isInteger(duration) && duration >= 1 && duration <= 60 ? undefined : 'staffError'}>Введите целое число от 1 до 60, например 5.</small>
      <label htmlFor="practice-tags">Теги через запятую (необязательно, до 8 тегов по 32 символа)</label>
      <input id="practice-tags" value={tags} onChange={e => setTags(e.target.value)} placeholder="Тревога, отдых, учёба" minLength={1}/>
      {(tagsList.length > 8 || tagsList.some(tag => tag.length > 32)) &&
        <small role="alert" className="staffError">Сократите список до 8 тегов и каждый тег до 32 символов.</small>}
      <label htmlFor="practice-steps">Шаги выполнения (от 1 до 16, каждый с новой строки)</label>
      <textarea id="practice-steps" value={steps} onChange={e => setSteps(e.target.value)} rows={7} minLength={1} required
        placeholder={'Сядьте удобно\nОбратите внимание на дыхание\nВернитесь к обычным делам'} />
      <small aria-live="polite" className={stepsList.length > 16 || stepsList.some(step => step.length > 600) ? 'staffError' : undefined}>
        Шагов {stepsList.length} из 16. До 600 символов в каждом. Пустые строки не учитываются.
        {stepsList.map((step, index) => step.length > 600 ? ` Сократите шаг №${index + 1} на ${step.length - 600} симв.` : '')}
      </small>
      <label htmlFor="practice-before-start">Перед началом (необязательно, до 2000 символов)</label>
      <textarea id="practice-before-start" value={beforeStart} onChange={e => setBeforeStart(e.target.value)}
        rows={5} maxLength={2000} minLength={1} />
      <label htmlFor="practice-important">Важно (необязательно, до 2000 символов)</label>
      <textarea id="practice-important" value={important} onChange={e => setImportant(e.target.value)}
        rows={5} maxLength={2000} minLength={1} />
      {error && <p className="staffError" role="alert">{error}</p>}
      <button className="uiButton" type="submit" disabled={!valid || busy}>{busy ? 'Отправляем…' : 'Отправить на рецензирование'}</button>
      {onCancel && <button className="uiButtonSecondary" type="button" disabled={busy} onClick={onCancel}>Отмена</button>}
    </form>}
  </RoleGate>;
}
