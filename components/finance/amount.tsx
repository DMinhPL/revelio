import clsx from 'clsx';
import { formatVnd } from '@/core/domain/format';
import type { MoneyLike } from '@/core/domain/money';
import { toBig } from '@/core/domain/money';

/**
 * Money as text. Expenses in ink with a minus sign (as in the design); income in
 * --success-text with "+". `tone="plain"` keeps everything in ink (balances).
 */
export function Amount({
  value,
  tone = 'flow',
  className,
}: {
  value: MoneyLike;
  tone?: 'flow' | 'plain' | 'debt';
  className?: string;
}) {
  const v = toBig(value);
  return (
    <span
      className={clsx(
        'amount num whitespace-nowrap',
        v > 0n ? 'amount--positive' : v < 0n ? 'amount--negative' : 'amount--zero',
        tone === 'flow' && v > 0n && 'text-success-text',
        tone === 'debt' && v > 0n && 'text-danger',
        className,
      )}
    >
      {formatVnd(v, { sign: tone === 'flow' })}
    </span>
  );
}

export function Dot({ color, size = 10 }: { color?: string | null; size?: number }) {
  return (
    <span
      className="dot inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, background: color ?? '#8A94A6' }}
    />
  );
}

/** 48px group-color circle from the design, with the category's initial as glyph. */
export function CategoryIcon({ color, label }: { color?: string | null; label?: string | null }) {
  return (
    <span
      className="category-icon flex size-10 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold text-white"
      style={{ background: color ?? '#8A94A6' }}
      aria-hidden
    >
      {(label ?? '?').slice(0, 1).toUpperCase()}
    </span>
  );
}

export function Kpi({
  label,
  value,
  hint,
  tone = 'plain',
  className,
}: {
  label: string;
  value: MoneyLike;
  hint?: React.ReactNode;
  tone?: 'plain' | 'debt';
  className?: string;
}) {
  return (
    <div className={clsx('kpi rounded-card bg-surface-muted p-4', className)}>
      <div className="kpi__label label-sm">{label}</div>
      <div className="kpi__value mt-1 text-[22px] font-semibold text-heading">
        <Amount value={value} tone={tone} />
      </div>
      {hint && <div className="kpi__hint mt-1 text-[12px] text-ink-2/70">{hint}</div>}
    </div>
  );
}

/** "Where your money go?" bar: spent ÷ budget, green → orange at 80% → red over 100%. */
export function ProgressBar({ value, max, color }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  const fill =
    color ??
    (pct > 100
      ? 'var(--color-danger)'
      : pct >= 80
        ? 'var(--color-warning)'
        : 'var(--color-success)');
  return (
    <div
      className="progress-bar h-[5px] w-full overflow-hidden rounded-bar bg-track"
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="progress-bar__fill h-full rounded-bar"
        style={{ width: `${Math.min(pct, 100)}%`, background: fill }}
      />
    </div>
  );
}

export function TypeBadge({ type }: { type: string }) {
  const map: Record<string, string> = {
    expense: 'bg-track text-ink-2',
    income: 'bg-success/15 text-success-text',
    transfer: 'bg-primary/10 text-primary',
    card_payment: 'bg-cat-debt/10 text-cat-debt',
    adjustment: 'bg-warning/15 text-[#a65800]',
  };
  const label: Record<string, string> = { card_payment: 'card pay', adjustment: 'adjust' };
  return (
    <span
      className={clsx(
        'type-badge',
        `type-badge--${type.replace('_', '-')}`,
        'rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.5px]',
        map[type],
      )}
    >
      {label[type] ?? type}
    </span>
  );
}
