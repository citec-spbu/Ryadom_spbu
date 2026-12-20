'use client';

import { useRef, useState } from 'react';
import { ArticleContent } from '@/modules/education/components/ArticleContent';
import { isArticleUrl } from '@/modules/education/lib/article-markup';
import { getVideoSource } from '@/modules/video/source';

const marks = [
  { tag: 'strong', label: 'Жирный' },
  { tag: 'em', label: 'Курсив' },
  { tag: 'u', label: 'Подчёркнутый' },
] as const;

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export function ArticleBodyField({ id, body, onChange }: { id: string; body: string; onChange: (value: string) => void }) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');

  function insert(build: (selection: string) => string | undefined, asBlock = false) {
    const field = textarea.current;
    if (!field) return;
    const { selectionStart, selectionEnd } = field;
    const insertion = build(body.slice(selectionStart, selectionEnd));
    if (insertion === undefined) return;
    const start = asBlock ? selectionEnd : selectionStart;
    const next = body.slice(0, start) + insertion + body.slice(selectionEnd);
    if (next.length > field.maxLength) {
      setError('Форматирование превышает лимит в 5000 символов.');
      return;
    }
    setError('');
    onChange(next);
    requestAnimationFrame(() => {
      field.focus();
      const end = start + insertion.length;
      field.setSelectionRange(asBlock ? end : start, end);
    });
  }

  function insertUrl(image: boolean) {
    insert(selection => {
      const url = window.prompt(image ? 'Адрес изображения (http://, https:// или путь с /)' : 'Адрес ссылки (http://, https://, /, # или mailto:)')?.trim();
      if (!url) return;
      if (!isArticleUrl(url, image)) {
        setError('Укажите URL с http:// или https:// либо путь, начинающийся с /.');
        return;
      }
      const label = image ? window.prompt('Описание изображения', selection) : selection || window.prompt('Текст ссылки', url);
      if (label === null) return;
      const escapedUrl = escapeHtml(url);
      return image
        ? `<img src="${escapedUrl}" alt="${escapeHtml(label)}">`
        : `<a href="${escapedUrl}">${escapeHtml(label)}</a>`;
    });
  }

  function insertVideo() {
    insert(() => {
      const url = window.prompt('HTTPS-ссылка на MP4, YouTube, VK Видео или RUTUBE, до 2048 байт')?.trim();
      if (!url) return;
      if (!getVideoSource(url)) {
        setError('Укажите поддерживаемую HTTPS-ссылку на видео.');
        return;
      }
      return `\n\n::video ${url}\n\n`;
    }, true);
  }

  return <>
    <label htmlFor={id}>Текст статьи</label>
    <div className="staffActions" role="group" aria-label="Форматирование статьи">
      {marks.map(({ tag, label }) => (
        <button key={tag} type="button" className="uiButtonSecondary"
          onClick={() => insert(selection => `<${tag}>${selection || 'текст'}</${tag}>`)}>{label}</button>
      ))}
      <button type="button" className="uiButtonSecondary" onClick={() => insertUrl(false)}>Ссылка</button>
      <button type="button" className="uiButtonSecondary" onClick={() => insertUrl(true)}>Изображение</button>
      <button type="button" className="uiButtonSecondary" onClick={insertVideo}>Видео</button>
      <button type="button" className="uiButtonSecondary" onClick={() => insert(selection =>
        `<span style="font-weight: bold">${selection || 'текст'}</span>`)}>Вставить CSS</button>
      <button type="button" className="uiButtonSecondary" aria-pressed={preview} onClick={() => setPreview(!preview)}>Предпросмотр</button>
    </div>
    <textarea id={id} ref={textarea} value={body} onChange={event => {
      onChange(event.target.value);
      setError('');
    }} minLength={1} maxLength={5000} required rows={9} aria-describedby={`${id}-count`} />
    <small id={`${id}-count`}>{body.length}/5000 символов. От 1 до 5000 символов вместе с разметкой. Одних пробелов недостаточно.</small>
    {error && <p className="staffError" role="alert">{error}</p>}
    {preview && <section aria-label="Предпросмотр статьи"><ArticleContent body={body} /></section>}
  </>;
}
