import { PublicShell } from '@/modules/navigation/components/PublicShell';
import { WallFeed } from '@/modules/auth/components/WallFeed';

export default function PsychologyInboxPage() {
  return <PublicShell><div className="staffPage">
    <p className="staffKicker">Накопилось</p>
    <h1>Записи студентов</h1>
    <p className="staffLead">Здесь только записи, которые студенты отправили психологам. После ответа запись исчезнет из очереди. Комментарий увидит только автор.</p>
    <WallFeed inbox />
  </div></PublicShell>;
}
