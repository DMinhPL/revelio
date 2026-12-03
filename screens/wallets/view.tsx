import Link from 'next/link';
import type { Summary, WalletBalance } from '@/core/queries/summary';
import type { LedgerRow } from '@/core/queries/transactions';
import type { WalletRow } from '@/core/queries/catalog';
import { Page } from '@/components/layout/page';
import { PageHeader, Section } from '@/components/layout/page-header';
import { YearSwitcher } from '@/components/layout/period-switcher';
import { Amount } from '@/components/finance/amount';
import { TxnRow } from '@/components/finance/txn-row';
import { formatDate, formatVnd, WALLET_TYPE_LABEL } from '@/core/domain/format';
import { sumBig } from '@/core/domain/money';
import type { Paged } from '@/core/domain/pagination';
import type { SearchParams } from '@/core/domain/params';
import { Pagination } from '@/components/layout/pagination';
import { Dialog } from '@/components/layout/dialog';
import { WalletForm } from '@/screens/manage/wallets';
import { ReconcileForm } from '@/screens/cards/components/reconcile-form';
import { reconcileWallet } from '@/core/actions/planning';
import { archiveWallet } from '@/core/actions/catalog';
import { ActionForm } from '@/components/forms/action-form';
import { Field } from '@/components/forms/fields';
import { WalletBalanceLink, WalletWorkspace } from './components/wallet-workspace';

