import Link from 'next/link';
import { contentTypeLabels } from '../lib/contentType';
import type { MaterialPreview } from '../model/types';
import { generatedCoverUrl } from '../lib/generated-cover';

function formatReviewedAt(value: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(value));
}

export function MaterialCard({ material }: { material: MaterialPreview }) {
  return (
    <Link data-notice={`article:${material.slug}`} className="materialCard" href={`/psychoeducation/${material.slug}`}>
      <div className="materialCover">
        <img
          src={material.imageUrl || generatedCoverUrl(material)}
          alt={`Обложка материала «${material.title}»`}
          loading="lazy"
        />
      </div>

      <div className="materialCardBody">
        <div className="materialMeta">
          <span>{contentTypeLabels[material.type]}</span>
          <span aria-hidden="true">•</span>
          <span>{material.durationMinutes} мин</span>
        </div>

        <h2>{material.title}</h2>
        <p className="materialSummary">{material.summary}</p>

        <div className="tagList" aria-label="Теги материала">
          {material.tags.map((tag) => (
            <span className="tag" key={tag.slug} title={tag.name}>{tag.name}</span>
          ))}
        </div>

        {(material.author || material.reviewer || material.reviewedAt) && (
        <div className="cardReviewMeta">
          {material.author && <span>Автор: {material.author}</span>}
          {material.reviewer && <span>Рецензент: {material.reviewer}</span>}
          {material.reviewedAt && <span>Пересмотрено: {formatReviewedAt(material.reviewedAt)}</span>}
        </div>
        )}
      </div>
    </Link>
  );
}
