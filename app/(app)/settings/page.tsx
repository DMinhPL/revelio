import { requirePageUser } from '@/core/auth';
import { SettingsView } from '@/screens/settings/view';

export const metadata = { title: 'Settings' };

export default async function Page() {
  const user = await requirePageUser();
  return <SettingsView email={user.email} />;
}
