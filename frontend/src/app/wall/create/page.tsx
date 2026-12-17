import { PublicShell } from '@/modules/navigation/components/PublicShell';
import { SubmissionForm } from '@/modules/auth/components/SubmissionForm';
export default function CreateWallPage() {
  return <PublicShell activeHref="/wall"><div className="staffPage"><p className="staffKicker">Накопилось</p><h1>Новая запись</h1><p className="staffLead">Запись сохранится в вашем личном дневнике. Она будет видна только вам.</p><SubmissionForm kind="wall" /></div></PublicShell>;
}
