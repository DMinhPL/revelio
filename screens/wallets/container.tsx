import { getSummary, getWalletBalances } from '@/core/queries/summary';
import { getLedgerPage } from '@/core/queries/transactions';
import { getWallets } from '@/core/queries/catalog';
import { parseYearParam } from '@/core/domain/dates';
import { sp, type SearchParams } from '@/core/domain/params';
import { WalletsView } from './view';
import { parsePage } from '@/core/domain/pagination';

export async function WalletsContainer({ searchParams }: { searchParams: SearchParams }) {
  const year = parseYearParam(sp(searchParams, 'year'));
  const walletId = Number(sp(searchParams, 'wallet')) || null;
  const [balances, summary, history, wallets] = await Promise.all([
    getWalletBalances(year),
    getSummary(year),
    walletId
      ? getLedgerPage(
          { from: `${year}-01-01`, to: `${year}-12-31`, walletIds: [walletId] },
          parsePage(searchParams, 'hpage'),
        )
      : Promise.resolve(null),
    getWallets(),
  ]);
  return (
    <WalletsView
      year={year}
      balances={balances}
      summary={summary}
      walletId={walletId}
      history={history}
      wallets={wallets}
      searchParams={searchParams}
    />
  );
}
