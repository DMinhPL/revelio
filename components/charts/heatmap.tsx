import Link from 'next/link';
import { formatVnd } from '@/core/domain/format';
import { weekdayMon0 } from '@/core/domain/dates';

export type HeatDay = { date: string; spending: number; count: number };

const STEPS = [0.08, 0.25, 0.45, 0.7, 1]; // one hue (primary), light → dark

/** Month calendar heatmap: sequential single hue; each cell links to that day's ledger. */
export function SpendingHeatmap({
  days,
  hrefFor,
  today,
}: {
  days: HeatDay[];
  hrefFor: (date: string) => string;
  today?: string;
}) {
  const max = Math.max(1, ...days.map((d) => d.spending));
  const lead = days.length ? weekdayMon0(days[0].date) : 0;
  const level = (v: number) =>
    v <= 0 ? -1 : Math.min(STEPS.length - 1, Math.floor((v / max) * STEPS.length));
  return (
    <div className="heatmap">
      <div className="heatmap__weekdays grid grid-cols-7 gap-2 text-center text-[11px] font-semibold uppercase tracking-[0.6px] text-ink-2/60">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="heatmap__weekday">
            {d}
          </div>
        ))}
      </div>
      <div className="heatmap__grid mt-2 grid grid-cols-7 gap-2">
        {Array.from({ length: lead }).map((_, i) => (
          <div key={`pad${i}`} className="heatmap__pad" />
        ))}
        {days.map((d) => {
          const l = level(d.spending);
          const dark = l >= 3;
          return (
            <Link
              key={d.date}
              href={hrefFor(d.date)}
              title={`${d.date}: ${formatVnd(d.spending)} · ${d.count} transaction(s)`}
              className={`heatmap__day ${l < 0 ? 'heatmap__day--empty' : `heatmap__day--level-${l}`} ${d.date === today ? 'heatmap__day--today' : ''} flex aspect-[1.4] flex-col justify-between rounded-button p-2 text-left ring-primary transition hover:ring-2 ${d.date === today ? 'ring-2 ring-app' : ''}`}
              style={{
                background: l < 0 ? 'rgb(255 255 255 / 0.5)' : `rgba(21,122,255,${STEPS[l]})`,
              }}
            >
              <span
                className={`heatmap__day-number text-[12px] font-semibold ${dark ? 'text-white' : 'text-heading'}`}
              >
                {Number(d.date.slice(8, 10))}
              </span>
              {d.spending > 0 && (
                <span
                  className={`heatmap__day-amount num truncate text-[11px] ${dark ? 'text-white' : 'text-ink'}`}
                >
                  {formatVnd(d.spending, { symbol: false })}
                </span>
              )}
            </Link>
          );
        })}
      </div>
      <div className="heatmap__legend mt-3 flex items-center gap-2 text-[11px] text-ink-2/70">
        Less
        {STEPS.map((s) => (
          <span
            key={s}
            className="heatmap__legend-step size-3 rounded-sm"
            style={{ background: `rgba(21,122,255,${s})` }}
          />
        ))}
        More · max {formatVnd(max)}
      </div>
    </div>
  );
}
