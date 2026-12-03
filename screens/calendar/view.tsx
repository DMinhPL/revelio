import Link from 'next/link';
import type { DaySpend } from '@/core/queries/reports';
import type { LedgerRow } from '@/core/queries/transactions';
import { Page } from '@/components/layout/page';
import { Empty, PageHeader, Section } from '@/components/layout/page-header';
import { MonthSwitcher } from '@/components/layout/period-switcher';
import { SpendingHeatmap } from '@/components/charts/heatmap';
import { TxnRow } from '@/components/finance/txn-row';
import { MONTHS_LONG, monthParam } from '@/core/domain/dates';
import { formatDayHeader, formatVnd } from '@/core/domain/format';
import { sumBig } from '@/core/domain/money';

export function CalendarView({
  year,
  month,
  days,
  day,
  dayLedger,
  today,
}: {
  year: number;
  month: number;
  days: DaySpend[];
  day?: string;
  dayLedger: LedgerRow[];
  today: string;
}) {
  const mp = monthParam(year, month);
  return (
    <Page className="calendar">
      <PageHeader
        title="Calendar"
        subtitle={`Real spending per day — ${MONTHS_LONG[month - 1]} ${year}: ${formatVnd(sumBig(days.map((d) => d.spending)))}`}
      />
      <div className="calendar__period mb-6">
        <MonthSwitcher base="/calendar" year={year} month={month} />
      </div>
      <SpendingHeatmap
        days={days.map((d) => ({
          date: d.txn_date,
          spending: Number(d.spending),
          count: Number(d.txn_count),
        }))}
        hrefFor={(date) => `/calendar?month=${mp}&day=${date}`}
        today={today}
      />
      {day && (
        <Section
          title={formatDayHeader(day)}
          className="calendar__day mt-10"
          actions={
            <Link
              className="calendar__ledger-link text-[13px] font-semibold text-primary"
              href={`/expenses?month=${day.slice(0, 7)}`}
            >
              Open in ledger
            </Link>
          }
        >
          {dayLedger.length ? (
            <div className="calendar__day-list divide-y divide-divider/60">
              {dayLedger.map((t) => (
                <TxnRow key={t.id} t={t} showDate={false} className="calendar__day-txn" />
              ))}
            </div>
          ) : (
            <Empty className="calendar__day-empty">Nothing recorded on this day.</Empty>
          )}
        </Section>
      )}
    </Page>
  );
}
