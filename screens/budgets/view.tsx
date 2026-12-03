import type { BudgetRow, BudgetVsActual } from '@/core/queries/budgets';
import type { CategoryOption, GroupRow } from '@/core/queries/catalog';
import type { MonthOverview } from '@/core/queries/reports';
import { copyBudgetsToYear, deleteBudget, upsertBudget } from '@/core/actions/planning';
import { Page } from '@/components/layout/page';
import { Empty, PageHeader, Section } from '@/components/layout/page-header';
import { MonthSwitcher } from '@/components/layout/period-switcher';
import { Dot, ProgressBar } from '@/components/finance/amount';
import { ActionButton, ActionForm } from '@/components/forms/action-form';
import { Field } from '@/components/forms/fields';
import { formatPct, formatVnd } from '@/core/domain/format';
import { MONTHS, MONTHS_LONG } from '@/core/domain/dates';
import { sumBig, toBig } from '@/core/domain/money';
import { MoneyInput } from '@/components/forms/money-input';

type Props = {
  year: number;
  month: number;
  vsActual: BudgetVsActual[];
  budgets: BudgetRow[];
  categories: CategoryOption[];
  groups: GroupRow[];
  overview: MonthOverview[];
};

export function BudgetsView(p: Props) {
  const annualIncome = sumBig(p.overview.map((o) => o.income));
  const avgIncome = annualIncome / 12n;
  const everyMonth = p.budgets.filter((b) => b.month === null);
  const overrides = p.budgets.filter((b) => b.month !== null);
  const planned = sumBig(everyMonth.map((b) => b.amount));

  return (
    <Page className="budgets">
      <PageHeader
        className="budgets__header"
        title="Budgets"
        subtitle="Monthly budget allocation — a plan, it never blocks spending"
      />
      <div className="budgets__period mb-6">
        <MonthSwitcher base="/budgets" year={p.year} month={p.month} />
      </div>

      <Section
        className="budgets__vs-actual"
        title={`Budget vs actual — ${MONTHS_LONG[p.month - 1]} ${p.year}`}
      >
        {p.vsActual.length ? (
          <div className="budgets__vs-actual-grid grid gap-4 md:grid-cols-2">
            {p.vsActual.map((b) => {
              const pct = b.used_pct === null ? 0 : Number(b.used_pct);
              return (
                <div
                  key={b.target + b.target_name}
                  className={`budgets__target-card ${pct > 100 ? 'budgets__target-card--over-budget' : ''} rounded-card bg-surface-muted p-4`}
                >
                  <div className="budgets__target-head mb-2 flex items-center justify-between gap-2">
                    <span className="budgets__target-name flex items-center gap-2 font-medium">
                      <Dot color={b.color} /> {b.target_name}
                      {b.cat_type === 'transfer' && (
                        <span className="budgets__target-transfer-note text-[11px] text-ink-2/60">
                          (transfer category: transfers are not spending, so actual stays 0)
                        </span>
                      )}
                    </span>
                    <span
                      className={`budgets__target-pct text-[13px] font-semibold ${pct > 100 ? 'text-danger' : ''}`}
                    >
                      {formatPct(b.used_pct)}
                    </span>
                  </div>
                  <ProgressBar value={Number(b.actual)} max={Number(b.budget)} />
                  <div className="budgets__target-foot mt-2 flex justify-between text-[12px] text-ink-2/70">
                    <span className="budgets__target-spent num">
                      {formatVnd(b.actual)} of {formatVnd(b.budget)}
                    </span>
                    <span className="budgets__target-remaining num">
                      {toBig(b.remaining) >= 0n
                        ? `${formatVnd(b.remaining)} left`
                        : `${formatVnd(-toBig(b.remaining))} over`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Empty className="budgets__vs-actual-empty">
            No budgets for {p.year}. Add one below or copy last year&apos;s.
          </Empty>
        )}
      </Section>

      <Section className="budgets__allocation" title={`Allocation ${p.year}`}>
        <table className="budgets__allocation-table tbl">
          <thead>
            <tr>
              <th>Target</th>
              <th>Applies to</th>
              <th className="r">Monthly budget</th>
              <th className="r">% of income</th>
              <th>Notes</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {[...everyMonth, ...overrides].map((b) => (
              <tr
                key={b.id}
                className={
                  b.month
                    ? 'budgets__allocation-row budgets__allocation-row--override'
                    : 'budgets__allocation-row'
                }
              >
                <td className="budgets__allocation-target">
                  <span className="flex items-center gap-2">
                    <Dot color={b.color} />
                    {b.target_name}{' '}
                    <span className="budgets__allocation-kind text-[11px] text-ink-2/50">
                      {b.target_kind}
                    </span>
                  </span>
                </td>
                <td className="budgets__allocation-month text-[13px]">
                  {b.month ? MONTHS[b.month - 1] : 'every month'}
                </td>
                <td className="budgets__allocation-amount r font-semibold">
                  {formatVnd(b.amount)}
                </td>
                <td className="budgets__allocation-pct r">
                  {avgIncome > 0n
                    ? formatPct((Number(b.amount) / Number(avgIncome)) * 100, 1)
                    : '—'}
                </td>
                <td className="budgets__allocation-note text-[13px] text-ink-2/80">{b.note}</td>
                <td className="budgets__allocation-actions text-right">
                  <ActionButton
                    action={deleteBudget}
                    fields={{ id: b.id }}
                    label="Remove"
                    variant="danger"
                    confirm="Remove this budget line?"
                  />
                </td>
              </tr>
            ))}
            <tr className="budgets__allocation-total total">
              <td colSpan={2}>Total planned (every month)</td>
              <td className="r">{formatVnd(planned)}</td>
              <td className="r">
                {avgIncome > 0n ? formatPct((Number(planned) / Number(avgIncome)) * 100, 1) : '—'}
              </td>
              <td colSpan={2} />
            </tr>
          </tbody>
        </table>
        <p className="budgets__allocation-hint mt-2 text-[12px] text-ink-2/60">
          % of income = monthly budget ÷ (annual income ÷ 12) (F18). Average monthly income {p.year}
          : {formatVnd(avgIncome)}.
        </p>
      </Section>

      <Section className="budgets__edit" title="Add or change a budget">
        <div className="budgets__edit-card card">
          <ActionForm
            className="budgets__edit-form"
            action={upsertBudget}
            submitLabel="Save budget"
          >
            <input type="hidden" name="year" value={p.year} />
            <div className="budgets__edit-fields grid grid-cols-2 gap-3 md:grid-cols-4">
              <Field label="Target">
                <select
                  name="target"
                  className="budgets__target-select input"
                  required
                  defaultValue=""
                >
                  <option value="">Pick…</option>
                  <optgroup label="Groups">
                    {p.groups.map((g) => (
                      <option key={g.id} value={`group:${g.id}`}>
                        {g.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Categories">
                    {p.categories.map((c) => (
                      <option key={c.id} value={`category:${c.id}`}>
                        {c.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </Field>
              <Field label="Month">
                <select name="month" className="budgets__month-select input" defaultValue="">
                  <option value="">Every month</option>
                  {MONTHS.map((m, i) => (
                    <option key={m} value={i + 1}>
                      {m} only
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Monthly amount">
                <MoneyInput
                  className="budgets__amount-input input"
                  name="amount"
                  placeholder="2,500,000"
                  required
                />
              </Field>
              <Field label="Note">
                <input className="budgets__note-input input" name="note" placeholder="Ăn uống" />
              </Field>
            </div>
          </ActionForm>
        </div>
      </Section>

      <Section className="budgets__copy" title="Copy to another year">
        <ActionForm
          className="budgets__copy-form"
          action={copyBudgetsToYear}
          inline
          submitLabel="Copy"
          submitClassName="btn-ghost"
        >
          <input type="hidden" name="fromYear" value={p.year} />
          <Field label={`Copy ${p.year} budgets to`}>
            <input
              className="budgets__copy-year-input input w-28"
              name="toYear"
              type="number"
              defaultValue={p.year + 1}
            />
          </Field>
        </ActionForm>
      </Section>
    </Page>
  );
}
