import { getSummary, getWalletBalances } from '@/core/queries/summary';
import { getMonthlyWalletFlow } from '@/core/queries/reports';
import { getLedger } from '@/core/queries/transactions';
import { parseYearParam } from '@/core/domain/dates';
import { sp, type SearchParams } from '@/core/domain/params';
import { WalletsView } from './view';

export async function WalletsContainer({ searchParams }: { searchParams: SearchParams }) {
  const year = parseYearParam(sp(searchParams, 'year'));
  const walletId = Number(sp(searchParams, 'wallet')) || null;
  const [balances, summary, flow, history] = await Promise.all([
    getWalletBalances(year),
    getSummary(year),
    getMonthlyWalletFlow(year),
    walletId ? getLedger({ from: `${year}-01-01`, to: `${year}-12-31`, walletIds: [walletId], limit: 300 }) : Promise.resolve([]),
  ]);
  return <WalletsView year={year} balances={balances} summary={summary} flow={flow} walletId={walletId} history={history} />;
}
