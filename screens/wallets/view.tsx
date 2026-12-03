import Link from 'next/link';
import type { Summary, WalletBalance } from '@/core/queries/summary';
import type { WalletFlow } from '@/core/queries/reports';
import type { LedgerRow } from '@/core/queries/transactions';
import { Page } from '@/components/layout/page';
import { PageHeader, Section } from '@/components/layout/page-header';
import { YearSwitcher } from '@/components/layout/period-switcher';
import { Amount } from '@/components/finance/amount';
import { MonthMatrix, toMatrix } from '@/components/finance/month-matrix';
import { TxnRow } from '@/components/finance/txn-row';
import { formatDate, formatVnd, WALLET_TYPE_LABEL } from '@/core/domain/format';
import { sumBig, toBig } from '@/core/domain/money';

export function WalletsView({ year, balances, summary, flow, walletId, history }: {
  year: number; balances: WalletBalance[]; summary: Summary; flow: WalletFlow[]; walletId: number | null; history: LedgerRow[];
}) {
  const group1 = balances.filter((b) => b.wallet_type !== 'credit_card');
  const selected = balances.find((b) => b.wallet_id === walletId);
  const netRows = toMatrix(flow, (f) => f.wallet_id, (f) => f.wallet, (f) => toBig(f.net));
  return (
    <Page className="wallets">
      <PageHeader className="wallets__header" title="Wallets" subtitle="Group 1 — standard wallets & accounts" actions={<YearSwitcher base="/wallets" year={year} />} />
      <Section className="wallets__balances" title="Balances">
        <table className="wallets__balances-table tbl">
          <thead>
            <tr><th>Source</th><th>Type</th><th className="r">Opening balance</th><th className="r">+ Money in</th><th className="r">− Money out</th><th className="r">= Current balance</th></tr>
          </thead>
          <tbody>
            {group1.map((b) => (
              <tr key={b.wallet_id} className={b.wallet_id === walletId ? 'wallets__balance-row wallets__balance-row--selected bg-primary/5' : 'wallets__balance-row'}>
                <td className="wallets__balance-name"><Link className="wallets__wallet-link font-medium hover:text-primary" href={`/wallets?year=${year}&wallet=${b.wallet_id}`}>{b.name}</Link></td>
                <td className="wallets__balance-type text-[13px] text-ink-2/70">{WALLET_TYPE_LABEL[b.wallet_type]}{b.is_spendable && ' · spendable'}</td>
                <td className="wallets__balance-opening r">{formatVnd(b.opening)}</td>
                <td className="wallets__balance-in r text-success-text">{formatVnd(b.money_in)}</td>
                <td className="wallets__balance-out r">{formatVnd(b.money_out)}</td>
                <td className="wallets__balance-current r font-semibold">
                  {formatVnd(b.balance)}
                  {b.market_value && (
                    <div className="wallets__balance-nav text-[11px] font-normal text-ink-2/60">NAV {formatVnd(b.market_value)}{b.market_value_on && ` (${formatDate(b.market_value_on)})`}</div>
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
        <p className="wallets__balances-hint mt-2 text-[12px] text-ink-2/60">Current = Opening + Σ in − Σ out (F1–F3). Money in/out includes transfers and adjustments; see Transfers for those rows.</p>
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
              <div className="wallets__summary-value text-[18px] font-semibold"><Amount value={v} tone={l === 'Credit card debt' ? 'debt' : 'plain'} /></div>
            </div>
          ))}
        </div>
      </Section>

      <Section className="wallets__net-flow" title="Net flow by month (F17)">
        <MonthMatrix className="wallets__net-flow-matrix" rows={netRows} totalLabel="All wallets" />
      </Section>

      {selected && (
        <Section className="wallets__history" title={`${selected.name} — ${year} history`}>
          <div className="wallets__history-list divide-y divide-divider/60">{history.map((t) => <TxnRow className="wallets__history-item" key={t.id} t={t} />)}</div>
        </Section>
      )}
    </Page>
  );
}
