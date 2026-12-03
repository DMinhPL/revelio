'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';

export function WalletBalanceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      className="wallets__wallet-link font-medium hover:text-primary"
      href={href}
      scroll={false}
      onClick={(event) => {
        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
          window.dispatchEvent(new Event('wallet:select-history'));
        }
      }}
    >
      {children}
    </Link>
  );
}

export function WalletWorkspace({
  initialTab = 'history',
  history,
  management,
}: {
  initialTab?: 'history' | 'manage';
  history: ReactNode;
  management: ReactNode;
}) {
  const [tab, setTab] = useState(initialTab);
  const workspaceRef = useRef<HTMLElement>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const selectHistory = () => {
      setTab('history');
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(() => {
        requestAnimationFrame(() =>
          workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        );
        scrollTimerRef.current = null;
      }, 500);
    };
    window.addEventListener('wallet:select-history', selectHistory);
    return () => {
      window.removeEventListener('wallet:select-history', selectHistory);
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, []);

  return (
    <section
      ref={workspaceRef}
      id="wallets-history"
      className="wallets__workspace mt-8"
      aria-label="Wallet workspace"
    >
      <div
        className="wallets__tabs mb-4 flex gap-1 rounded-card bg-surface-muted p-1"
        role="tablist"
        aria-label="Wallet workspace"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'history'}
          className={clsx(
            'wallets__tab btn btn-ghost btn-sm',
            tab === 'history' && 'bg-white text-primary shadow-sm',
          )}
          onClick={() => setTab('history')}
        >
          History
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'manage'}
          className={clsx(
            'wallets__tab btn btn-ghost btn-sm',
            tab === 'manage' && 'bg-white text-primary shadow-sm',
          )}
          onClick={() => setTab('manage')}
        >
          Manage wallets
        </button>
      </div>
      <div role="tabpanel" hidden={tab !== 'history'}>
        {history}
      </div>
      <div role="tabpanel" hidden={tab !== 'manage'}>
        {management}
      </div>
    </section>
  );
}
