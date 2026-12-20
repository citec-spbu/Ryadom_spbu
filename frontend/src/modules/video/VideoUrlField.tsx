import { isOptionalVideoUrl, maxVideoUrlLength } from './source';

export function VideoUrlField({ id, value, onChange }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const valid = isOptionalVideoUrl(value);
  return <>
    <label htmlFor={id}>Ссылка на видео (необязательно)</label>
    <input
      id={id}
      type="url"
      value={value}
      onChange={event => onChange(event.target.value)}
      maxLength={maxVideoUrlLength}
      aria-invalid={!valid || undefined}
      aria-describedby={`${id}-help`}
    />
    <small id={`${id}-help`} className={valid ? undefined : 'staffError'}>
      Укажите HTTPS-ссылку на MP4, YouTube, VK Видео или RUTUBE. До {maxVideoUrlLength} байт, например https://example.org/video.mp4.
    </small>
  </>;
}
