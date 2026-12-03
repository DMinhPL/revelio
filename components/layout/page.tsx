import clsx from 'clsx';

/**
 * Main card content with an optional right panel (translucent glass, 350px — plan §8b.1).
 * `className` is the screen's semantic block name, e.g. "wallets".
 */
export function Page({
  children,
  aside,
  className,
}: {
  children: React.ReactNode;
  aside?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx('page flex min-h-full', className)}>
      <div className="page__main min-w-0 flex-1 px-6 py-8 lg:px-12 lg:py-10">{children}</div>
      {aside && (
        <aside className="page__aside hidden w-[350px] shrink-0 bg-surface-muted px-8 py-10 xl:block">
          {aside}
        </aside>
      )}
    </div>
  );
}
