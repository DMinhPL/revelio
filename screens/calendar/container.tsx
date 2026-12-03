import { getDailySpending } from '@/core/queries/reports';
import { getLedger } from '@/core/queries/transactions';
import { monthEnd, monthStart, parseMonthParam, todayVN } from '@/core/domain/dates';
import { sp, type SearchParams } from '@/core/domain/params';
import { CalendarView } from './view';

export async function CalendarContainer({ searchParams }: { searchParams: SearchParams }) {
  const { year, month } = parseMonthParam(sp(searchParams, 'month'));
  const day = sp(searchParams, 'day');
  const [days, dayLedger] = await Promise.all([
    getDailySpending(monthStart(year, month), monthEnd(year, month)),
    day && /^\d{4}-\d{2}-\d{2}$/.test(day)
      ? getLedger({ from: day, to: day })
      : Promise.resolve([]),
  ]);
  return (
    <CalendarView
      year={year}
      month={month}
      days={days}
      day={day}
      dayLedger={dayLedger}
      today={todayVN()}
    />
  );
}
