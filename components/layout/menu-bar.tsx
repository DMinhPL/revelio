'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut, Sparkles, TriangleAlert } from 'lucide-react';
import { navTitle } from './nav';

/** Thin floating glass bar (macOS menu bar): brand + current page on the left, account on the right. */
export function MenuBar({
  email,
  warnings,
  logout,
}: {
  email: string;
  warnings: number;
  logout: () => Promise<void>;
}) {
  const title = navTitle(usePathname());
  return (
    <header className="menu-bar glass glass-refract">
      <div className="menu-bar__left">
        <Link href="/dashboard" className="menu-bar__brand">
          <span className="menu-bar__logo" aria-hidden>
            <Sparkles strokeWidth={2.2} />
          </span>
          Revelio
        </Link>
        {title && <span className="menu-bar__title">{title}</span>}
      </div>
      <div className="menu-bar__right">
        {warnings > 0 && (
          <Link
            href="/manage/import"
            className="menu-bar__warnings"
            title={`${warnings} item(s) need attention`}
          >
            <TriangleAlert aria-hidden />
            {warnings}
          </Link>
        )}
        <span className="menu-bar__email">{email}</span>
        <form action={logout} className="menu-bar__logout">
          <button type="submit" className="menu-bar__logout-button">
            <LogOut aria-hidden />
            Sign out
          </button>
        </form>
      </div>
    </header>
  );
}
