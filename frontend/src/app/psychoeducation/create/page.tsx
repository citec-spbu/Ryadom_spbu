import Link from 'next/link';
import { PublicShell } from '@/modules/navigation/components/PublicShell';
import { ArticleWorkspace } from '@/modules/auth/components/ArticleWorkspace';

export default function CreateArticlePage() {
  return (
    <PublicShell activeHref="/psychoeducation">
      <div className="staffPage">
        <div className="myArticles">
          <Link className="backLink" href="/psychoeducation">← Назад в психопросвет</Link>
        </div>
        <h1>Добавить статью</h1>
        <p className="staffLead">Материал будет доступен читателям только после рецензирования и последующей публикации.</p>
        <ArticleWorkspace />
      </div>
    </PublicShell>
  );
}
