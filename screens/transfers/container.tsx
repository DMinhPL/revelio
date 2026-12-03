import { getAdjustments, getTransfers, getUnpaired } from '@/core/queries/transactions';
import { getCategoryOptions, getWalletOptions } from '@/core/queries/catalog';
import { parseYearParam, todayVN } from '@/core/domain/dates';
import { sp, type SearchParams } from '@/core/domain/params';
import { TransfersView } from './view';

export async function TransfersContainer({ searchParams }: { searchParams: SearchParams }) {
  const year = parseYearParam(sp(searchParams, 'year'));
  const [transfers, unpaired, adjustments, wallets, categories] = await Promise.all([
    getTransfers(year),
    getUnpaired(year),
    getAdjustments(year),
    getWalletOptions(),
    getCategoryOptions(),
  ]);
  return (
    <TransfersView
      year={year}
      today={todayVN()}
      transfers={transfers}
      unpaired={unpaired}
      adjustments={adjustments.filter((a) => !(a.note ?? '').startsWith('Unpaired'))}
      wallets={wallets}
      categories={categories.filter((c) => c.defaultType === 'transfer')}
    />
  );
}
