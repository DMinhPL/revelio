import { getCardStatus } from '@/core/queries/summary';
import {
  getGroupSpending,
  getMonthlyOverview,
  getNatureSpending,
  getSpendingByWallet,
  getTopExpenses,
} from '@/core/queries/reports';
import { Page } from '@/components/layout/page';
import { Empty, PageHeader, Section } from '@/components/layout/page-header';
import { MonthSwitcher } from '@/components/layout/period-switcher';
import { Amount, Dot, ProgressBar } from '@/components/finance/amount';
import { formatDate, formatPct, formatVnd, NATURE_LABEL } from '@/core/domain/format';
import { MONTHS_LONG, monthEnd, parseMonthParam, shiftMonth } from '@/core/domain/dates';
import { sp, type SearchParams } from '@/core/domain/params';
import { sumBig, toBig } from '@/core/domain/money';

/** 📋 Monthly Summary, fixed: income from transactions, every wallet included. */
export async function MonthlySummary({ searchParams }: { searchParams: SearchParams }) {
  const { year, month } = parseMonthParam(sp(searchParams, 'month'));
  const prev = shiftMonth(year, month, -1);
  const [overview, prevOverview, byWallet, groups, natures, top, cards] = await Promise.all([
    getMonthlyOverview(year),
    prev.year === year ? Promise.resolve(null) : getMonthlyOverview(prev.year),
    getSpendingByWallet(year, month),
    getGroupSpending(year, month),
    getNatureSpending(year, month),
    getTopExpenses(year, month, 10),
    getCardStatus(year, monthEnd(year, month)),
  ]);
  const cur = overview.find((o) => o.month === month)!;
  const before = (prevOverview ?? overview).find((o) => o.month === prev.month);
  const income = toBig(cur.income);
  const spending = toBig(cur.spending);
  const net = income - spending;
  const delta = before ? spending - toBig(before.spending) : null;
  const walletTotal = sumBig(byWallet.map((w) => w.spent));
  const groupTotal = sumBig(groups.map((g) => g.spent));

  return (
    <Page className="summary-monthly">
      <PageHeader
        className="summary-monthly__header"
        title="Monthly summary"
        subtitle={`${MONTHS_LONG[month - 1]} ${year}`}
      />
      <div className="summary-monthly__switcher mb-8">
        <MonthSwitcher base="/summary/monthly" year={year} month={month} />
      </div>
      <div className="summary-monthly__kpi-grid mb-10 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="summary-monthly__stat summary-monthly__stat--income rounded-card bg-surface-muted p-4">
          <div className="summary-monthly__stat-label label-sm">Income</div>
          <div className="summary-monthly__stat-value text-[20px] font-semibold text-success-text num">
            {formatVnd(income)}
          </div>
        </div>
        <div className="summary-monthly__stat summary-monthly__stat--spending rounded-card bg-surface-muted p-4">
          <div className="summary-monthly__stat-label label-sm">Real spending</div>
          <div className="summary-monthly__stat-value text-[20px] font-semibold num">
            {formatVnd(spending)}
          </div>
          {delta !== null && (
            <div className="summary-monthly__stat-delta text-[12px] text-ink-2/70">
              {delta >= 0n ? '▲' : '▼'} {formatVnd(delta < 0n ? -delta : delta)} vs{' '}
              {MONTHS_LONG[prev.month - 1]}
            </div>
          )}
        </div>
        <div className="summary-monthly__stat summary-monthly__stat--net rounded-card bg-surface-muted p-4">
          <div className="summary-monthly__stat-label label-sm">Net</div>
          <div className="summary-monthly__stat-value text-[20px] font-semibold">
            <Amount value={net} />
          </div>
        </div>
        <div
          className={`summary-monthly__stat summary-monthly__stat--status ${net >= 0n ? 'summary-monthly__stat--surplus' : 'summary-monthly__stat--deficit'} rounded-card p-4 ${net >= 0n ? 'bg-success/15' : 'bg-danger/10'}`}
        >
          <div className="summary-monthly__stat-label label-sm">Status</div>
          <div
            className={`summary-monthly__stat-value text-[20px] font-semibold ${net >= 0n ? 'text-success-text' : 'text-danger'}`}
          >
            {net >= 0n ? '▲ Surplus' : '▼ Deficit'}
          </div>
        </div>
      </div>

      <div className="summary-monthly__breakdown grid gap-10 xl:grid-cols-2">
        <Section title="By payment method" className="summary-monthly__by-wallet">
          <table className="summary-monthly__wallet-table tbl">
            <thead>
              <tr>
                <th>Wallet</th>
                <th className="r">Money out (sheet)</th>
                <th className="r">% of total</th>
                <th className="r">Real spending</th>
              </tr>
            </thead>
            <tbody>
              {byWallet.map((w) => (
                <tr key={w.wallet_id} className="summary-monthly__wallet-row">
                  <td className="summary-monthly__wallet-name">{w.wallet}</td>
                  <td className="summary-monthly__wallet-out r">
                    {formatVnd(w.spent, { symbol: false })}
                  </td>
                  <td className="summary-monthly__wallet-share r">
                    {walletTotal > 0n
                      ? formatPct((Number(w.spent) / Number(walletTotal)) * 100, 1)
                      : '—'}
                  </td>
                  <td className="summary-monthly__wallet-real r">
                    {formatVnd(w.real_spent, { symbol: false })}
                  </td>
                </tr>
              ))}
              <tr className="summary-monthly__wallet-total total">
                <td>Total</td>
                <td className="r">{formatVnd(walletTotal, { symbol: false })}</td>
                <td className="r">100%</td>
                <td className="r">
                  {formatVnd(sumBig(byWallet.map((w) => w.real_spent)), { symbol: false })}
                </td>
              </tr>
            </tbody>
          </table>
          <h3 className="summary-monthly__cards-title mb-2 mt-6 text-[16px] font-semibold text-heading">
            Credit cards at month end
          </h3>
          <table className="summary-monthly__card-table tbl">
            <thead>
              <tr>
                <th>Card</th>
                <th className="r">Limit</th>
                <th className="r">Available</th>
                <th className="r">Outstanding</th>
              </tr>
            </thead>
            <tbody>
              {cards.map((c) => (
                <tr key={c.wallet_id} className="summary-monthly__card-row">
                  <td className="summary-monthly__card-name">{c.short_name}</td>
                  <td className="summary-monthly__card-limit r">
                    {formatVnd(c.credit_limit, { symbol: false })}
                  </td>
                  <td className="summary-monthly__card-available r">
                    {formatVnd(c.available, { symbol: false })}
                  </td>
                  <td className="summary-monthly__card-outstanding r">
                    {formatVnd(c.outstanding, { symbol: false })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section title="By group" className="summary-monthly__by-group">
          {groups.length ? (
            <div className="summary-monthly__group-list flex flex-col gap-3">
              {groups.map((g) => (
                <div key={g.group_id} className="summary-monthly__group-item">
                  <div className="summary-monthly__group-line mb-1 flex justify-between text-[13px]">
                    <span className="summary-monthly__group-name flex items-center gap-2">
                      <Dot color={g.color} />
                      {g.name}{' '}
                      <span className="summary-monthly__group-name-vi text-ink-2/50">
                        {g.name_vi}
                      </span>
                    </span>
                    <span className="summary-monthly__group-spent num">
                      {formatVnd(g.spent)} ·{' '}
                      {formatPct((Number(g.spent) / Number(groupTotal || 1n)) * 100)}
                    </span>
                  </div>
                  <ProgressBar
                    value={Number(g.spent)}
                    max={Number(groupTotal)}
                    color={g.color ?? undefined}
                  />
                </div>
              ))}
            </div>
          ) : (
            <Empty className="summary-monthly__group-empty">No spending this month.</Empty>
          )}
          <h3 className="summary-monthly__nature-title mb-2 mt-6 text-[16px] font-semibold text-heading">
            By nature (loại hình)
          </h3>
          <table className="summary-monthly__nature-table tbl">
            <tbody>
              {natures.map((n) => (
                <tr key={n.nature} className="summary-monthly__nature-row">
                  <td className="summary-monthly__nature-name">
                    {NATURE_LABEL[n.nature] ?? n.nature}
                  </td>
                  <td className="summary-monthly__nature-spent r">{formatVnd(n.spent)}</td>
                  <td className="summary-monthly__nature-share r">
                    {formatPct((Number(n.spent) / Number(groupTotal || 1n)) * 100)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      <Section title="Top 10 expenses" className="summary-monthly__top-expenses mt-10">
        <table className="summary-monthly__top-table tbl">
          <tbody>
            {top.map((t) => (
              <tr key={t.id} className="summary-monthly__top-row">
                <td className="summary-monthly__top-date w-28 text-[13px]">
                  {formatDate(t.txn_date)}
                </td>
                <td className="summary-monthly__top-description">{t.description}</td>
                <td className="summary-monthly__top-category text-[13px] text-ink-2/70">
                  {t.category}
                </td>
                <td className="summary-monthly__top-wallet text-[13px] text-ink-2/70">
                  {t.wallet}
                </td>
                <td className="summary-monthly__top-amount r font-semibold">
                  <Amount value={t.amount} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </Page>
  );
}
