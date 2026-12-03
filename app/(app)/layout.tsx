import { requirePageUser } from '@/core/auth';
import { logout } from '@/core/actions/auth';
import { getWarningCount } from '@/core/queries/summary';
import { MenuBar } from '@/components/layout/menu-bar';
import { Dock } from '@/components/layout/dock';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  const warnings = await getWarningCount().catch(() => 0);
  return (
    <div className="app-shell">
      <MenuBar email={user.email} warnings={warnings} logout={logout} />
      <main className="app-shell__content">
        {/* Glass on its own layer: backdrop-filter on <main> would trap fixed/blurred descendants. */}
        <div className="app-shell__window glass glass-window" aria-hidden />
        {children}
      </main>
      <Dock />
    </div>
  );
}
