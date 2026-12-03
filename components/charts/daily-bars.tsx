'use client';

import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCompact, formatVnd } from '@/core/domain/format';

export type DailyPoint = { date: string; spending: number };

/**
 * DailySpendBars (plan §8b.5): one bar per day; the highlighted day at 100% primary,
 * the rest at 20%. Single series → no legend; the section title names it.
 */
export function DailyBars({
  data,
  highlight,
  height = 140,
}: {
  data: DailyPoint[];
  highlight?: string;
  height?: number;
}) {
  return (
    <div style={{ height }} className="daily-bars w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barCategoryGap={2}>
          <XAxis
            dataKey="date"
            tickFormatter={(d: string) => String(Number(d.slice(8, 10)))}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            tick={{ fontSize: 11, fill: '#404852', opacity: 0.6 }}
          />
          <YAxis hide />
          <Tooltip
            cursor={{ fill: 'rgba(21,122,255,0.06)' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as DailyPoint;
              return (
                <div className="daily-bars__tooltip rounded-button bg-app px-3 py-2 text-[12px] text-white shadow-lg">
                  <div className="text-white/60">{p.date}</div>
                  <div className="num font-semibold">{formatVnd(p.spending)}</div>
                </div>
              );
            }}
          />
          <Bar dataKey="spending" radius={[4, 4, 0, 0]} maxBarSize={16} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.date} fill="#157AFF" fillOpacity={d.date === highlight ? 1 : 0.2} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <span className="daily-bars__summary sr-only">
        Daily spending, highest {formatCompact(Math.max(0, ...data.map((d) => d.spending)))}
      </span>
    </div>
  );
}
