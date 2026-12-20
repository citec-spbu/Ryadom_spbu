'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { RoleGate } from './RoleGate';
import { hasValidArticleVideos } from '@/modules/education/lib/article-video';
import { ArticleTagsField } from './ArticleTagsField';
import { parseArticleTags } from '@/modules/education/lib/article-tags';
import { ArticleBodyField } from './ArticleBodyField';

type SubmissionType = 'wall' | 'article';
export function SubmissionForm({ kind, onSubmitted }: { kind: SubmissionType; onSubmitted?: () => void }) {
  const isWall = kind === 'wall';
  const [title, setTitle] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [body, setBody] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const valid = body.trim().length >= 1 && body.trim().length <= 5000 && (isWall || (title.trim().length >= 1 && title.trim().length <= 160));
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valid || (!isWall && !accepted) || busy) { setError('Проверьте заполнение формы.'); return; }
    if (!isWall && !hasValidArticleVideos(body)) {
      setError('Проверьте ссылки в блоках видео.');
      return;
    }
    const tags = parseArticleTags(tagInput);
    if (!tags) { setError('Укажите до 8 тегов по 32 символа каждый.'); return; }
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/demo-content/${kind}`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, body, tags: isWall ? undefined : tags }),
      });
      if (!response.ok) throw new Error(response.status === 403 ? 'Недостаточно прав для отправки.' : 'Не удалось отправить текст.');
      setSent(true);
      onSubmitted?.();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Ошибка отправки.'); }
    finally { setBusy(false); }
  };
  return (
    <RoleGate role={isWall ? 'student' : 'consultant'}>
      {sent ? <div className="staffCard" role="status"><h2>{isWall ? 'Запись сохранена' : 'Отправлено на проверку'}</h2><p>{isWall ? 'Сейчас запись видна только вам. В дневнике можно отправить её психологу.' : 'Статья направлена на рецензирование и пока не опубликована.'}</p><Link className="uiButton" href={isWall ? '/wall' : '/psychoeducation'}>Вернуться в раздел</Link></div> :
      <form className="staffCard staffForm" onSubmit={event => void submit(event)} noValidate>
        {!isWall && <><label htmlFor="submission-title">Название статьи</label><input id="submission-title" value={title} onChange={event => setTitle(event.target.value)} minLength={1} maxLength={160} required aria-describedby="submission-title-help"/><small id="submission-title-help">От 1 до 160 символов, например «Как справиться с тревогой»</small></>}
        {!isWall && <ArticleTagsField id="submission-tags" value={tagInput} onChange={setTagInput} />}
        {isWall ? <>
          <label htmlFor="submission-body">Что вы хотите оставить здесь?</label>
          <textarea id="submission-body" value={body} onChange={event => setBody(event.target.value)} minLength={1} maxLength={5000} required rows={9} placeholder="Расскажите о том, что вас беспокоит, без личных данных…" />
          <small>{body.length}/5000 символов; минимум 1 непробельный символ</small>
        </> : <ArticleBodyField id="submission-body" body={body} onChange={setBody} />}
        {!isWall && <label className="staffCheckbox"><input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)}/><span>Согласен передать статью на клиническое рецензирование (обязательно).</span></label>}
        <p className="staffHint">Не указывайте имена, номера телефонов или другие персональные данные.</p>
        {error && <p className="staffError" role="alert">{error}</p>}
        <button type="submit" className="uiButton" disabled={busy || !valid || (!isWall && !accepted)}>{busy ? (isWall ? 'Сохраняем…' : 'Отправляем…') : (isWall ? 'Сохранить в дневнике' : 'Отправить на рецензирование')}</button>
      </form>}
    </RoleGate>
  );
}
