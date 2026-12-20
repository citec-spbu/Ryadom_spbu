export function ArticleTagsField({ id, value, onChange }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return <>
    <label htmlFor={id}>Теги статьи</label>
    <input id={id} value={value} onChange={event => onChange(event.target.value)}
      placeholder="Стресс, Сон" aria-describedby={id + '-help'} />
    <small id={id + '-help'}>Через запятую, до 8 тегов по 32 символа каждый</small>
  </>;
}