export function WalletsView({
  year,
  balances,
  summary,
  walletId,
  history,
  wallets,
  searchParams,
}: {
  year: number;
  balances: WalletBalance[];
  summary: Summary;
  walletId: number | null;
  history: Paged<LedgerRow> | null;
  wallets: WalletRow[];
  searchParams: SearchParams;
}) {
  const group1 = balances.filter((b) => b.wallet_type !== 'credit_card');
  const selected = balances.find((b) => b.wallet_id === walletId);
  const param = (key: string) =>
    Array.isArray(searchParams[key]) ? searchParams[key][0] : searchParams[key];
  const workspaceTab = param('tab') === 'manage' ? 'manage' : 'history';
  return (
    <Page className="wallets">
      <PageHeader
        className="wallets__header"
        title="Wallets"
        subtitle="Group 1 — standard wallets & accounts"
        actions={<YearSwitcher base="/wallets" year={year} />}
      />
      <Section className="wallets__balances" title="Balances">
        <table className="wallets__balances-table tbl">
          <thead>
            <tr>
              <th>Source</th>
              <th>Type</th>
              <th className="r">Opening balance</th>
              <th className="r">+ Money in</th>
              <th className="r">− Money out</th>
              <th className="r">= Current balance</th>
            </tr>
          </thead>
          <tbody>
            {group1.map((b) => (
              <tr
                key={b.wallet_id}
                className={
                  b.wallet_id === walletId
                    ? 'wallets__balance-row wallets__balance-row--selected bg-primary/5'
                    : 'wallets__balance-row'
                }
              >
                <td className="wallets__balance-name">
                  <WalletBalanceLink href={`/wallets?year=${year}&wallet=${b.wallet_id}`}>
                    {b.name}
                  </WalletBalanceLink>
                </td>
                <td className="wallets__balance-type text-[13px] text-ink-2/70">
                  {WALLET_TYPE_LABEL[b.wallet_type]}
                  {b.is_spendable && ' · spendable'}
                </td>
                <td className="wallets__balance-opening r">{formatVnd(b.opening)}</td>
                <td className="wallets__balance-in r text-success-text">{formatVnd(b.money_in)}</td>
                <td className="wallets__balance-out r">{formatVnd(b.money_out)}</td>
                <td className="wallets__balance-current r font-semibold">
                  {formatVnd(b.balance)}
                  {b.market_value && (
                    <div className="wallets__balance-nav text-[11px] font-normal text-ink-2/60">
                      NAV {formatVnd(b.market_value)}
                      {b.market_value_on && ` (${formatDate(b.market_value_on)})`}
                    </div>
                  )}
                </td>
              </tr>
            ))}
            <tr className="wallets__balances-total total">
              <td colSpan={2}>Subtotal</td>
              <td className="r">{formatVnd(sumBig(group1.map((b) => b.opening)))}</td>
              <td className="r">{formatVnd(sumBig(group1.map((b) => b.money_in)))}</td>
              <td className="r">{formatVnd(sumBig(group1.map((b) => b.money_out)))}</td>
              <td className="r">{formatVnd(summary.wallets_total)}</td>
            </tr>
          </tbody>
        </table>
        <p className="wallets__balances-hint mt-2 text-[12px] text-ink-2/60">
          Current = Opening + Σ in − Σ out (F1–F3). Money in/out includes transfers and adjustments;
          see Transfers for those rows.
        </p>
      </Section>

      <Section className="wallets__consolidated" title="Consolidated">
        <div className="wallets__consolidated-grid grid grid-cols-2 gap-3 md:grid-cols-3">
          {[
            ['Group 1 total', summary.wallets_total],
            ['Liquid / spendable', summary.liquid],
            ['Credit available', summary.credit_available],
            ['Total spending power', summary.spending_power],
            ['Credit card debt', summary.card_debt],
            ['Net worth', summary.net_worth],
          ].map(([l, v]) => (
            <div key={l} className="wallets__summary-card rounded-card bg-surface-muted p-4">
              <div className="wallets__summary-label label-sm">{l}</div>
              <div className="wallets__summary-value text-[18px] font-semibold">
                <Amount value={v} tone={l === 'Credit card debt' ? 'debt' : 'plain'} />
              </div>
            </div>
          ))}
        </div>
      </Section>

      <WalletWorkspace
        initialTab={workspaceTab}
        history={
          <>
            {selected && (
              <Section className="wallets__history" title={`${selected.name} — ${year} history`}>
                <div className="wallets__history-list max-h-[34rem] overflow-y-auto divide-y divide-divider/60 pr-2">
                  {history?.rows.map((t) => (
                    <TxnRow className="wallets__history-item" key={t.id} t={t} />
                  ))}
                </div>
                {history && (
                  <Pagination
                    paged={history}
                    params={searchParams}
                    paramKey="hpage"
                    anchor="history"
                  />
                )}
              </Section>
            )}
            {!selected && (
              <Section className="wallets__history" title="Wallet history">
                <p className="text-[13px] text-ink-2/70">
                  Choose a wallet above to view its transactions.
                </p>
              </Section>
            )}
          </>
        }
        management={
          <Section className="wallets__management" title="Manage wallets">
            <div className="wallets__management-grid grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <Link
                className="btn btn-primary sm:col-span-2 xl:col-span-3"
                href={`/wallets?year=${year}&tab=manage&wallet-new=1`}
              >
                + Add wallet
              </Link>
              {group1.map((wallet) => (
                <article
                  key={wallet.wallet_id}
                  className="wallets__management-card rounded-card border border-divider bg-surface p-4 shadow-sm"
                >
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">{wallet.name}</h3>
                      <p className="text-[12px] text-ink-2/60">
                        {wallet.short_name} · {WALLET_TYPE_LABEL[wallet.wallet_type]}
                      </p>
                    </div>
                    <span className="num text-[13px] font-semibold">
                      {formatVnd(wallet.balance)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <Link
                      className="btn btn-ghost btn-sm"
                      href={`/wallets?year=${year}&tab=manage&reconcile=${wallet.wallet_id}`}
                    >
                      Reconcile
                    </Link>
                    <Link
                      className="btn btn-ghost btn-sm"
                      href={`/wallets?year=${year}&tab=manage&wallet-edit=${wallet.wallet_id}`}
                    >
                      Edit
                    </Link>
                    <Link
                      className="btn btn-ghost btn-sm"
                      href={`/wallets?year=${year}&tab=manage&wallet-archive=${wallet.wallet_id}`}
                    >
                      Archive
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </Section>
        }
      />
      <WalletDialogs year={year} wallets={wallets} searchParams={searchParams} />
    </Page>
  );
}

function WalletDialogs({
  year,
  wallets,
  searchParams,
}: {
  year: number;
  wallets: WalletRow[];
  searchParams: SearchParams;
}) {
  const closeHref = `/wallets?year=${year}`;
  const value = (key: string) =>
    Array.isArray(searchParams[key]) ? searchParams[key][0] : searchParams[key];
  const editing = wallets.find((wallet) => wallet.id === Number(value('wallet-edit')));
  const reconciling = wallets.find((wallet) => wallet.id === Number(value('reconcile')));
  const archiving = wallets.find((wallet) => wallet.id === Number(value('wallet-archive')));
  return (
    <>
      {value('wallet-new') === '1' && (
        <Dialog title="Add wallet" closeHref={closeHref}>
          <WalletForm />
        </Dialog>
      )}
      {editing && (
        <Dialog title={`Edit ${editing.name}`} closeHref={closeHref}>
          <WalletForm w={editing} />
        </Dialog>
      )}
      {reconciling && (
        <Dialog title={`Reconcile ${reconciling.name}`} closeHref={closeHref}>
          <ReconcileForm
            action={reconcileWallet}
            today={new Date().toISOString().slice(0, 10)}
            kind="wallet"
          >
            <input type="hidden" name="walletId" value={reconciling.id} />
          </ReconcileForm>
        </Dialog>
      )}
      {archiving && (
        <Dialog title={`Archive ${archiving.name}`} closeHref={closeHref}>
          <ActionForm
            action={archiveWallet}
            submitLabel="Empty & archive"
            className="flex flex-col gap-3"
            confirm={`Archive ${archiving.name}?`}
          >
            <input type="hidden" name="id" value={archiving.id} />
            <p className="text-[13px] text-ink-2/70">
              Move the balance to an active wallet, or write it off as a visible adjustment.
            </p>
            <Field label="How to empty it">
              <select className="input" name="resolution" defaultValue="move">
                <option value="move">Move balance to another wallet</option>
                <option value="writeOff">Write off with an adjustment</option>
              </select>
            </Field>
            <Field label="Destination wallet">
              <select className="input" name="moveToWalletId" defaultValue="">
                <option value="">Choose wallet…</option>
                {wallets
                  .filter(
                    (wallet) => wallet.id !== archiving.id && wallet.wallet_type !== 'credit_card',
                  )
                  .map((wallet) => (
                    <option key={wallet.id} value={wallet.id}>
                      {wallet.short_name}
                    </option>
                  ))}
              </select>
            </Field>
          </ActionForm>
        </Dialog>
      )}
    </>
  );
}
