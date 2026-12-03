import type { IncomeCell, MonthOverview } from '@/core/queries/reports';
import type { LedgerRow } from '@/core/queries/transactions';
import type { CategoryOption, WalletOption } from '@/core/queries/catalog';
import { createSplitIncome, voidTransaction } from '@/core/actions/transactions';
import { Page } from '@/components/layout/page';
import { Empty, PageHeader, Section } from '@/components/layout/page-header';
import { YearSwitcher } from '@/components/layout/period-switcher';
import { MonthMatrix, toMatrix } from '@/components/finance/month-matrix';
import { TxnRow } from '@/components/finance/txn-row';
import { ActionButton, ActionForm } from '@/components/forms/action-form';
import { Field, Select } from '@/components/forms/fields';
import { formatVnd } from '@/core/domain/format';
import { monthParam } from '@/core/domain/dates';
import { toBig } from '@/core/domain/money';
import { MoneyInput } from '@/components/forms/money-input';
import type { Paged } from '@/core/domain/pagination';
import type { SearchParams } from '@/core/domain/params';
import { Pagination } from '@/components/layout/pagination';

type Props = {
  year: number;
  today: string;
  byWallet: IncomeCell[];
  byCategory: IncomeCell[];
  overview: MonthOverview[];
  list: Paged<LedgerRow>;
  wallets: WalletOption[];
  categories: CategoryOption[];
  searchParams: SearchParams;
};

export function IncomeView(p: Props) {
  const walletRows = toMatrix(
    p.byWallet,
    (c) => c.key_id,
    (c) => c.label,
    (c) => toBig(c.amount),
  );
  const categoryRows = toMatrix(
    p.byCategory,
    (c) => c.key_id,
    (c) => c.label,
    (c) => toBig(c.amount),
  );
  const totalByWallet = walletRows.reduce(
    (s, r) => s + Object.values(r.cells).reduce((a, b) => a + b, 0n),
    0n,
  );
  const totalIncome = p.overview.reduce((s, o) => s + toBig(o.income), 0n);
  const checkOk = totalByWallet === totalIncome;

  return (
    <Page className="income">
      <PageHeader
        title="Income"
        subtitle="Monthly income and where it landed — derived from transactions"
        actions={<YearSwitcher base="/income" year={p.year} />}
      />

      <Section className="income__add" title="Add income">
        <div className="income__add-card card">
          <p className="income__add-hint mb-3 text-[13px] text-ink-2/70">
            Split one income across wallets — e.g. 15.000.000 salary → 12.000.000 Vietcombank +
            3.000.000 Momo Saving. Lines must add up to the total.
          </p>
          <ActionForm
            className="income__add-form"
            action={createSplitIncome}
            idempotent
            submitLabel="Save income"
          >
            <div className="income__add-fields grid grid-cols-2 gap-3 md:grid-cols-4">
              <Field label="Date">
                <input
                  className="input"
                  type="date"
                  name="txnDate"
                  defaultValue={p.today}
                  required
                />
              </Field>
              <Field label="Source">
                <Select name="categoryId" options={p.categories} required />
              </Field>
              <Field label="Total amount">
                <MoneyInput className="input" name="total" placeholder="15,000,000" required />
              </Field>
              <Field label="Description">
                <input className="input" name="description" placeholder="Salary November" />
              </Field>
            </div>
            <div className="income__split-lines grid grid-cols-2 gap-x-3 gap-y-2 md:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className={`income__split-line${i === 0 ? ' income__split-line--required' : ''} flex gap-2`}
                >
                  <Select
                    name="walletIds[]"
                    options={p.wallets}
                    placeholder={i === 0 ? 'Wallet…' : '(optional)'}
                    required={i === 0}
                    className="income__split-wallet"
                  />
                  <MoneyInput
                    className="income__split-amount input"
                    name="amounts[]"
                    placeholder="amount"
                    required={i === 0}
                  />
                </div>
              ))}
            </div>
            <Field label="Note">
              <input className="input" name="note" placeholder="e.g. LDT freelance" />
            </Field>
          </ActionForm>
        </div>
      </Section>

      <Section className="income__by-wallet" title="Income received by wallet">
        {walletRows.length ? (
          <>
            <MonthMatrix
              className="income__by-wallet-matrix"
              rows={walletRows}
              totalLabel="Total income"
              cellHref={(_, m) => `/expenses?month=${monthParam(p.year, m)}&type=income`}
            />
            <p
              className={`income__check ${checkOk ? 'income__check--ok' : 'income__check--mismatch'} mt-2 text-[13px] ${checkOk ? 'text-success-text' : 'text-danger'}`}
            >
              Check: Σ by wallet {formatVnd(totalByWallet)} {checkOk ? '=' : '≠'} total income{' '}
              {formatVnd(totalIncome)} {checkOk ? '✓' : '— investigate'}
            </p>
          </>
        ) : (
          <Empty className="income__by-wallet-empty">No income recorded in {p.year}.</Empty>
        )}
      </Section>

      <Section className="income__by-source" title="Income by source">
        {categoryRows.length ? (
          <MonthMatrix
            className="income__by-source-matrix"
            rows={categoryRows}
            totalLabel="Total income"
          />
        ) : (
          <Empty className="income__by-source-empty">No income recorded.</Empty>
        )}
      </Section>

      <Section className="income__transactions" title="Income transactions">
        <div className="income__txn-list divide-y divide-divider/60">
          {p.list.rows.map((t) => (
            <TxnRow
              key={t.id}
              t={t}
              className="income__txn"
              actions={
                <ActionButton
                  action={voidTransaction}
                  fields={{ id: t.id, reason: 'Voided from income' }}
                  label="Void"
                  variant="danger"
                  confirm="Void this income?"
                />
              }
            />
          ))}
        </div>
        <Pagination paged={p.list} params={p.searchParams} anchor="income-transactions" />
      </Section>
    </Page>
  );
}
