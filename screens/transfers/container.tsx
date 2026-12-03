import { getAdjustmentsPage, getTransfersPage, getUnpairedPage } from '@/core/queries/transactions';
import { getCategoryOptions, getWalletOptions } from '@/core/queries/catalog';
import { parseYearParam, todayVN } from '@/core/domain/dates';
import { sp, type SearchParams } from '@/core/domain/params';
import { TransfersView } from './view';
import { parsePage } from '@/core/domain/pagination';

export async function TransfersContainer({ searchParams }: { searchParams: SearchParams }) {
  const year = parseYearParam(sp(searchParams, 'year'));
  const [transfers, unpaired, adjustments, wallets, categories] = await Promise.all([
    getTransfersPage(year, parsePage(searchParams, 'tpage')),
    getUnpairedPage(year, parsePage(searchParams, 'upage')),
    getAdjustmentsPage(year, parsePage(searchParams, 'apage')),
    getWalletOptions(),
    getCategoryOptions(),
  ]);
  return (
    <TransfersView
      year={year}
      today={todayVN()}
      transfers={transfers}
      unpaired={unpaired}
      adjustments={adjustments}
      wallets={wallets}
      categories={categories.filter((c) => c.defaultType === 'transfer')}
      searchParams={searchParams}
    />
  );
}
