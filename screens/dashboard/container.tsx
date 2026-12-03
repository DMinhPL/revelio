import { getCardStatus, getMonthlyChecklist, getSummary, getWalletBalances } from '@/core/queries/summary';
import { getDailySpending, getGroupSpending, getMonthlyOverview } from '@/core/queries/reports';
import { getRecentTransactions } from '@/core/queries/transactions';
import { getBudgetVsActual } from '@/core/queries/budgets';
import { getSubscriptions } from '@/core/queries/catalog';
import { monthEnd, monthStart, parts, todayVN } from '@/core/domain/dates';
import { DashboardView } from './view';

export async function DashboardContainer() {
  const today = todayVN();
  const { year, month } = parts(today);
  const [summary, wallets, cards, daily, recent, budgets, groups, overview, subs, checklist] = await Promise.all([
    getSummary(year),
    getWalletBalances(year),
    getCardStatus(year),
    getDailySpending(monthStart(year, month), monthEnd(year, month)),
    getRecentTransactions(8),
    getBudgetVsActual(year, month),
    getGroupSpending(year, month),
    getMonthlyOverview(year),
    getSubscriptions(year, month),
    getMonthlyChecklist(year, month, today),
  ]);
  return (
    <DashboardView
      today={today}
      year={year}
      month={month}
      summary={summary}
      wallets={wallets}
      cards={cards}
      daily={daily}
      recent={recent}
      budgets={budgets}
      groups={groups}
      overview={overview}
      subscriptions={subs}
      checklist={checklist}
    />
  );
}
