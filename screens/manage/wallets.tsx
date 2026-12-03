import { getWallets, type WalletRow } from '@/core/queries/catalog';
import { getSummary } from '@/core/queries/summary';
import {
  addWalletAlias,
  archiveWallet,
  deleteWallet,
  removeWalletAlias,
  restoreWallet,
  saveWallet,
} from '@/core/actions/catalog';
import { Page } from '@/components/layout/page';
import { PageHeader, Section } from '@/components/layout/page-header';
import { Dot } from '@/components/finance/amount';
import { ActionButton, ActionForm } from '@/components/forms/action-form';
import { EnumSelect, Field } from '@/components/forms/fields';
import { walletTypes } from '@/core/domain/schemas';
import { formatVnd, WALLET_TYPE_LABEL } from '@/core/domain/format';
import { parts, todayVN } from '@/core/domain/dates';
import { MoneyInput } from '@/components/forms/money-input';

export async function ManageWallets() {
  const [wallets, summary] = await Promise.all([
    getWallets({ includeArchived: true }),
    getSummary(parts(todayVN()).year),
  ]);
  return (
    <Page className="manage-wallets">
      <PageHeader
        className="manage-wallets__header"
        title="Wallet setup"
        subtitle={
          <>
            Liquid {formatVnd(summary.liquid)} · Spending power {formatVnd(summary.spending_power)}{' '}
            · Net worth {formatVnd(summary.net_worth)} — changing type, spendable or limit changes
            these
          </>
        }
      />
      <Section className="manage-wallets__list" title="Wallets & cards">
        <table className="manage-wallets__wallet-table tbl">
          <thead>
            <tr>
              <th>Wallet</th>
              <th>Type</th>
              <th>Spendable</th>
              <th>In Payment list</th>
              <th className="r">Credit limit</th>
              <th className="r">Txns</th>
              <th>Aliases (sheet names)</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {wallets.map((w) => (
              <tr
                key={w.id}
                className={
                  w.archived_at
                    ? 'manage-wallets__wallet-row manage-wallets__wallet-row--archived opacity-50'
                    : 'manage-wallets__wallet-row'
                }
              >
                <td className="manage-wallets__wallet-name-cell">
                  <span className="manage-wallets__wallet-name flex items-center gap-2 font-medium">
                    <Dot color={w.color} />
                    {w.name}
                  </span>
                  <span className="manage-wallets__wallet-meta text-[12px] text-ink-2/60">
                    {w.short_name} · {w.code}
                    {w.archived_at && ' · archived'}
                  </span>
                </td>
                <td className="manage-wallets__wallet-type text-[13px]">
                  {WALLET_TYPE_LABEL[w.wallet_type]}
                </td>
                <td className="manage-wallets__wallet-spendable">{w.is_spendable ? '✓' : ''}</td>
                <td className="manage-wallets__wallet-in-ledger">{w.allow_in_ledger ? '✓' : ''}</td>
                <td className="manage-wallets__wallet-limit r">
                  {w.credit_limit ? formatVnd(w.credit_limit) : ''}
                </td>
                <td className="manage-wallets__wallet-txns r">{w.txn_count}</td>
                <td className="manage-wallets__wallet-aliases text-[12px]">
                  <div className="manage-wallets__alias-list flex flex-wrap gap-1">
                    {w.aliases.map((a) => (
                      <span
                        key={a}
                        className="manage-wallets__alias inline-flex items-center gap-1 rounded bg-track px-1.5 py-0.5"
                      >
                        {a}
                        <ActionButton
                          action={removeWalletAlias}
                          fields={{ alias: a }}
                          label="×"
                          title="Remove alias"
                        />
                      </span>
                    ))}
                  </div>
                  <ActionForm
                    action={addWalletAlias}
                    inline
                    submitLabel="+"
                    submitClassName="btn-ghost btn-sm"
                    className="manage-wallets__alias-form mt-1"
                  >
                    <input type="hidden" name="targetId" value={w.id} />
                    <input
                      className="manage-wallets__alias-input input h-7 w-32 text-[12px]"
                      name="alias"
                      placeholder="add alias"
                      required
                    />
                  </ActionForm>
                </td>
                <td className="manage-wallets__wallet-actions-cell text-right">
                  <div className="manage-wallets__wallet-actions flex justify-end gap-1">
                    <details className="manage-wallets__editor relative">
                      <summary className="manage-wallets__editor-toggle btn btn-ghost btn-sm list-none">
                        Edit
                      </summary>
                      <div className="manage-wallets__editor-panel absolute right-0 z-20 mt-1 w-[480px] rounded-card bg-white p-4 text-left shadow-xl ring-1 ring-divider">
                        <WalletForm w={w} />
                      </div>
                    </details>
                    {w.archived_at ? (
                      <ActionButton action={restoreWallet} fields={{ id: w.id }} label="Restore" />
                    ) : (
                      <ActionButton
                        action={archiveWallet}
                        fields={{ id: w.id }}
                        label="Archive"
                        confirm={`Archive ${w.name}? It must hold 0 ₫.`}
                      />
                    )}
                    {Number(w.txn_count) === 0 && (
                      <ActionButton
                        action={deleteWallet}
                        fields={{ id: w.id }}
                        label="Delete"
                        variant="danger"
                        confirm={`Delete ${w.name}?`}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section className="manage-wallets__add" title="Add wallet or card">
        <div className="manage-wallets__add-card card max-w-3xl">
          <WalletForm />
        </div>
      </Section>
    </Page>
  );
}

export function WalletForm({ w }: { w?: WalletRow }) {
  return (
    <ActionForm
      className="wallet-form"
      action={saveWallet}
      reset={!w}
      submitLabel={w ? 'Save wallet' : 'Add wallet'}
      confirm={
        w
          ? 'Save? Type, spendable and limit change Liquid / Spending power / Net worth.'
          : undefined
      }
    >
      {w && <input type="hidden" name="id" value={w.id} />}
      <div className="wallet-form__fields grid grid-cols-2 gap-3">
        <Field label="Name (as in the sheet)">
          <input
            className="wallet-form__name-input input"
            name="name"
            defaultValue={w?.name}
            required
          />
        </Field>
        <Field label="Short name">
          <input
            className="wallet-form__short-name-input input"
            name="shortName"
            defaultValue={w?.short_name}
            required
          />
        </Field>
        <Field label="Code">
          <input
            className="wallet-form__code-input input"
            name="code"
            defaultValue={w?.code}
            required
            pattern="[a-z0-9_]+"
          />
        </Field>
        <Field label="Type">
          <EnumSelect
            className="wallet-form__type-select"
            name="walletType"
            values={walletTypes}
            labels={WALLET_TYPE_LABEL}
            defaultValue={w?.wallet_type ?? 'bank'}
          />
        </Field>
        <Field label="Institution">
          <input
            className="wallet-form__institution-input input"
            name="institution"
            defaultValue={w?.institution ?? ''}
          />
        </Field>
        <Field label="Credit limit (cards only)">
          <MoneyInput
            className="wallet-form__credit-limit-input input"
            name="creditLimit"
            defaultValue={w?.credit_limit}
            placeholder="40,000,000"
          />
        </Field>
        <Field label="Market value / NAV (investment)">
          <MoneyInput
            className="wallet-form__market-value-input input"
            name="marketValue"
            defaultValue={w?.market_value}
          />
        </Field>
        <Field label="NAV date">
          <input
            className="wallet-form__market-value-on-input input"
            type="date"
            name="marketValueOn"
            defaultValue={w?.market_value_on ?? ''}
          />
        </Field>
        <Field label="Color">
          <input
            className="wallet-form__color-input input"
            name="color"
            defaultValue={w?.color ?? ''}
            placeholder="#157AFF"
          />
        </Field>
        <Field label="Order">
          <input
            className="wallet-form__sort-order-input input"
            type="number"
            name="sortOrder"
            defaultValue={w?.sort_order ?? 0}
          />
        </Field>
        <label className="wallet-form__spendable flex items-center gap-2 text-[13px]">
          <input
            className="wallet-form__spendable-checkbox"
            type="checkbox"
            name="isSpendable"
            defaultChecked={w?.is_spendable ?? false}
          />{' '}
          Spendable (counts in Liquid)
        </label>
        <label className="wallet-form__in-ledger flex items-center gap-2 text-[13px]">
          <input
            className="wallet-form__in-ledger-checkbox"
            type="checkbox"
            name="allowInLedger"
            defaultChecked={w?.allow_in_ledger ?? true}
          />{' '}
          Shown in Expenses&apos; Payment list
        </label>
      </div>
    </ActionForm>
  );
}
