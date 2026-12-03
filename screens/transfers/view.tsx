import type { LedgerRow, TransferRow } from '@/core/queries/transactions';
import type { CategoryOption, WalletOption } from '@/core/queries/catalog';
import {
  createTransfer,
  pairUnpaired,
  reclassifyUnpaired,
  restoreTransaction,
  voidTransaction,
} from '@/core/actions/transactions';
import { Page } from '@/components/layout/page';
import { Empty, PageHeader, Section } from '@/components/layout/page-header';
import { YearSwitcher } from '@/components/layout/period-switcher';
import { Amount, TypeBadge } from '@/components/finance/amount';
import { ActionButton, ActionForm } from '@/components/forms/action-form';
import { Field, Select } from '@/components/forms/fields';
import { formatDate, formatVnd } from '@/core/domain/format';
import { MoneyInput } from '@/components/forms/money-input';
import type { Paged } from '@/core/domain/pagination';
import type { SearchParams } from '@/core/domain/params';
import { Pagination } from '@/components/layout/pagination';

type Props = {
  year: number;
  today: string;
  transfers: Paged<TransferRow>;
  unpaired: Paged<LedgerRow>;
  adjustments: Paged<LedgerRow>;
  wallets: WalletOption[];
  categories: CategoryOption[];
  searchParams: SearchParams;
};

