import Link from 'next/link';
import clsx from 'clsx';
import type { AuditRow, LedgerFilter, LedgerRow } from '@/core/queries/transactions';
import type { CardStatus, WalletBalance } from '@/core/queries/summary';
import type { CategoryOption, WalletOption } from '@/core/queries/catalog';
import { createTransaction, suggestCategory } from '@/core/actions/transactions';
import { Page } from '@/components/layout/page';
import { PageHeader } from '@/components/layout/page-header';
import { MonthSwitcher } from '@/components/layout/period-switcher';
import { Amount } from '@/components/finance/amount';
import { Select } from '@/components/forms/fields';
import { formatVnd, TXN_TYPE_LABEL } from '@/core/domain/format';
import { MONTHS_LONG, monthParam } from '@/core/domain/dates';
import { toBig } from '@/core/domain/money';
import { QuickAdd } from './components/quick-add';
import { MonthCalendar } from './components/month-calendar';
import { DayDialog } from './components/day-dialog';

type Props = {
  year: number;
  month: number;
  filter: LedgerFilter;
  params: Record<string, string | undefined>;
  ledger: LedgerRow[];
  balances: WalletBalance[];
  cards: CardStatus[];
  wallets: WalletOption[];
  categories: CategoryOption[];
  day: string | null;
  editing: LedgerRow | null;
  history: AuditRow[];
  today: string;
  defaultDate: string;
};

/** /expenses with the current filters kept; `day`/`edit` open the day dialog (and its edit form). */
function expensesHref(
  params: Record<string, string | undefined>,
  day: string | null,
  editId?: number,
) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v && k !== 'edit' && k !== 'day' && k !== 'month') q.set(k, v);
  const month = day ? day.slice(0, 7) : params.month;
  if (month) q.set('month', month);
  if (day) q.set('day', day);
  if (editId) q.set('edit', String(editId));
  const qs = q.toString();
  return qs ? `/expenses?${qs}` : '/expenses';
}

