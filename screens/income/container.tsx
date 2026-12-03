import { getIncomeByCategory, getIncomeByWallet, getMonthlyOverview } from '@/core/queries/reports';
import { getLedgerPage } from '@/core/queries/transactions';
import { getCategoryOptions, getWalletOptions } from '@/core/queries/catalog';
import { parseYearParam, todayVN } from '@/core/domain/dates';
import { sp, type SearchParams } from '@/core/domain/params';
import { IncomeView } from './view';
import { parsePage } from '@/core/domain/pagination';

export async function IncomeContainer({ searchParams }: { searchParams: SearchParams }) {
  const year = parseYearParam(sp(searchParams, 'year'));
  const [byWallet, byCategory, overview, list, wallets, categories] = await Promise.all([
    getIncomeByWallet(year),
    getIncomeByCategory(year),
    getMonthlyOverview(year),
    getLedgerPage(
      { from: `${year}-01-01`, to: `${year}-12-31`, types: ['income'] },
      parsePage(searchParams),
    ),
    getWalletOptions(),
    getCategoryOptions(),
  ]);
  return (
    <IncomeView
      year={year}
      today={todayVN()}
      byWallet={byWallet}
      byCategory={byCategory}
      overview={overview}
      list={list}
      wallets={wallets}
      categories={categories.filter((c) => c.flow === 'income')}
      searchParams={searchParams}
    />
  );
}
