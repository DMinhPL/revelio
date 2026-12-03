import { getGroupMatrix } from '@/core/queries/reports';
import { getBudgets } from '@/core/queries/budgets';
import { Page } from '@/components/layout/page';
import { Empty, PageHeader, Section } from '@/components/layout/page-header';
import { YearSwitcher } from '@/components/layout/period-switcher';
import { Dot } from '@/components/finance/amount';
import { MonthMatrix, type MatrixRow } from '@/components/finance/month-matrix';
import { formatVnd } from '@/core/domain/format';
import { parseYearParam } from '@/core/domain/dates';
import { sp, type SearchParams } from '@/core/domain/params';
import { toBig } from '@/core/domain/money';

/** Group → category × Jan…Dec, with the annual budget and variance (plan §8.2 Group summary). */
export async function GroupSummary({ searchParams }: { searchParams: SearchParams }) {
  const year = parseYearParam(sp(searchParams, 'year'));
  const [cells, budgets] = await Promise.all([getGroupMatrix(year), getBudgets(year)]);
  const rows: MatrixRow[] = [];
  const groupRow = new Map<number, MatrixRow>();
  const catRow = new Map<number, MatrixRow>();
  for (const c of cells) {
    let g = groupRow.get(c.group_id);
    if (!g) {
      g = {
        key: `g${c.group_id}`,
        label: (
          <span className="summary-groups__group-label flex items-center gap-2">
            <Dot color={c.group_color} />
            {c.group_name}
          </span>
        ),
        cells: {},
        strong: true,
      };
      groupRow.set(c.group_id, g);
      rows.push(g);
    }
    let r = catRow.get(c.category_id);
    if (!r) {
      r = { key: `c${c.category_id}`, label: c.category, cells: {}, indent: true };
      catRow.set(c.category_id, r);
      rows.push(r);
    }
    const v = toBig(c.spent);
    g.cells[c.month] = (g.cells[c.month] ?? 0n) + v;
    r.cells[c.month] = (r.cells[c.month] ?? 0n) + v;
  }
  // keep categories right under their group
  const ordered: MatrixRow[] = [];
  for (const [gid, g] of groupRow) {
    ordered.push(g);
    for (const c of cells.filter((x) => x.group_id === gid)) {
      const r = catRow.get(c.category_id)!;
      if (!ordered.includes(r)) ordered.push(r);
    }
  }
  const annualBudget = (key: string): React.ReactNode => {
    const [kind, id] = [key[0], Number(key.slice(1))];
    const lines = budgets.filter((b) => (kind === 'g' ? b.group_id === id : b.category_id === id));
    if (!lines.length) return '';
    const total = lines.reduce((s, b) => s + toBig(b.amount) * (b.month ? 1n : 12n), 0n);
    const row = ordered.find((r) => r.key === key)!;
    const actual = Object.values(row.cells).reduce((s, v) => s + v, 0n);
    const variance = total - actual;
    return (
      <span className="summary-groups__budget" title={`Budget ${formatVnd(total)}`}>
        {formatVnd(total, { symbol: false })}{' '}
        <span
          className={
            variance < 0n
              ? 'summary-groups__variance summary-groups__variance--over-budget text-danger'
              : 'summary-groups__variance text-success-text'
          }
        >
          ({formatVnd(variance, { sign: true, symbol: false })})
        </span>
      </span>
    );
  };
  return (
    <Page className="summary-groups">
      <PageHeader
        className="summary-groups__header"
        title="Group summary"
        subtitle="Real spending by group and category"
        actions={<YearSwitcher base="/summary/groups" year={year} />}
      />
      <Section className="summary-groups__year" title={`${year}`}>
        {ordered.length ? (
          <MonthMatrix
            className="summary-groups__matrix"
            rows={ordered}
            totalLabel="All groups"
            extraCol={{
              title: 'Budget (variance)',
              values: Object.fromEntries(ordered.map((r) => [r.key, annualBudget(String(r.key))])),
            }}
          />
        ) : (
          <Empty className="summary-groups__empty">No spending in {year}.</Empty>
        )}
      </Section>
    </Page>
  );
}
