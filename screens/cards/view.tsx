import type { CardStatus, Reconciliation } from '@/core/queries/summary';
import type { CardMonth } from '@/core/queries/reports';
import { reconcileCard } from '@/core/actions/planning';
import { Page } from '@/components/layout/page';
import { Empty, PageHeader, Section } from '@/components/layout/page-header';
import { YearSwitcher } from '@/components/layout/period-switcher';
import { ProgressBar } from '@/components/finance/amount';
import { MonthMatrix, type MatrixRow } from '@/components/finance/month-matrix';
import { Field, Select } from '@/components/forms/fields';
import { formatDate, formatVnd } from '@/core/domain/format';
import { sumBig, toBig } from '@/core/domain/money';
import { ReconcileForm } from './components/reconcile-form';
import type { Paged } from '@/core/domain/pagination';
import type { SearchParams } from '@/core/domain/params';
import { Pagination } from '@/components/layout/pagination';

export function CardsView({
  year,
  today,
  cards,
  tracker,
  recons,
  searchParams,
}: {
  year: number;
  today: string;
  cards: CardStatus[];
  tracker: CardMonth[];
  recons: Paged<Reconciliation>;
  searchParams: SearchParams;
}) {
  const byCard = new Map<number, { wallet: string; charges: MatrixRow; payments: MatrixRow }>();
  for (const t of tracker) {
    const e =
      byCard.get(t.wallet_id) ??
      byCard
        .set(t.wallet_id, {
          wallet: t.wallet,
          charges: { key: `c${t.wallet_id}`, label: `${t.wallet} — new charges`, cells: {} },
          payments: { key: `p${t.wallet_id}`, label: `${t.wallet} — payments`, cells: {} },
        })
        .get(t.wallet_id)!;
    e.charges.cells[t.month] = toBig(t.charges);
    e.payments.cells[t.month] = toBig(t.payments);
  }
  return (
    <Page className="cards">
      <PageHeader
        className="cards__header"
        title="Credit cards"
        subtitle="Group 2 — limit, outstanding, available, payment due"
        actions={<YearSwitcher base="/cards" year={year} />}
      />
      <Section className="cards__status" title="Status">
        {cards.length ? (
          <table className="cards__status-table tbl">
            <thead>
              <tr>
                <th>Card</th>
                <th className="r">Limit</th>
                <th className="r">Outstanding</th>
                <th className="r">Available</th>
                <th className="r">This month&apos;s charges</th>
                <th className="r">Payment due soon</th>
                <th>Usage</th>
                <th>Last reconciled</th>
              </tr>
            </thead>
            <tbody>
              {cards.map((c) => (
                <tr
                  key={c.wallet_id}
                  className={`cards__status-row ${c.last_reconciled ? '' : 'cards__status-row--never-reconciled'}`}
                >
                  <td className="cards__status-name font-medium">{c.name}</td>
                  <td className="cards__status-limit r">{formatVnd(c.credit_limit)}</td>
                  <td className="cards__status-outstanding r font-semibold text-danger">
                    {formatVnd(c.outstanding)}
                  </td>
                  <td className="cards__status-available r">{formatVnd(c.available)}</td>
                  <td className="cards__status-charges r">{formatVnd(c.charges_this_month)}</td>
                  <td className="cards__status-due r font-semibold">{formatVnd(c.due_soon)}</td>
                  <td className="cards__status-usage w-32">
                    <ProgressBar value={Number(c.outstanding)} max={Number(c.credit_limit)} />
                  </td>
                  <td className="cards__status-reconciled text-[13px] text-ink-2/70">
                    {c.last_reconciled ? formatDate(c.last_reconciled) : 'never'}
                  </td>
                </tr>
              ))}
              <tr className="cards__status-total total">
                <td>Total</td>
                <td className="r">{formatVnd(sumBig(cards.map((c) => c.credit_limit)))}</td>
                <td className="r">{formatVnd(sumBig(cards.map((c) => c.outstanding)))}</td>
                <td className="r">{formatVnd(sumBig(cards.map((c) => c.available)))}</td>
                <td className="r">{formatVnd(sumBig(cards.map((c) => c.charges_this_month)))}</td>
                <td className="r">{formatVnd(sumBig(cards.map((c) => c.due_soon)))}</td>
                <td colSpan={2} />
              </tr>
            </tbody>
          </table>
        ) : (
          <Empty className="cards__status-empty">No credit cards. Add one in Wallet setup.</Empty>
        )}
        <p className="cards__status-hint mt-2 text-[12px] text-ink-2/60">
          Outstanding = MAX(−balance, 0) · Available = MAX(0, MIN(limit, limit − outstanding)) · Due
          soon = MAX(outstanding − this month&apos;s charges, 0)
        </p>
      </Section>

      <Section className="cards__reconcile" title="Reconcile with your statement">
        <div className="cards__reconcile-card card">
          <p className="cards__reconcile-hint mb-3 text-[13px] text-ink-2/70">
            Enter the available credit shown in your bank app. Revelio previews the gap first;
            confirming writes a dated adjustment on the card (replaces the sheet&apos;s frozen
            Manual Balance Correction).
          </p>
          <ReconcileForm action={reconcileCard} today={today}>
            <Field className="cards__card-field" label="Card">
              <Select
                className="cards__card-select"
                name="walletId"
                options={cards.map((c) => ({ id: c.wallet_id, label: c.short_name }))}
                required
              />
            </Field>
          </ReconcileForm>
        </div>
      </Section>

      <Section className="cards__tracker" title={`Credit card tracker ${year}`}>
        <MonthMatrix
          className="cards__tracker-matrix"
          rows={[...byCard.values()].flatMap((c) => [c.charges, { ...c.payments, indent: true }])}
          totalLabel="Total new charges"
        />
      </Section>

      <Section className="cards__history" title="Reconciliation history">
        {recons.total ? (
          <>
            <table className="cards__history-table tbl">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Card</th>
                  <th className="r">Statement available</th>
                  <th className="r">App outstanding before</th>
                  <th className="r">Correction</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {recons.rows.map((r) => (
                  <tr key={r.id} className="cards__history-row">
                    <td className="cards__history-date">{formatDate(r.reconciled_on)}</td>
                    <td className="cards__history-card">{r.wallet}</td>
                    <td className="cards__history-statement r">
                      {formatVnd(r.statement_available)}
                    </td>
                    <td className="cards__history-computed r">
                      {formatVnd(r.computed_outstanding)}
                    </td>
                    <td className="cards__history-correction r font-semibold">
                      {formatVnd(r.correction, { sign: true })}
                    </td>
                    <td className="cards__history-note text-[13px]">{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              paged={recons}
              params={searchParams}
              paramKey="rpage"
              anchor="reconciliation-history"
            />
          </>
        ) : (
          <Empty className="cards__history-empty">No statement reconciliations yet.</Empty>
        )}
      </Section>
    </Page>
  );
}
