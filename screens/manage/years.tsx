import { getLockedYears, getOpenings, getYearsWithData } from '@/core/queries/catalog';
import { getWalletBalances } from '@/core/queries/summary';
import { lockYear, rolloverYear, setOpeningBalance, unlockYear } from '@/core/actions/planning';
import { Page } from '@/components/layout/page';
import { PageHeader, Section } from '@/components/layout/page-header';
import { YearSwitcher } from '@/components/layout/period-switcher';
import { ActionButton, ActionForm } from '@/components/forms/action-form';
import { formatVnd } from '@/core/domain/format';
import { parseYearParam } from '@/core/domain/dates';
import { sp, type SearchParams } from '@/core/domain/params';
import { MoneyInput } from '@/components/forms/money-input';

export async function ManageYears({ searchParams }: { searchParams: SearchParams }) {
  const year = parseYearParam(sp(searchParams, 'year'));
  const [openings, locked, years, closing] = await Promise.all([
    getOpenings(year),
    getLockedYears(),
    getYearsWithData(),
    getWalletBalances(year),
  ]);
  const isLocked = locked.some((l) => l.year === year);
  return (
    <Page className={isLocked ? 'manage-years manage-years--locked' : 'manage-years'}>
      <PageHeader
        className="manage-years__header"
        title="Year setup"
        subtitle={`Years with data: ${years.join(', ') || 'none yet'}`}
        actions={<YearSwitcher base="/manage/years" year={year} />}
      />
      <Section
        className="manage-years__openings"
        title={`Opening balances ${year}`}
        actions={
          isLocked ? (
            <span className="manage-years__locked-badge text-[13px] font-semibold text-danger">
              Locked
            </span>
          ) : undefined
        }
      >
        <table className="manage-years__opening-table tbl">
          <thead>
            <tr>
              <th>Wallet</th>
              <th className="r">Current opening</th>
              <th>Set opening balance</th>
            </tr>
          </thead>
          <tbody>
            {openings.map((o) => (
              <tr key={o.wallet_id} className="manage-years__opening-row">
                <td className="manage-years__opening-wallet font-medium">{o.name}</td>
                <td className="manage-years__opening-current r">
                  {o.opening_balance === null ? (
                    <span className="manage-years__opening-unset text-ink-2/50">not set</span>
                  ) : (
                    formatVnd(o.opening_balance)
                  )}
                </td>
                <td className="manage-years__opening-edit">
                  <ActionForm
                    className="manage-years__opening-form"
                    action={setOpeningBalance}
                    inline
                    reset={false}
                    submitLabel="Save"
                    submitClassName="btn-ghost btn-sm"
                    confirm="Change the opening balance? Every balance for this year moves by the difference."
                  >
                    <input type="hidden" name="walletId" value={o.wallet_id} />
                    <input type="hidden" name="year" value={year} />
                    <MoneyInput
                      className="manage-years__opening-input input h-8 w-40"
                      name="openingBalance"
                      defaultValue={o.opening_balance}
                      placeholder="0"
                      disabled={isLocked}
                      required
                    />
                    <input
                      className="manage-years__opening-note-input input h-8 w-48"
                      name="note"
                      defaultValue={o.note ?? ''}
                      placeholder="note"
                      disabled={isLocked}
                    />
                  </ActionForm>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="manage-years__openings-hint mt-2 text-[12px] text-ink-2/60">
          Credit cards have no opening balance: debt carries over as a dated &quot;Opening
          debt&quot; adjustment on 1 January.
        </p>
      </Section>

      <Section className="manage-years__rollover" title={`Start ${year + 1}`}>
        <div className="manage-years__rollover-card card">
          <p className="manage-years__rollover-hint mb-3 text-[13px] text-ink-2/70">
            Preview of closing balances on 31 Dec {year} → opening balances for {year + 1}. Card
            debt is carried as an adjustment; budgets are copied.
          </p>
          <table className="manage-years__closing-table tbl mb-4">
            <tbody>
              {closing.map((c) => (
                <tr key={c.wallet_id} className="manage-years__closing-row">
                  <td className="manage-years__closing-wallet">{c.short_name}</td>
                  <td className="manage-years__closing-balance r">
                    {c.wallet_type === 'credit_card'
                      ? `debt ${formatVnd(-Number(c.balance) > 0 ? -Number(c.balance) : 0)}`
                      : formatVnd(c.balance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ActionButton
            action={rolloverYear}
            fields={{ year }}
            label={`Start ${year + 1}`}
            variant="primary"
            confirm={`Write ${year + 1} opening balances from ${year} closing balances?`}
          />
        </div>
      </Section>

      <Section className="manage-years__lock" title="Lock">
        <p className="manage-years__lock-hint mb-3 text-[13px] text-ink-2/70">
          A locked year is read-only: no transaction or opening balance in it can change until you
          unlock it.
        </p>
        {isLocked ? (
          <ActionButton
            action={unlockYear}
            fields={{ year }}
            label={`Unlock ${year}`}
            confirm={`Unlock ${year}?`}
          />
        ) : (
          <ActionButton
            action={lockYear}
            fields={{ year }}
            label={`Lock ${year}`}
            variant="danger"
            confirm={`Lock ${year}? Edits will be rejected.`}
          />
        )}
      </Section>
    </Page>
  );
}
