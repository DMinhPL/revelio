import { getLedger, getTransaction, getAuditHistory } from '@/core/queries/transactions';
import { getCardStatus, getWalletBalances } from '@/core/queries/summary';
import { getCategoryOptions, getWalletOptions } from '@/core/queries/catalog';
import { monthEnd, monthStart, parseMonthParam, todayVN } from '@/core/domain/dates';
import { sp, spIds, spList, type SearchParams } from '@/core/domain/params';
import { ExpensesView } from './view';

export async function ExpensesContainer({ searchParams }: { searchParams: SearchParams }) {
  // ?day=YYYY-MM-DD opens the day dialog and decides the month shown behind it.
  const dayParam = sp(searchParams, 'day');
  const day =
    dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) && !Number.isNaN(Date.parse(dayParam))
      ? dayParam
      : null;
  const { year, month } = parseMonthParam(day ? day.slice(0, 7) : sp(searchParams, 'month'));
  const filter = {
    from: monthStart(year, month),
    to: monthEnd(year, month),
    q: sp(searchParams, 'q'),
    walletIds: spIds(searchParams, 'wallet'),
    categoryIds: spIds(searchParams, 'category'),
    types: spList(searchParams, 'type'),
    showVoided: sp(searchParams, 'voided') === '1',
  };
  const editId = Number(sp(searchParams, 'edit')) || null;
  const [ledger, balances, cards, wallets, categories, editing, history] = await Promise.all([
    getLedger(filter),
    getWalletBalances(year),
    getCardStatus(year),
    getWalletOptions(),
    getCategoryOptions(),
    editId ? getTransaction(editId) : Promise.resolve(undefined),
    editId ? getAuditHistory('transactions', editId) : Promise.resolve([]),
  ]);
  const today = todayVN();
  const defaultDate = today.startsWith(`${year}-${String(month).padStart(2, '0')}`)
    ? today
    : monthStart(year, month);
  return (
    <ExpensesView
      year={year}
      month={month}
      filter={filter}
      params={Object.fromEntries(
        Object.entries(searchParams).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : v]),
      )}
      ledger={ledger}
      balances={balances}
      cards={cards}
      wallets={wallets}
      categories={categories}
      day={day ?? (editing ? editing.txn_date : null)}
      editing={editing ?? null}
      history={history}
      today={today}
      defaultDate={defaultDate}
    />
  );
}
