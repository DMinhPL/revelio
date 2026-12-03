'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCompact, formatVnd } from '@/core/domain/format';

export type MonthPoint = { label: string; income: number; spending: number };

// Validated pair (dataviz validator, light surface): CVD ΔE 23.0, normal ΔE 23.9.
const INCOME = '#1F8A6E';
const SPENDING = '#157AFF';

/** Income vs real spending per month, grouped bars on one axis, legend + tooltip. */
export function IncomeSpendChart({ data, height = 260 }: { data: MonthPoint[]; height?: number }) {
  return (
    <div style={{ height }} className="income-spend-chart w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} barGap={2}>
          <CartesianGrid vertical={false} stroke="#ECEFF5" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: '#404852' }}
          />
          <YAxis
            tickFormatter={(v: number) => formatCompact(v)}
            tickLine={false}
            axisLine={false}
            width={56}
            tick={{ fontSize: 11, fill: '#404852', opacity: 0.7 }}
          />
          <Tooltip
            cursor={{ fill: 'rgba(16,16,16,0.04)' }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as MonthPoint;
              return (
                <div className="income-spend-chart__tooltip rounded-button bg-app px-3 py-2 text-[12px] text-white shadow-lg">
                  <div className="income-spend-chart__tooltip-title mb-1 font-semibold">
                    {label}
                  </div>
                  <div className="income-spend-chart__tooltip-income flex items-center gap-2">
                    <span className="size-2 rounded-full" style={{ background: INCOME }} />
                    Income <span className="num ml-auto pl-3">{formatVnd(p.income)}</span>
                  </div>
                  <div className="income-spend-chart__tooltip-spending flex items-center gap-2">
                    <span className="size-2 rounded-full" style={{ background: SPENDING }} />
                    Spending <span className="num ml-auto pl-3">{formatVnd(p.spending)}</span>
                  </div>
                  <div className="income-spend-chart__tooltip-net mt-1 border-t border-white/20 pt-1 text-white/70">
                    Net{' '}
                    <span className="num">{formatVnd(p.income - p.spending, { sign: true })}</span>
                  </div>
                </div>
              );
            }}
          />
          <Legend
            iconType="circle"
            iconSize={8}
            wrapperStyle={{ fontSize: 12, color: '#273240' }}
          />
          <Bar
            name="Income"
            dataKey="income"
            fill={INCOME}
            radius={[4, 4, 0, 0]}
            maxBarSize={18}
            isAnimationActive={false}
          />
          <Bar
            name="Spending"
            dataKey="spending"
            fill={SPENDING}
            radius={[4, 4, 0, 0]}
            maxBarSize={18}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
