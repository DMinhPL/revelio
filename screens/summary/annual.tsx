import { getCardTracker, getMonthlyOverview, getMonthlyWalletFlow } from '@/core/queries/reports';
import { Page } from '@/components/layout/page';
import { PageHeader, Section } from '@/components/layout/page-header';
import { YearSwitcher } from '@/components/layout/period-switcher';
import { IncomeSpendChart } from '@/components/charts/income-spend';
import { MonthMatrix, toMatrix, type MatrixRow } from '@/components/finance/month-matrix';
import { Kpi } from '@/components/finance/amount';
import { formatPct, formatVnd } from '@/core/domain/format';
import { MONTHS, parseYearParam } from '@/core/domain/dates';
import { sp, type SearchParams } from '@/core/domain/params';
import { savingsRate } from '@/core/domain/calc';
import { sumBig, toBig } from '@/core/domain/money';

/** 📊 Annual Dashboard, fixed: spent from transactions only (no day-total double counting), transfers excluded. */
export async function AnnualSummary({ searchParams }: { searchParams: SearchParams }) {
  const year = parseYearParam(sp(searchParams, 'year'));
  const [overview, flow, tracker] = await Promise.all([
    getMonthlyOverview(year),
    getMonthlyWalletFlow(year),
    getCardTracker(year),
  ]);
  const income = sumBig(overview.map((o) => o.income));
  const spending = sumBig(overview.map((o) => o.spending));
  const active = overview.filter((o) => toBig(o.spending) > 0n);
  const best = active.reduce<(typeof active)[number] | null>(
    (b, o) =>
      !b || toBig(o.income) - toBig(o.spending) > toBig(b.income) - toBig(b.spending) ? o : b,
    null,
  );
  const worst = active.reduce<(typeof active)[number] | null>(
    (b, o) =>
      !b || toBig(o.income) - toBig(o.spending) < toBig(b.income) - toBig(b.spending) ? o : b,
    null,
  );
  const rate = savingsRate(income, spending);

  const ovRows: MatrixRow[] = [
    {
      key: 'income',
      label: 'Income',
      cells: Object.fromEntries(overview.map((o) => [o.month, toBig(o.income)])),
      indent: true,
    },
    {
      key: 'spending',
      label: 'Real spending',
      cells: Object.fromEntries(overview.map((o) => [o.month, toBig(o.spending)])),
      indent: true,
    },
    {
      key: 'net',
      label: 'Net',
      cells: Object.fromEntries(overview.map((o) => [o.month, toBig(o.net)])),
      strong: true,
    },
    {
      key: 'sheet',
      label: 'Money out, sheet definition (F16)',
      cells: Object.fromEntries(overview.map((o) => [o.month, toBig(o.sheet_spent)])),
      indent: true,
    },
  ];
  const outRows = toMatrix(
    flow,
    (f) => f.wallet_id,
    (f) => f.wallet,
    (f) => toBig(f.money_out),
  );
  const cardRows = toMatrix(
    tracker,
    (t) => t.wallet_id,
    (t) => t.wallet,
    (t) => toBig(t.charges),
  );

  return (
    <Page className="summary-annual">
      <PageHeader
        className="summary-annual__header"
        title="Annual dashboard"
        subtitle={String(year)}
        actions={<YearSwitcher base="/summary/annual" year={year} />}
      />
      <div className="summary-annual__kpi-grid mb-10 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi
          className="summary-annual__kpi summary-annual__kpi--income"
          label="Income"
          value={income}
        />
        <Kpi
          className="summary-annual__kpi summary-annual__kpi--spending"
          label="Real spending"
          value={spending}
        />
        <Kpi
          className="summary-annual__kpi summary-annual__kpi--avg-spend"
          label="Avg monthly spend"
          value={active.length ? spending / BigInt(active.length) : 0n}
          hint={`${active.length} months with spending`}
        />
        <div className="summary-annual__savings-rate rounded-card bg-surface-muted p-4">
          <div className="summary-annual__savings-rate-label label-sm">Savings rate</div>
          <div className="summary-annual__savings-rate-value mt-1 text-[22px] font-semibold text-heading">
            {formatPct(rate, 1)}
          </div>
        </div>
        <div className="summary-annual__best-worst rounded-card bg-surface-muted p-4 text-[13px]">
          <div className="summary-annual__best-worst-label label-sm">Best / worst month</div>
          <div className="summary-annual__best-month mt-1">
            Best: <b>{best ? MONTHS[best.month - 1] : '—'}</b>{' '}
            {best && formatVnd(best.net, { symbol: false })}
          </div>
          <div className="summary-annual__worst-month">
            Worst: <b>{worst ? MONTHS[worst.month - 1] : '—'}</b>{' '}
            {worst && formatVnd(worst.net, { symbol: false })}
          </div>
        </div>
      </div>
      <Section className="summary-annual__chart" title="Income vs spending">
        <IncomeSpendChart
          data={overview.map((o) => ({
            label: MONTHS[o.month - 1],
            income: Number(o.income),
            spending: Number(o.spending),
          }))}
        />
      </Section>
      <Section className="summary-annual__overview" title="Monthly overview">
        <MonthMatrix
          className="summary-annual__overview-matrix"
          rows={ovRows}
          totalLabel="Net (income − spending)"
        />
        <p className="summary-annual__overview-hint mt-2 text-[12px] text-ink-2/60">
          The sheet&apos;s &quot;Spent&quot; row counted every negative number, including Day Total
          rows (2×) and transfers. &quot;Real spending&quot; counts expense rows only; the sheet
          definition is shown for parity.
        </p>
      </Section>
      <Section className="summary-annual__wallet-out" title="Money out by wallet">
        <MonthMatrix
          className="summary-annual__wallet-out-matrix"
          rows={outRows}
          totalLabel="All wallets"
        />
      </Section>
      <Section className="summary-annual__card-usage" title="Credit card usage (new charges)">
        <MonthMatrix
          className="summary-annual__card-usage-matrix"
          rows={cardRows}
          totalLabel="All cards"
        />
      </Section>
    </Page>
  );
}
