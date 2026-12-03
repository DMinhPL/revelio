import Link from 'next/link';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { AuditRow, LedgerRow } from '@/core/queries/transactions';
import type { CategoryOption, WalletOption } from '@/core/queries/catalog';
import {
  createTransaction,
  restoreTransaction,
  suggestCategory,
  updateTransaction,
  voidTransaction,
} from '@/core/actions/transactions';
import { Dialog } from '@/components/layout/dialog';
import { Empty } from '@/components/layout/page-header';
import { Amount, Dot, TypeBadge } from '@/components/finance/amount';
import { ActionButton, ActionForm } from '@/components/forms/action-form';
import { Field, Select } from '@/components/forms/fields';
import { formatDayHeader, formatVnd } from '@/core/domain/format';
import { absBig, toBig } from '@/core/domain/money';
import { natures, behaviors } from '@/core/domain/schemas';
import { QuickAdd } from './quick-add';
import { dayNet } from './month-calendar';
import { MoneyInput } from '@/components/forms/money-input';

type Props = {
  date: string;
  txns: LedgerRow[];
  editing: LedgerRow | null;
  history: AuditRow[];
  wallets: WalletOption[];
  ledgerWallets: WalletOption[];
  categories: CategoryOption[];
  /** Links: the day itself, a transaction's edit view, the neighbouring days, and closing. */
  dayHref: (date: string, editId?: number) => string;
  closeHref: string;
};

