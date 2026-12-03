'use client';

import Link from 'next/link';
import { Eye, EyeOff } from 'lucide-react';
import { createContext, useContext, useSyncExternalStore } from 'react';
import clsx from 'clsx';
import type { CardStatus, Checklist, Summary, WalletBalance } from '@/core/queries/summary';
import type { DaySpend, GroupSpend, MonthOverview } from '@/core/queries/reports';
import type { LedgerRow } from '@/core/queries/transactions';
import type { BudgetVsActual } from '@/core/queries/budgets';
import type { CategoryOption, SubscriptionRow, WalletOption } from '@/core/queries/catalog';
import { createTransaction, suggestCategory } from '@/core/actions/transactions';
import { Dialog } from '@/components/layout/dialog';
import { QuickAdd } from '@/screens/expenses/components/quick-add';
import { Page } from '@/components/layout/page';
import { Empty, PageHeader, Section } from '@/components/layout/page-header';
import {
  Amount as BaseAmount,
  CategoryIcon,
  ProgressBar,
  TypeBadge,
} from '@/components/finance/amount';
import { Button } from '@/components/ui';
import { DailyBars } from '@/components/charts/daily-bars';
import { formatDate, formatPct, formatVnd } from '@/core/domain/format';
import { MONTHS_LONG, daysInMonth, isoDate, parts } from '@/core/domain/dates';
import { savingsRate } from '@/core/domain/calc';
import { sumBig, toBig } from '@/core/domain/money';
import type { MoneyLike } from '@/core/domain/money';
import { MONEY_HIDDEN_CHANGED_EVENT, MONEY_HIDDEN_STORAGE_KEY } from './constants';

type Props = {
  today: string;
  year: number;
  month: number;
  summary: Summary;
  wallets: WalletBalance[];
  cards: CardStatus[];
  daily: DaySpend[];
  recent: LedgerRow[];
  budgets: BudgetVsActual[];
  groups: GroupSpend[];
  overview: MonthOverview[];
  subscriptions: SubscriptionRow[];
  checklist: Checklist;
  /** Set when ?add=1: options for the quick-add dialog. */
  quickAdd: { wallets: WalletOption[]; categories: CategoryOption[] } | null;
};

const MoneyHiddenContext = createContext(false);

function subscribeMoneyHidden(onStoreChange: () => void) {
  window.addEventListener('storage', onStoreChange);
  window.addEventListener(MONEY_HIDDEN_CHANGED_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', onStoreChange);
    window.removeEventListener(MONEY_HIDDEN_CHANGED_EVENT, onStoreChange);
  };
}

