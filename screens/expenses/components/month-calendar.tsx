import Link from 'next/link';
import clsx from 'clsx';
import type { LedgerRow } from '@/core/queries/transactions';
import { Amount } from '@/components/finance/amount';
import { daysInMonth, isoDate, shiftMonth, weekdayMon0 } from '@/core/domain/dates';
import { formatCompact } from '@/core/domain/format';
import { absBig, toBig } from '@/core/domain/money';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_CHIPS = 3;

/** Net movement of a day as the ledger shows it: voided rows and adjustments excluded. */
export function dayNet(txns: LedgerRow[]): bigint {
  return txns.reduce(
    (s, t) => (t.voided_at || t.txn_type === 'adjustment' ? s : s + toBig(t.amount)),
    0n,
  );
}

type Cell = { date: string; day: number; inMonth: boolean };

function monthCells(year: number, month: number): Cell[] {
  const first = isoDate(year, month, 1);
  const lead = weekdayMon0(first);
  const dim = daysInMonth(year, month);
  const prev = shiftMonth(year, month, -1);
  const next = shiftMonth(year, month, 1);
  const prevDim = daysInMonth(prev.year, prev.month);
  const total = Math.ceil((lead + dim) / 7) * 7;
  return Array.from({ length: total }, (_, i) => {
    const d = i - lead + 1;
    if (d < 1)
      return {
        date: isoDate(prev.year, prev.month, prevDim + d),
        day: prevDim + d,
        inMonth: false,
      };
    if (d > dim)
      return { date: isoDate(next.year, next.month, d - dim), day: d - dim, inMonth: false };
    return { date: isoDate(year, month, d), day: d, inMonth: true };
  });
}

/**
 * Google-Calendar-style month grid (Monday first). Each day links to its day dialog
 * (`dayHref`), shows the day's net and the first few transactions as chips.
 */
export function MonthCalendar({
  year,
  month,
  days,
  today,
  selected,
  dayHref,
}: {
  year: number;
  month: number;
  days: Map<string, LedgerRow[]>;
  today: string;
  selected: string | null;
  dayHref: (date: string) => string;
}) {
  const cells = monthCells(year, month);
  return (
    <div className="expenses-calendar glass overflow-hidden rounded-[18px]">
      <div className="expenses-calendar__weekdays grid grid-cols-7">
        {WEEKDAYS.map((w, i) => (
          <div
            key={w}
            className={clsx(
              'expenses-calendar__weekday',
              i >= 5 && 'expenses-calendar__weekday--weekend',
            )}
          >
            {w}
          </div>
        ))}
      </div>
      <div className="expenses-calendar__grid grid grid-cols-7">
        {cells.map((c) => {
          const txns = c.inMonth ? (days.get(c.date) ?? []) : [];
          const live = txns.filter((t) => !t.voided_at);
          const net = dayNet(txns);
          const more = live.length - MAX_CHIPS;
          return (
            <Link
              key={c.date}
              href={dayHref(c.date)}
              scroll={false}
              aria-label={`${c.date}: ${live.length} transaction(s)`}
              className={clsx(
                'expenses-calendar__day',
                !c.inMonth && 'expenses-calendar__day--outside',
                c.date === today && 'expenses-calendar__day--today',
                c.date === selected && 'expenses-calendar__day--selected',
                live.length > 0 && 'expenses-calendar__day--has-txns',
              )}
            >
              <div className="expenses-calendar__day-head">
                <span className="expenses-calendar__day-number">{c.day}</span>
                {live.length > 0 && net !== 0n && (
                  <span className="expenses-calendar__day-net num">
                    <Amount value={net} />
                  </span>
                )}
              </div>
              <ul className="expenses-calendar__chips">
                {live.slice(0, MAX_CHIPS).map((t) => (
                  <li
                    key={t.id}
                    className={clsx(
                      'expenses-calendar__chip',
                      toBig(t.amount) > 0n && 'expenses-calendar__chip--in',
                    )}
                    style={{ '--chip': t.group_color ?? '#94a3b8' } as React.CSSProperties}
                    title={`${t.description || t.category || '—'} · ${t.wallet}`}
                  >
                    <span className="expenses-calendar__chip-text">
                      {t.description || t.category || '—'}
                    </span>
                    <span className="expenses-calendar__chip-amount num">
                      {formatCompact(absBig(toBig(t.amount)))}
                    </span>
                  </li>
                ))}
                {more > 0 && <li className="expenses-calendar__more">+{more} more</li>}
              </ul>
              {live.length > 0 && <span className="expenses-calendar__count">{live.length}</span>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