const shiftDay = (iso: string, delta: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

/** Large day view: every transaction of one day, quick-add for that day, and edit in place. */
export function DayDialog(p: Props) {
  const live = p.txns.filter((t) => !t.voided_at);
  const spent = live
    .filter((t) => t.txn_type === 'expense')
    .reduce((s, t) => s - toBig(t.amount), 0n);
  const income = live
    .filter((t) => t.txn_type === 'income')
    .reduce((s, t) => s + toBig(t.amount), 0n);
  const perWallet = new Map<string, bigint>();
  for (const t of live)
    if (t.txn_type !== 'adjustment')
      perWallet.set(t.wallet, (perWallet.get(t.wallet) ?? 0n) + toBig(t.amount));

  return (
    <Dialog
      className="expenses-day dialog--wide"
      closeHref={p.closeHref}
      title={
        <span className="expenses-day__title-row flex items-center gap-2">
          <Link
            className="expenses-day__nav btn btn-ghost btn-sm"
            href={p.dayHref(shiftDay(p.date, -1))}
            scroll={false}
            aria-label="Previous day"
          >
            <ChevronLeft size={16} />
          </Link>
          <span className="expenses-day__title">
            {formatDayHeader(p.date)} {p.date.slice(0, 4)}
          </span>
          <Link
            className="expenses-day__nav btn btn-ghost btn-sm"
            href={p.dayHref(shiftDay(p.date, 1))}
            scroll={false}
            aria-label="Next day"
          >
            <ChevronRight size={16} />
          </Link>
        </span>
      }
    >
      <div className="expenses-day__stats mb-4 grid grid-cols-3 gap-3">
        <div className="expenses-day__stat expenses-day__stat--spent">
          <div className="label-sm">Spent</div>
          <div className="num text-[18px] font-semibold">{formatVnd(spent)}</div>
        </div>
        <div className="expenses-day__stat expenses-day__stat--income">
          <div className="label-sm">Income</div>
          <div className="num text-[18px] font-semibold text-success-text">{formatVnd(income)}</div>
        </div>
        <div className="expenses-day__stat expenses-day__stat--net">
          <div className="label-sm">Net</div>
          <div className="num text-[18px] font-semibold">
            <Amount value={dayNet(p.txns)} />
          </div>
        </div>
      </div>

      {p.editing ? (
        <EditForm
          t={p.editing}
          history={p.history}
          wallets={p.wallets}
          categories={p.categories}
          backHref={p.dayHref(p.editing.txn_date)}
        />
      ) : (
        <div className="expenses-day__quick-add mb-4">
          <QuickAdd
            key={p.date}
            action={createTransaction}
            suggest={suggestCategory}
            wallets={p.ledgerWallets}
            categories={p.categories}
            defaultDate={p.date}
          />
        </div>
      )}

      {p.txns.length === 0 ? (
        <Empty className="expenses-day__empty">No transactions on this day.</Empty>
      ) : (
        <table className="expenses-day__table tbl">
          <tbody>
            {p.txns.map((t) => (
              <tr
                key={t.id}
                className={clsx(
                  'expenses-day__row',
                  t.voided_at && 'expenses-day__row--voided opacity-45',
                  p.editing?.id === t.id && 'expenses-day__row--editing bg-primary/5',
                )}
              >
                <td className="expenses-day__seq w-8 text-[12px] text-ink-2/50">{t.seq}</td>
                <td className="expenses-day__description">
                  <div
                    className={clsx(
                      'expenses-day__row-title flex items-center gap-2',
                      t.voided_at && 'line-through',
                    )}
                  >
                    <span className="expenses-day__text font-medium">{t.description || '—'}</span>
                    {t.note && (
                      <span
                        title={t.note}
                        className="expenses-day__note cursor-help text-[12px] text-ink-2/50"
                      >
                        ✎
                      </span>
                    )}
                    {t.txn_type !== 'expense' && t.txn_type !== 'income' && (
                      <TypeBadge type={t.txn_type} />
                    )}
                  </div>
                  {t.voided_at && (
                    <div className="expenses-day__void-reason text-[11px] text-danger">
                      voided: {t.void_reason}
                    </div>
                  )}
                </td>
                <td className="expenses-day__category w-48">
                  {t.category && (
                    <span
                      className="expenses-day__category-chip inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[12px]"
                      style={{ background: t.category_color ?? '#ECEFF5' }}
                    >
                      <Dot color={t.group_color} size={7} /> {t.category}
                    </span>
                  )}
                </td>
                <td className="expenses-day__wallet w-32 text-[13px] text-ink-2/80">{t.wallet}</td>
                <td className="expenses-day__amount r w-36 font-semibold">
                  <Amount value={t.amount} />
                </td>
                <td className="expenses-day__actions w-40 text-right">
                  <div className="expenses-day__row-actions flex justify-end gap-1">
                    {t.voided_at ? (
                      <ActionButton
                        action={restoreTransaction}
                        fields={{ id: t.id }}
                        label="Restore"
                      />
                    ) : (
                      <>
                        {!t.transfer_group_id && t.txn_type !== 'adjustment' && (
                          <Link
                            className="expenses-day__edit-link btn btn-ghost btn-sm"
                            href={p.dayHref(p.date, t.id)}
                            scroll={false}
                          >
                            Edit
                          </Link>
                        )}
                        <ActionButton
                          action={voidTransaction}
                          fields={{ id: t.id, reason: 'Voided from ledger' }}
                          label="Void"
                          variant="danger"
                          confirm={
                            t.transfer_group_id
                              ? 'Void both legs of this transfer?'
                              : 'Void this transaction? It stays in history and can be restored.'
                          }
                        />
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {perWallet.size > 0 && (
        <div className="expenses-day__wallets mt-3 flex flex-wrap gap-x-4 text-[12px] text-ink-2/70">
          {[...perWallet].map(([w, v]) => (
            <span key={w} className="expenses-day__wallet-total">
              {w}: <span className="num">{formatVnd(v, { sign: true })}</span>
            </span>
          ))}
        </div>
      )}
    </Dialog>
  );
}

function EditForm({
  t,
  history,
  wallets,
  categories,
  backHref,
}: {
  t: LedgerRow;
  history: AuditRow[];
  wallets: WalletOption[];
  categories: CategoryOption[];
  backHref: string;
}) {
  const amount = toBig(t.amount);
  return (
    <div className="expenses-day__edit mb-4 rounded-card border border-primary/30 bg-white/50 p-4">
      <div className="expenses-day__edit-header mb-3 flex items-center justify-between">
        <h3 className="expenses-day__edit-title text-[15px] font-semibold text-heading">
          Edit transaction <span className="text-ink-2/50">#{t.id}</span>
        </h3>
        <Link
          href={backHref}
          scroll={false}
          className="expenses-day__edit-cancel text-[13px] text-primary"
        >
          Cancel
        </Link>
      </div>
      <ActionForm
        className="expenses-day__edit-form"
        action={updateTransaction}
        reset={false}
        submitLabel="Save changes"
        redirectTo={backHref}
        keepScroll
      >
        <input type="hidden" name="id" value={t.id} />
        <div className="expenses-day__edit-fields grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Date">
            <input
              className="input"
              type="date"
              name="txnDate"
              defaultValue={t.txn_date}
              required
            />
          </Field>
          <Field label="Description" className="md:col-span-3">
            <input className="input" name="description" defaultValue={t.description} />
          </Field>
          <Field label="Category">
            <Select
              name="categoryId"
              options={categories}
              defaultValue={t.category_id}
              required
              groupBy={(o) => (o as CategoryOption).group}
            />
          </Field>
          <Field label="Wallet">
            <Select name="walletId" options={wallets} defaultValue={t.wallet_id} required />
          </Field>
          <Field label="Direction">
            <select className="input" name="direction" defaultValue={amount < 0n ? 'out' : 'in'}>
              <option value="out">− Out</option>
              <option value="in">+ In</option>
            </select>
          </Field>
          <Field label="Amount">
            <MoneyInput className="input" name="amount" defaultValue={absBig(amount)} required />
          </Field>
          <Field label="Nature (override)" hint="blank = category default">
            <select className="input" name="nature" defaultValue="">
              <option value="">Default</option>
              {natures.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Cost behavior (override)">
            <select className="input" name="behavior" defaultValue="">
              <option value="">Default</option>
              {behaviors.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Note" className="md:col-span-2">
            <input className="input" name="note" defaultValue={t.note ?? ''} />
          </Field>
        </div>
      </ActionForm>
      {history.length > 0 && (
        <details className="expenses-day__history mt-3 text-[13px]">
          <summary className="expenses-day__history-toggle cursor-pointer font-semibold text-ink-2/80">
            Change history ({history.length})
          </summary>
          <ul className="expenses-day__history-list mt-2 space-y-1">
            {history.map((h) => (
              <li key={h.id} className="expenses-day__history-item text-ink-2/80">
                <span className="font-medium">{h.action}</span> ·{' '}
                {new Date(h.changed_at).toLocaleString('en-GB')}
                {h.action === 'UPDATE' && <span> — {diffSummary(h.old_data, h.new_data)}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function diffSummary(a: Record<string, unknown> | null, b: Record<string, unknown> | null): string {
  if (!a || !b) return '';
  const skip = new Set(['updated_at']);
  return Object.keys(b)
    .filter((k) => !skip.has(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .map((k) => `${k}: ${String(a[k] ?? '∅')} → ${String(b[k] ?? '∅')}`)
    .join('; ');
}
