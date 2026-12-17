import { PublicShell } from '@/modules/navigation/components/PublicShell';
import { RoleLink } from '@/modules/auth/components/RoleLink';
import { WallFeed } from '@/modules/auth/components/WallFeed';
export default function WallPage() {
  return <PublicShell activeHref="/wall"><div className="staffPage">
    <p className="staffKicker">Личные записи</p><h1>Накопилось</h1>
    <p className="staffLead">По умолчанию записи видите только вы. Чтобы получить комментарий, отправьте выбранную запись психологам.</p>
    <div className="staffContextAction"><RoleLink role="student" href="/wall/create">Новая запись</RoleLink></div>
    <WallFeed />
  </div></PublicShell>;
}
