import { getBudgetVsActual, getBudgets } from '@/core/queries/budgets';
import { getCategoryOptions, getGroups } from '@/core/queries/catalog';
import { getMonthlyOverview } from '@/core/queries/reports';
import { parseMonthParam } from '@/core/domain/dates';
import { sp, type SearchParams } from '@/core/domain/params';
import { BudgetsView } from './view';

export async function BudgetsContainer({ searchParams }: { searchParams: SearchParams }) {
  const { year, month } = parseMonthParam(sp(searchParams, 'month'));
  const [vsActual, budgets, categories, groups, overview] = await Promise.all([
    getBudgetVsActual(year, month),
    getBudgets(year),
    getCategoryOptions(),
    getGroups(),
    getMonthlyOverview(year),
  ]);
  return (
    <BudgetsView
      year={year}
      month={month}
      vsActual={vsActual}
      budgets={budgets}
      categories={categories}
      groups={groups}
      overview={overview}
    />
  );
}
