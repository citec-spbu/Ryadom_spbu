import { PublicShell } from '@/modules/navigation/components/PublicShell';
import { RoleLink } from '@/modules/auth/components/RoleLink';
import { WallFeed } from '@/modules/auth/components/WallFeed';
export default function WallPage() {
  return <PublicShell activeHref="/wall"><div className="staffPage">
    <p className="staffKicker">Личный дневник</p><h1>Накопилось</h1>
    <p className="staffLead">Записи видны только вам. Вы можете выбрать психолога и отправить ему отдельную запись для комментария.</p>
    <div className="staffContextAction"><RoleLink role="student" href="/wall/create">Добавить запись</RoleLink></div>
    <WallFeed />
  </div></PublicShell>;
}
