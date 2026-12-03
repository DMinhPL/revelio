import { getCardStatus, getReconciliationsPage } from '@/core/queries/summary';
import { getCardTracker } from '@/core/queries/reports';
import { parseYearParam, todayVN } from '@/core/domain/dates';
import { sp, type SearchParams } from '@/core/domain/params';
import { CardsView } from './view';
import { parsePage } from '@/core/domain/pagination';

export async function CardsContainer({ searchParams }: { searchParams: SearchParams }) {
  const year = parseYearParam(sp(searchParams, 'year'));
  const [cards, tracker, recons] = await Promise.all([
    getCardStatus(year),
    getCardTracker(year),
    getReconciliationsPage(parsePage(searchParams, 'rpage')),
  ]);

  return (
    <CardsView
      year={year}
      today={todayVN()}
      cards={cards}
      tracker={tracker}
      recons={recons}
      searchParams={searchParams}
    />
  );
}