export function ExpensesView(p: Props) {
  const days = new Map<string, LedgerRow[]>();
  for (const t of p.ledger)
    (days.get(t.txn_date) ?? days.set(t.txn_date, []).get(t.txn_date)!).push(t);
  const live = p.ledger.filter((t) => !t.voided_at);
  const spent = live
    .filter((t) => t.txn_type === 'expense')
    .reduce((s, t) => s - toBig(t.amount), 0n);
  const income = live
    .filter((t) => t.txn_type === 'income')
    .reduce((s, t) => s + toBig(t.amount), 0n);
  const outflow = live
    .filter((t) => toBig(t.amount) < 0n && t.txn_type !== 'adjustment')
    .reduce((s, t) => s - toBig(t.amount), 0n);
  const ledgerWallets = p.wallets.filter((w) => w.inLedger);
  const filtered = !!(
    p.filter.q ||
    p.filter.walletIds?.length ||
    p.filter.categoryIds?.length ||
    p.filter.types?.length
  );

  return (
    <Page className="expenses">
      <PageHeader
        title="Expenses"
        subtitle={`${MONTHS_LONG[p.month - 1]} ${p.year} — the daily ledger`}
      />

      {/* Live balance bar (sheet rows 4–5) */}
      <div className="expenses__balance-bar mb-6 flex flex-wrap gap-x-6 gap-y-2 rounded-card bg-app px-5 py-3 text-white">
        {p.balances
          .filter((b) => b.is_spendable)
          .map((b) => (
            <div key={b.wallet_id} className="expenses__balance-item text-[13px]">
              <span className="expenses__balance-name text-white/60">{b.short_name}</span>{' '}
              <span className="expenses__balance-value num font-semibold">
                {formatVnd(b.balance)}
              </span>
            </div>
          ))}
        {p.cards.map((c) => (
          <div
            key={c.wallet_id}
            className="expenses__balance-item expenses__balance-item--credit text-[13px]"
          >
            <span className="expenses__balance-name text-white/60">{c.short_name} avail.</span>{' '}
            <span className="expenses__balance-value num font-semibold">
              {formatVnd(c.available)}
            </span>
          </div>
        ))}
      </div>

      <div className="expenses__quick-add mb-4">
        <QuickAdd
          action={createTransaction}
          suggest={suggestCategory}
          wallets={ledgerWallets}
          categories={p.categories}
          defaultDate={p.defaultDate}
        />
      </div>

      <div className="expenses__toolbar mb-4 flex flex-wrap items-center justify-between gap-3">
        <MonthSwitcher
          base="/expenses"
          year={p.year}
          month={p.month}
          params={{ ...p.params, edit: undefined, day: undefined }}
        />
        <form
          className={clsx(
            'expenses__filter-form',
            filtered && 'expenses__filter-form--active',
            'flex flex-wrap items-center gap-2',
          )}
          method="get"
          action="/expenses"
        >
          <input type="hidden" name="month" value={monthParam(p.year, p.month)} />
          <input
            className="expenses__filter-search input h-8 w-44 text-[13px]"
            name="q"
            defaultValue={p.filter.q}
            placeholder="Search description / note"
          />
          <Select
            name="wallet"
            options={p.wallets}
            defaultValue={p.filter.walletIds?.[0]}
            placeholder="All wallets"
            className="expenses__filter-wallet h-8 w-36 text-[13px]"
          />
          <Select
            name="category"
            options={p.categories}
            defaultValue={p.filter.categoryIds?.[0]}
            placeholder="All categories"
            className="expenses__filter-category h-8 w-40 text-[13px]"
            groupBy={(o) => (o as CategoryOption).group}
          />
          <select
            name="type"
            defaultValue={p.filter.types?.[0] ?? ''}
            className="expenses__filter-type input h-8 w-32 text-[13px]"
          >
            <option value="">All types</option>
            {Object.entries(TXN_TYPE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <label className="expenses__filter-voided flex items-center gap-1 text-[12px] text-ink-2/80">
            <input type="checkbox" name="voided" value="1" defaultChecked={p.filter.showVoided} />{' '}
            Show voided
          </label>
          <button className="expenses__filter-submit btn btn-ghost btn-sm">Filter</button>
          {filtered && (
            <Link
              className="expenses__filter-clear text-[12px] text-primary"
              href={`/expenses?month=${monthParam(p.year, p.month)}`}
            >
              Clear
            </Link>
          )}
        </form>
      </div>

      <div className="expenses__calendar mb-6">
        <MonthCalendar
          year={p.year}
          month={p.month}
          days={days}
          today={p.today}
          selected={p.day}
          dayHref={(d) => expensesHref(p.params, d)}
        />
        {live.length === 0 && (
          <p className="expenses__empty mt-3 text-center text-[13px] text-ink-2/60">
            No transactions in {MONTHS_LONG[p.month - 1]}
            {filtered ? ' matching the filter' : ''}.
          </p>
        )}
      </div>

      {p.day && (
        <DayDialog
          date={p.day}
          txns={days.get(p.day) ?? []}
          editing={p.editing}
          history={p.history}
          wallets={p.wallets}
          ledgerWallets={ledgerWallets}
          categories={p.categories}
          dayHref={(d, editId) => expensesHref(p.params, d, editId)}
          closeHref={expensesHref(p.params, null)}
        />
      )}

      <div className="expenses__summary mt-8 grid grid-cols-2 gap-3 rounded-card bg-surface-muted p-4 text-[14px] md:grid-cols-4">
        <div className="expenses__summary-item expenses__summary-item--spending">
          <div className="label-sm">Real spending</div>
          <div className="expenses__summary-value num font-semibold">{formatVnd(spent)}</div>
        </div>
        <div className="expenses__summary-item expenses__summary-item--income">
          <div className="label-sm">Income</div>
          <div className="expenses__summary-value num font-semibold text-success-text">
            {formatVnd(income)}
          </div>
        </div>
        <div className="expenses__summary-item expenses__summary-item--net">
          <div className="label-sm">Net</div>
          <div className="expenses__summary-value num font-semibold">
            <Amount value={income - spent} />
          </div>
        </div>
        <div
          className="expenses__summary-item expenses__summary-item--outflow"
          title="Sheet definition: every negative amount except adjustments, including transfers and card payments (no day-total double counting)"
        >
          <div className="label-sm">All money out (sheet)</div>
          <div className="expenses__summary-value num font-semibold">{formatVnd(outflow)}</div>
        </div>
      </div>
    </Page>
  );
}