function readMoneyHidden() {
  try {
    return localStorage.getItem(MONEY_HIDDEN_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function readServerMoneyHidden() {
  return false;
}

function Amount({
  value,
  tone = 'flow',
  className,
}: {
  value: MoneyLike;
  tone?: 'flow' | 'plain' | 'debt';
  className?: string;
}) {
  const hidden = useContext(MoneyHiddenContext);
  return hidden ? (
    <span className={clsx('amount num whitespace-nowrap', className)}>***</span>
  ) : (
    <BaseAmount value={value} tone={tone} className={className} />
  );
}

function Kpi({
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
  const hidden = useContext(MoneyHiddenContext);
  return (
    <div className={clsx('kpi rounded-card bg-surface-muted p-4', className)}>
      <div className="kpi__label label-sm">{label}</div>
      <div className="kpi__value mt-1 text-[22px] font-semibold text-heading">
        <Amount value={value} tone={tone} />
      </div>
      {hint && (
        <div className="kpi__hint mt-1 text-[12px] text-ink-2/70">{hidden ? '***' : hint}</div>
      )}
    </div>
  );
}

function TxnRow({ t, className }: { t: LedgerRow; className?: string }) {
  return (
    <div
      className={clsx(
        'txn-row',
        `txn-row--${t.txn_type.replace('_', '-')}`,
        t.voided_at && 'txn-row--voided opacity-45',
        'flex items-center gap-4 py-3',
        className,
      )}
    >
      <CategoryIcon color={t.group_color} label={t.category ?? t.txn_type} />
      <div className="txn-row__body min-w-0 flex-1">
        <div
          className={clsx(
            'txn-row__title flex items-center gap-2 truncate text-[15px] font-medium text-ink',
            t.voided_at && 'line-through',
          )}
        >
          <span className="txn-row__description truncate">
            {t.description || t.category || '—'}
          </span>
          {t.note && (
            <span title={t.note} className="txn-row__note cursor-help text-[12px] text-ink-2/50">
              ✎
            </span>
          )}
          {t.txn_type !== 'expense' && t.txn_type !== 'income' && <TypeBadge type={t.txn_type} />}
        </div>
        <div className="txn-row__meta truncate text-[13px] text-ink-2/50">
          {[formatDate(t.txn_date), t.category, t.wallet].filter(Boolean).join(' • ')}
        </div>
      </div>
      <div className="txn-row__amount text-right text-[15px] font-semibold">
        <Amount value={t.amount} />
      </div>
    </div>
  );
}

export function DashboardView(p: Props) {
  const moneyHidden = useSyncExternalStore(
    subscribeMoneyHidden,
    readMoneyHidden,
    readServerMoneyHidden,
  );
  const setMoneyHidden = (hidden: boolean) => {
    try {
      localStorage.setItem(MONEY_HIDDEN_STORAGE_KEY, String(hidden));
    } catch {
      // Keep the current page responsive when browser storage is unavailable.
    }
    window.dispatchEvent(new Event(MONEY_HIDDEN_CHANGED_EVENT));
  };
  const spentToday = p.daily.find((d) => d.txn_date === p.today)?.spending ?? '0';
  const thisMonth = p.overview.find((o) => o.month === p.month);
  const spentMonth = toBig(thisMonth?.spending);
  const budgetTotal = sumBig(
    p.budgets.filter((b) => b.cat_type !== 'transfer').map((b) => b.budget),
  );
  const due = sumBig(p.cards.map((c) => c.due_soon));
  const spendingWallets = p.wallets.filter((w) => w.wallet_type !== 'credit_card');

  return (
    <Page className="dashboard" aside={<Aside {...p} />}>
      <MoneyHiddenContext.Provider value={moneyHidden}>
        <div
          className={
            moneyHidden ? 'dashboard__privacy dashboard__privacy--hidden' : 'dashboard__privacy'
          }
        >
          <PageHeader
            title="Dashboard"
            subtitle={`${formatDate(p.today)} · ${MONTHS_LONG[p.month - 1]} ${p.year}`}
            actions={
              <Link
                href="/dashboard?add=1"
                scroll={false}
                className="dashboard__add-link btn btn-primary"
              >
                + Add transaction
              </Link>
            }
          />

          {p.quickAdd && (
            <Dialog
              className="dashboard__add-dialog dialog--compact"
              title="Add transaction"
              closeHref="/dashboard"
              initialFocus=".quick-add__description"
            >
              <QuickAdd
                action={createTransaction}
                suggest={suggestCategory}
                wallets={p.quickAdd.wallets}
                categories={p.quickAdd.categories}
                defaultDate={p.today}
                layout="stacked"
                redirectTo="/expenses?month={month}"
              />
              <p className="dashboard__add-hint mt-3 text-[12px] text-ink-2/60">
                Enter saves and opens Expenses · Esc closes
              </p>
            </Dialog>
          )}

          <div className="dashboard__privacy-control mb-4 flex justify-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="dashboard__privacy-toggle"
              aria-pressed={moneyHidden}
              aria-label={moneyHidden ? 'Show money values' : 'Hide money values'}
              title={moneyHidden ? 'Show money values' : 'Hide money values'}
              onClick={() => setMoneyHidden(!moneyHidden)}
            >
              {moneyHidden ? (
                <Eye className="size-4" aria-hidden />
              ) : (
                <EyeOff className="size-4" aria-hidden />
              )}
            </Button>
          </div>

          {!p.checklist.has_data && <SetupWizard />}

          <div className="dashboard__kpis mb-8 grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Kpi
              className="dashboard__kpi dashboard__kpi--net-worth"
              label="Net worth"
              value={p.summary.net_worth}
              hint="wallets − card debt"
            />
            <Kpi
              className="dashboard__kpi dashboard__kpi--liquid"
              label="Liquid"
              value={p.summary.liquid}
              hint="Cash + banks + Momo"
            />
            <Kpi
              className="dashboard__kpi dashboard__kpi--spending-power"
              label="Spending power"
              value={p.summary.spending_power}
              hint="liquid + credit available"
            />
            <Kpi
              className="dashboard__kpi dashboard__kpi--card-debt"
              label="Card debt"
              value={p.summary.card_debt}
              tone="debt"
              hint={
                due > 0n ? (
                  <>
                    Payment due soon: <b>{formatVnd(due)}</b>
                  </>
                ) : (
                  'Nothing due'
                )
              }
            />
            <Kpi
              className="dashboard__kpi dashboard__kpi--spent-today"
              label="Spent today"
              value={spentToday}
            />
            <Kpi
              className="dashboard__kpi dashboard__kpi--spent-month"
              label="Spent this month"
              value={spentMonth}
              hint={
                budgetTotal > 0n ? (
                  <>
                    of {formatVnd(budgetTotal)} spending budget ·{' '}
                    {formatPct((Number(spentMonth) / Number(budgetTotal)) * 100)}
                  </>
                ) : (
                  'no budget set'
                )
              }
            />
          </div>

          <Section className="dashboard__wallets" title="Wallets">
            <div className="dashboard__wallet-list grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {spendingWallets.map((w) => (
                <Link
                  key={w.wallet_id}
                  href={`/wallets?wallet=${w.wallet_id}`}
                  className="dashboard__wallet-card min-w-0 rounded-card bg-surface-muted px-4 py-3 hover:bg-surface-card"
                >
                  <div className="dashboard__wallet-name text-[12px] font-medium text-ink-2/70">
                    {w.short_name}
                  </div>
                  <div className="dashboard__wallet-balance text-[16px] font-semibold">
                    <Amount value={w.balance} tone="plain" />
                  </div>
                </Link>
              ))}
              {p.cards.map((c) => (
                <Link
                  key={c.wallet_id}
                  href="/cards"
                  className="dashboard__wallet-card dashboard__wallet-card--credit min-w-0 rounded-card bg-surface-muted px-4 py-3 hover:bg-surface-card"
                >
                  <div className="dashboard__wallet-name text-[12px] font-medium text-ink-2/70">
                    {c.short_name} available
                  </div>
                  <div className="dashboard__wallet-balance text-[16px] font-semibold">
                    <Amount value={c.available} tone="plain" />
                  </div>
                </Link>
              ))}
            </div>
          </Section>

          <Section
            className="dashboard__daily-spending"
            title={`Daily spending — ${MONTHS_LONG[p.month - 1]}`}
          >
            <DailyBars
              data={p.daily.map((d) => ({ date: d.txn_date, spending: Number(d.spending) }))}
              highlight={p.today}
            />
            <DailyBurn daily={p.daily} today={p.today} />
          </Section>

          <Section
            className="dashboard__recent"
            title="Recent transactions"
            actions={
              <Link
                href="/expenses"
                className="dashboard__see-all text-[13px] font-semibold text-primary"
              >
                See all
              </Link>
            }
          >
            {p.recent.length ? (
              <div className="dashboard__recent-list divide-y divide-divider/60">
                {p.recent.map((t) => (
                  <TxnRow key={t.id} t={t} className="dashboard__recent-txn" />
                ))}
              </div>
            ) : (
              <Empty className="dashboard__recent-empty">
                No transactions yet. Add one on the Expenses page, or import your workbook.
              </Empty>
            )}
          </Section>
        </div>
      </MoneyHiddenContext.Provider>
    </Page>
  );
}

function DailyBurn({ daily, today }: { daily: DaySpend[]; today: string }) {
  const hidden = useContext(MoneyHiddenContext);
  const { year, month, day } = parts(today);
  const elapsed = daily.filter((d) => d.txn_date <= today);
  const total = sumBig(elapsed.map((d) => d.spending));
  if (!elapsed.length || total === 0n) return null;
  const perDay = total / BigInt(Math.max(day, 1));
  const projected = perDay * BigInt(daysInMonth(year, month));
  if (hidden)
    return (
      <p className="dashboard__daily-burn mt-2 text-[13px] text-ink-2/70">
        Average <b className="dashboard__burn-per-day num">***</b>/day · projected month-end{' '}
        <b className="dashboard__burn-projected num">***</b>
      </p>
    );
  return (
    <p className="dashboard__daily-burn mt-2 text-[13px] text-ink-2/70">
      Average <b className="dashboard__burn-per-day num">{formatVnd(perDay)}</b>/day · projected
      month-end <b className="dashboard__burn-projected num">{formatVnd(projected)}</b>
    </p>
  );
}

function Aside(p: Props) {
  const thisMonth = p.overview.find((o) => o.month === p.month);
  const rate = savingsRate(toBig(thisMonth?.income), toBig(thisMonth?.spending));
  const top = p.groups[0];
  const upcoming = p.subscriptions
    .filter((s) => s.active && !s.paid_this_month && Number(s.amount) > 0)
    .map((s) => ({
      ...s,
      due: isoDate(p.year, p.month, Math.min(s.billing_day, daysInMonth(p.year, p.month))),
    }))
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, 5);
  const c = p.checklist;
  const routine = [
    { done: c.income, label: "Enter this month's income", href: '/income' },
    { done: c.card_paid, label: 'Pay credit card bills', href: '/transfers' },
    { done: c.fund, label: 'Contribute to Fund Certificates', href: '/transfers' },
    {
      done: c.logged_today,
      label: `Log expenses daily (${c.expense_days} days logged)`,
      href: '/expenses',
    },
  ];

  return (
    <div className="dashboard__aside flex flex-col gap-9">
      <div className="dashboard__budgets">
        <h2 className="dashboard__aside-title mb-4 text-[19px] font-semibold text-heading">
          Where your money go?
        </h2>
        {p.budgets.length ? (
          <div className="dashboard__budget-list flex flex-col gap-4">
            {p.budgets.map((b) => (
              <div
                key={b.target + b.target_name}
                className={`dashboard__budget-item${toBig(b.actual) > toBig(b.budget) ? ' dashboard__budget-item--over' : ''}`}
              >
                <div className="dashboard__budget-header mb-1.5 flex justify-between gap-2 text-[13px]">
                  <span className="dashboard__budget-name font-medium text-ink">
                    {b.target_name}
                  </span>
                  <span className="dashboard__budget-figures num text-ink-2/70">
                    {formatVnd(b.actual, { symbol: false })} /{' '}
                    {formatVnd(b.budget, { symbol: false })}
                  </span>
                </div>
                <ProgressBar value={Number(b.actual)} max={Number(b.budget)} />
              </div>
            ))}
          </div>
        ) : (
          <p className="dashboard__budgets-empty text-[13px] text-ink-2/70">
            Set budgets to see progress here.
          </p>
        )}
      </div>

      <div className="dashboard__routine">
        <h2 className="dashboard__aside-title mb-3 text-[19px] font-semibold text-heading">
          Monthly routine
        </h2>
        <ul className="dashboard__routine-list flex flex-col gap-2 text-[14px]">
          {routine.map((r) => (
            <li
              key={r.label}
              className={`dashboard__routine-item${r.done ? ' dashboard__routine-item--done' : ''}`}
            >
              <Link
                href={r.href}
                className="dashboard__routine-link flex items-center gap-2 hover:text-primary"
              >
                <span
                  className={`dashboard__routine-check flex size-5 items-center justify-center rounded border text-[12px] ${r.done ? 'border-success bg-success text-white' : 'border-border-soft'}`}
                >
                  {r.done ? '✓' : ''}
                </span>
                <span
                  className={`dashboard__routine-label${r.done ? ' text-ink-2/60 line-through' : ''}`}
                >
                  {r.label}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="dashboard__bills">
        <div className="dashboard__bills-header mb-3 flex items-center justify-between gap-2">
          <h2 className="dashboard__aside-title text-[19px] font-semibold text-heading">
            Upcoming bills
          </h2>
          <Link href="/subscriptions" className="dashboard__bills-edit btn btn-ghost btn-sm">
            Edit
          </Link>
        </div>
        {upcoming.length ? (
          <ul className="dashboard__bill-list flex flex-col gap-2 text-[14px]">
            {upcoming.map((s) => (
              <li key={s.id} className="dashboard__bill-item flex justify-between gap-2">
                <span className="dashboard__bill-service">
                  {s.service}{' '}
                  <span className="dashboard__bill-due text-ink-2/60">
                    · {formatDate(s.due).slice(0, 6)}
                  </span>
                </span>
                <span className="dashboard__bill-amount num font-medium">
                  {formatVnd(s.amount)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="dashboard__bills-empty text-[13px] text-ink-2/70">
            All subscriptions paid this month.
          </p>
        )}
      </div>

      <div className="dashboard__month-card card-muted">
        <div className="dashboard__month-title text-[16px] font-semibold text-heading">
          This month so far
        </div>
        <p className="dashboard__month-summary mt-2 text-[12px] leading-[21px] text-ink-2/70">
          {rate === null ? (
            'No income recorded this month yet.'
          ) : (
            <>
              Savings rate <b>{formatPct(rate, 1)}</b> (income − spending) ÷ income.
            </>
          )}{' '}
          {top && (
            <>
              Biggest group: <b>{top.name}</b> at {formatVnd(top.spent)}.
            </>
          )}
        </p>
        <Link
          href="/summary/monthly"
          className="dashboard__analysis-link btn btn-primary mt-4 w-full"
        >
          View analysis
        </Link>
      </div>
    </div>
  );
}

function SetupWizard() {
  const steps = [
    {
      label: 'Import your 2026 workbook (fastest — fills everything below)',
      href: '/manage/import',
    },
    { label: 'Or set opening balances per wallet', href: '/manage/years' },
    { label: 'Check card limits', href: '/manage/wallets' },
    { label: 'Enter income and where it lands', href: '/income' },
    { label: 'Review budgets', href: '/budgets' },
    { label: 'Add your first expense', href: '/expenses' },
  ];
  return (
    <div className="dashboard__setup mb-8 rounded-card bg-surface-card p-6">
      <h2 className="dashboard__setup-title text-[19px] font-semibold text-heading">Quick start</h2>
      <ol className="dashboard__setup-steps mt-3 list-decimal space-y-1.5 pl-5 text-[14px]">
        {steps.map((s) => (
          <li key={s.href} className="dashboard__setup-step">
            <Link className="dashboard__setup-link text-primary hover:underline" href={s.href}>
              {s.label}
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
