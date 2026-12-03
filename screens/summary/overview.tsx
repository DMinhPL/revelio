import { getCardStatus, getSummary, getWalletBalances } from '@/core/queries/summary';
import { getIncomeByWallet, getCardTracker } from '@/core/queries/reports';
import { getBudgetVsActual } from '@/core/queries/budgets';
import { Page } from '@/components/layout/page';
import { PageHeader, Section } from '@/components/layout/page-header';
import { YearSwitcher } from '@/components/layout/period-switcher';
import { Amount, ProgressBar } from '@/components/finance/amount';
import { MonthMatrix, toMatrix, type MatrixRow } from '@/components/finance/month-matrix';
import { formatPct, formatVnd } from '@/core/domain/format';
import { parseYearParam, parts, todayVN } from '@/core/domain/dates';
import { sp, type SearchParams } from '@/core/domain/params';
import { toBig } from '@/core/domain/money';

/** Budget Overview as one page, live from the DB (plan §8.2 Overview summary). */
export async function OverviewSummary({ searchParams }: { searchParams: SearchParams }) {
  const year = parseYearParam(sp(searchParams, 'year'));
  const now = parts(todayVN());
  const month = now.year === year ? now.month : 12;
  const [summary, wallets, cards, income, tracker, budgets] = await Promise.all([
    getSummary(year),
    getWalletBalances(year),
    getCardStatus(year),
    getIncomeByWallet(year),
    getCardTracker(year),
    getBudgetVsActual(year, month),
  ]);
  const group1 = wallets.filter((w) => w.wallet_type !== 'credit_card');
  const cardRows: MatrixRow[] = [];
  for (const t of tracker) {
    let c = cardRows.find((r) => r.key === `c${t.wallet_id}`);
    let pay = cardRows.find((r) => r.key === `p${t.wallet_id}`);
    if (!c)
      cardRows.push((c = { key: `c${t.wallet_id}`, label: `${t.wallet} — charges`, cells: {} }));
    if (!pay)
      cardRows.push(
        (pay = {
          key: `p${t.wallet_id}`,
          label: `${t.wallet} — payments`,
          cells: {},
          indent: true,
        }),
      );
    c.cells[t.month] = toBig(t.charges);
    pay.cells[t.month] = toBig(t.payments);
  }
  return (
    <Page className="summary-overview">
      <PageHeader
        className="summary-overview__header"
        title="Overview summary"
        subtitle="The Budget Overview sheet, computed live"
        actions={<YearSwitcher base="/summary" year={year} />}
      />
      <div className="summary-overview__groups grid gap-8 xl:grid-cols-2">
        <Section title="Group 1 — wallets & accounts" className="summary-overview__wallets">
          <table className="summary-overview__wallet-table tbl">
            <thead>
              <tr>
                <th>Source</th>
                <th className="r">Opening</th>
                <th className="r">+ In</th>
                <th className="r">− Out</th>
                <th className="r">= Current</th>
              </tr>
            </thead>
            <tbody>
              {group1.map((w) => (
                <tr key={w.wallet_id} className="summary-overview__wallet-row">
                  <td className="summary-overview__wallet-name">{w.short_name}</td>
                  <td className="summary-overview__wallet-opening r">
                    {formatVnd(w.opening, { symbol: false })}
                  </td>
                  <td className="summary-overview__wallet-in r">
                    {formatVnd(w.money_in, { symbol: false })}
                  </td>
                  <td className="summary-overview__wallet-out r">
                    {formatVnd(w.money_out, { symbol: false })}
                  </td>
                  <td className="summary-overview__wallet-balance r font-semibold">
                    {formatVnd(w.balance, { symbol: false })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
        <Section title="Group 2 — credit cards" className="summary-overview__cards">
          <table className="summary-overview__card-table tbl">
            <thead>
              <tr>
                <th>Card</th>
                <th className="r">Limit</th>
                <th className="r">Outstanding</th>
                <th className="r">Available</th>
                <th className="r">Due soon</th>
              </tr>
            </thead>
            <tbody>
              {cards.map((c) => (
                <tr key={c.wallet_id} className="summary-overview__card-row">
                  <td className="summary-overview__card-name">{c.short_name}</td>
                  <td className="summary-overview__card-limit r">
                    {formatVnd(c.credit_limit, { symbol: false })}
                  </td>
                  <td className="summary-overview__card-outstanding r text-danger">
                    {formatVnd(c.outstanding, { symbol: false })}
                  </td>
                  <td className="summary-overview__card-available r">
                    {formatVnd(c.available, { symbol: false })}
                  </td>
                  <td className="summary-overview__card-due r">
                    {formatVnd(c.due_soon, { symbol: false })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="summary-overview__consolidated-title mb-2 mt-6 text-[16px] font-semibold text-heading">
            Consolidated
          </h3>
          <table className="summary-overview__consolidated-table tbl">
            <tbody>
              {[
                ['Group 1 total', summary.wallets_total],
                ['Liquid / spendable', summary.liquid],
                ['Credit available', summary.credit_available],
                ['Total spending power', summary.spending_power],
                ['Credit card debt', summary.card_debt],
                ['Net worth', summary.net_worth],
              ].map(([l, v]) => (
                <tr
                  key={l}
                  className={
                    l === 'Net worth'
                      ? 'summary-overview__consolidated-total total'
                      : 'summary-overview__consolidated-row'
                  }
                >
                  <td className="summary-overview__consolidated-label">{l}</td>
                  <td className="summary-overview__consolidated-amount r">
                    <Amount value={v} tone="plain" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>
      <Section title="Income received by source" className="summary-overview__income mt-10 mb-10">
        <MonthMatrix
          className="summary-overview__income-matrix"
          rows={toMatrix(
            income,
            (c) => c.key_id,
            (c) => c.label,
            (c) => toBig(c.amount),
          )}
          totalLabel="Total income"
        />
      </Section>
      <Section className="summary-overview__budgets" title={`Budget allocation — month ${month}`}>
        <div className="summary-overview__budget-grid grid gap-3 md:grid-cols-2">
          {budgets.map((b) => (
            <div
              key={b.target_name}
              className={
                Number(b.actual) > Number(b.budget)
                  ? 'summary-overview__budget-item summary-overview__budget-item--over-budget'
                  : 'summary-overview__budget-item'
              }
            >
              <div className="summary-overview__budget-line mb-1 flex justify-between text-[13px]">
                <span className="summary-overview__budget-name">{b.target_name}</span>
                <span className="summary-overview__budget-usage num">
                  {formatVnd(b.actual, { symbol: false })} /{' '}
                  {formatVnd(b.budget, { symbol: false })} · {formatPct(b.used_pct)}
                </span>
              </div>
              <ProgressBar value={Number(b.actual)} max={Number(b.budget)} />
            </div>
          ))}
        </div>
      </Section>
      <Section className="summary-overview__card-tracker" title="Credit card tracker">
        <MonthMatrix
          className="summary-overview__card-tracker-matrix"
          rows={cardRows}
          totalLabel="Total charges"
        />
      </Section>
    </Page>
  );
}
