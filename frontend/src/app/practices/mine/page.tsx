import { PublicShell } from '@/modules/navigation/components/PublicShell';
import { MyPractices } from '@/modules/practices/components/MyPractices';
import '@/app/(public)/practices/practices.css';

export default function MyPracticesPage() {
  return <PublicShell activeHref="/practices" mainClassName="route-practices">
    <MyPractices />
  </PublicShell>;
}