export function TransfersView(p: Props) {
  return (
    <Page className="transfers">
      <PageHeader
        className="transfers__header"
        title="Transfers"
        subtitle="Money moving between your own wallets and card payments — never counted as spending"
        actions={<YearSwitcher base="/transfers" year={p.year} />}
      />

      <Section className="transfers__new" title="New transfer or card payment">
        <div className="transfers__new-card card">
          <ActionForm
            className="transfers__new-form"
            action={createTransfer}
            idempotent
            submitLabel="Save transfer"
          >
            <div className="transfers__new-fields grid grid-cols-2 gap-3 md:grid-cols-6">
              <Field label="Date">
                <input
                  className="transfers__date-input input"
                  type="date"
                  name="txnDate"
                  defaultValue={p.today}
                  required
                />
              </Field>
              <Field label="From">
                <Select
                  className="transfers__from-select"
                  name="fromWalletId"
                  options={p.wallets}
                  required
                />
              </Field>
              <Field label="To" hint="A credit card here = card payment">
                <Select
                  className="transfers__to-select"
                  name="toWalletId"
                  options={p.wallets}
                  required
                />
              </Field>
              <Field label="Amount">
                <MoneyInput
                  className="transfers__amount-input input"
                  name="amount"
                  placeholder="2,000,000"
                  required
                />
              </Field>
              <Field label="Category">
                <Select
                  className="transfers__category-select"
                  name="categoryId"
                  options={p.categories}
                  placeholder="(none)"
                />
              </Field>
              <Field label="Description">
                <input
                  className="transfers__description-input input"
                  name="description"
                  placeholder="nạp tiền scb"
                />
              </Field>
            </div>
          </ActionForm>
        </div>
      </Section>

      {p.unpaired.total > 0 && (
        <Section
          className="transfers__unpaired"
          title={`Unpaired import legs (${p.unpaired.total})`}
        >
          <p className="transfers__unpaired-hint mb-3 text-[13px] text-ink-2/70">
            Savings or card rows from the workbook with no matching opposite row. They are held as
            adjustments (balances are right, spending is not affected). Pair each with the wallet on
            the other side — e.g. VCB → <b>VCB Saving</b>, which was missing from the sheet&apos;s
            Payment list — or mark it as real spending/income.
          </p>
          <table className="transfers__unpaired-table tbl">
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th>Wallet</th>
                <th className="r">Amount</th>
                <th>Resolve</th>
              </tr>
            </thead>
            <tbody>
              {p.unpaired.rows.map((t) => (
                <tr key={t.id} className="transfers__unpaired-row">
                  <td className="transfers__unpaired-date whitespace-nowrap">
                    {formatDate(t.txn_date)}
                  </td>
                  <td className="transfers__unpaired-description">
                    {t.description}
                    <div className="transfers__unpaired-category text-[11px] text-ink-2/60">
                      {t.category}
                    </div>
                  </td>
                  <td className="transfers__unpaired-wallet">{t.wallet}</td>
                  <td className="transfers__unpaired-amount r">
                    <Amount value={t.amount} />
                  </td>
                  <td className="transfers__unpaired-resolve">
                    <div className="transfers__unpaired-actions flex flex-wrap items-center gap-2">
                      <ActionForm
                        className="transfers__pair-form"
                        action={pairUnpaired}
                        inline
                        submitLabel="Pair"
                        submitClassName="btn-ghost btn-sm"
                        reset={false}
                      >
                        <input type="hidden" name="id" value={t.id} />
                        <Select
                          name="counterpartWalletId"
                          options={p.wallets.filter((w) => w.id !== t.wallet_id)}
                          placeholder={Number(t.amount) < 0 ? 'to wallet…' : 'from wallet…'}
                          required
                          className="transfers__counterpart-select h-7 w-36 text-[12px]"
                        />
                      </ActionForm>
                      <ActionButton
                        action={reclassifyUnpaired}
                        fields={{ id: t.id, txnType: Number(t.amount) < 0 ? 'expense' : 'income' }}
                        label={Number(t.amount) < 0 ? 'Is spending' : 'Is income'}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination
            paged={p.unpaired}
            params={p.searchParams}
            paramKey="upage"
            anchor="unpaired"
          />
        </Section>
      )}

      <Section className="transfers__list" title={`Transfers ${p.year}`}>
        {p.transfers.total ? (
          <>
            <table className="transfers__table tbl">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>From → To</th>
                  <th>Description</th>
                  <th className="r">Amount</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {p.transfers.rows.map((t) => (
                  <tr
                    key={t.group_id}
                    className={
                      t.voided
                        ? 'transfers__row transfers__row--voided opacity-45'
                        : 'transfers__row'
                    }
                  >
                    <td className="transfers__date whitespace-nowrap">{formatDate(t.txn_date)}</td>
                    <td className="transfers__type">
                      <TypeBadge type={t.txn_type} />
                    </td>
                    <td className="transfers__route whitespace-nowrap">
                      {t.from_wallet ?? '?'} → {t.to_wallet ?? '?'}
                    </td>
                    <td className="transfers__description">
                      {t.description}
                      {t.category && (
                        <span className="transfers__category text-ink-2/60"> · {t.category}</span>
                      )}
                    </td>
                    <td className="transfers__amount r num font-semibold">{formatVnd(t.amount)}</td>
                    <td className="transfers__actions text-right">
                      {t.voided ? (
                        <ActionButton
                          action={restoreTransaction}
                          fields={{ id: t.leg_id }}
                          label="Restore"
                        />
                      ) : (
                        <ActionButton
                          action={voidTransaction}
                          fields={{ id: t.leg_id, reason: 'Transfer voided' }}
                          label="Void"
                          variant="danger"
                          confirm="Void both legs?"
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              paged={p.transfers}
              params={p.searchParams}
              paramKey="tpage"
              anchor="transfers"
            />
          </>
        ) : (
          <Empty className="transfers__empty">No transfers in {p.year}.</Empty>
        )}
      </Section>

      <Section className="transfers__adjustments" title="Adjustments">
        <p className="transfers__adjustments-hint mb-3 text-[13px] text-ink-2/70">
          Explicit, dated corrections — hidden constants carried from the sheet, statement
          reconciliations, opening debt. They change balances but are not cash flow. Immutable: void
          and re-create to change.
        </p>
        {p.adjustments.total ? (
          <>
            <table className="transfers__adjustments-table tbl">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Wallet</th>
                  <th>Description / note</th>
                  <th className="r">Amount</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {p.adjustments.rows.map((t) => (
                  <tr key={t.id} className="transfers__adjustment-row">
                    <td className="transfers__adjustment-date whitespace-nowrap">
                      {formatDate(t.txn_date)}
                    </td>
                    <td className="transfers__adjustment-wallet">{t.wallet}</td>
                    <td className="transfers__adjustment-description">
                      {t.description}
                      <div className="transfers__adjustment-note text-[12px] text-ink-2/70">
                        {t.note}
                      </div>
                    </td>
                    <td className="transfers__adjustment-amount r">
                      <Amount value={t.amount} />
                    </td>
                    <td className="transfers__adjustment-actions text-right">
                      <ActionButton
                        action={voidTransaction}
                        fields={{ id: t.id, reason: 'Adjustment voided' }}
                        label="Void"
                        variant="danger"
                        confirm="Void this adjustment? The balance will change."
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              paged={p.adjustments}
              params={p.searchParams}
              paramKey="apage"
              anchor="adjustments"
            />
          </>
        ) : (
          <Empty className="transfers__adjustments-empty">No adjustments.</Empty>
        )}
      </Section>
    </Page>
  );
}
