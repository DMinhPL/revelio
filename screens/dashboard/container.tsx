import {
  getCardStatus,
  getMonthlyChecklist,
  getSummary,
  getWalletBalances,
} from '@/core/queries/summary';
import { getDailySpending, getGroupSpending, getMonthlyOverview } from '@/core/queries/reports';
import { getRecentTransactions } from '@/core/queries/transactions';
import { getBudgetVsActual } from '@/core/queries/budgets';
import { getCategoryOptions, getSubscriptions, getWalletOptions } from '@/core/queries/catalog';
import { sp, type SearchParams } from '@/core/domain/params';
import { monthEnd, monthStart, parts, todayVN } from '@/core/domain/dates';
import { DashboardView } from './view';

export async function DashboardContainer({ searchParams }: { searchParams: SearchParams }) {
  const adding = sp(searchParams, 'add') === '1'; // ?add=1 opens the quick-add dialog
  const today = todayVN();
  const { year, month } = parts(today);
  const [
    summary,
    wallets,
    cards,
    daily,
    recent,
    budgets,
    groups,
    overview,
    subs,
    checklist,
    walletOptions,
    categoryOptions,
  ] = await Promise.all([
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
    adding ? getWalletOptions() : Promise.resolve(null),
    adding ? getCategoryOptions() : Promise.resolve(null),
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
      quickAdd={
        walletOptions && categoryOptions
          ? { wallets: walletOptions.filter((w) => w.inLedger), categories: categoryOptions }
          : null
      }
    />
  );
}
