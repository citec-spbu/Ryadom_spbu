import { PublicShell } from '@/modules/navigation/components/PublicShell';
import { WallFeed } from '@/modules/auth/components/WallFeed';

export default function JournalInboxPage() {
  return <PublicShell activeHref="/moderation"><div className="staffPage">
    <p className="staffKicker">Накопилось</p>
    <h1>Записи для ответа</h1>
    <p className="staffLead">Здесь только записи, которые студенты отправили вам. Ответ увидит автор записи.</p>
    <WallFeed inbox />
  </div></PublicShell>;
}
