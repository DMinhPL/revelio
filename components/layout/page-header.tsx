import clsx from 'clsx';

export function PageHeader({
  title,
  subtitle,
  actions,
  className,
}: {
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={clsx('page-header mb-8 flex flex-wrap items-end justify-between gap-4', className)}
    >
      <div className="page-header__heading">
        <h1 className="page-header__title text-[34px] font-semibold leading-[1.2] tracking-[0.5px] text-heading">
          {title}
        </h1>
        {subtitle && (
          <div className="page-header__subtitle mt-1 text-[15px] text-app/50">{subtitle}</div>
        )}
      </div>
      {actions && (
        <div className="page-header__actions flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
}

/** `className` is appended (semantic name such as "wallets__balances"), not a replacement for the spacing. */
export function Section({
  title,
  actions,
  children,
  className,
}: {
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={clsx('section mb-10', className)}>
      <div className="section__header mb-3 flex items-center justify-between gap-3">
        <h2 className="section__title text-[19px] font-semibold tracking-[0.3px] text-heading">
          {title}
        </h2>
        {actions && <div className="section__actions">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={clsx(
        'empty-state rounded-card border border-dashed border-border-soft p-6 text-center text-[14px] text-ink-2/70',
        className,
      )}
    >
      {children}
    </div>
  );
}
