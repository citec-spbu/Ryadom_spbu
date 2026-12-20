import { PublicShell } from '@/modules/navigation/components/PublicShell';
import { MyArticles } from '@/modules/auth/components/MyArticles';

export default function MyArticlesPage() {
  return (
    <PublicShell activeHref="/psychoeducation">
      <MyArticles refreshKey={0} />
    </PublicShell>
  );
}
