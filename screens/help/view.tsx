import Link from 'next/link';
import { Page } from '@/components/layout/page';
import { PageHeader, Section } from '@/components/layout/page-header';

const SCREENS: [string, string, string][] = [
  [
    '/dashboard',
    'Dashboard',
    'Net worth, liquid, spending power, card debt, today/this month vs budget, monthly routine.',
  ],
  [
    '/expenses',
    'Expenses',
    'The month sheets rebuilt: quick-add, ledger by day, per-wallet day totals, edit, void/restore.',
  ],
  [
    '/income',
    'Income',
    'Income by wallet × month (with the check row) and by source; split one income over wallets.',
  ],
  [
    '/transfers',
    'Transfers',
    'Moves between your wallets and card payments (two legs, never spending); unpaired import legs; adjustments.',
  ],
  ['/wallets', 'Wallets', 'Group 1: opening + in − out = current; consolidated totals.'],
  [
    '/cards',
    'Credit cards',
    'Group 2: limit, outstanding, available, due soon; tracker; statement reconciliation.',
  ],
  ['/budgets', 'Budgets', 'Monthly allocation per group or category; progress = spent ÷ budget.'],
  [
    '/manage/import',
    'Import & sync',
    'Upload the workbook; preview; resolve unknown names; reconcile; commit; undo.',
  ],
];

export function HelpView() {
  return (
    <Page className="help">
      <PageHeader
        className="help__header"
        title="Help"
        subtitle="How Revelio replaces the Personal Spending Management workbook"
      />
      <Section className="help__signs" title="Sign convention">
        <p className="help__signs-text text-[14px]">
          <b>−</b> money leaves the wallet (expense, transfer out, card charge) · <b>+</b> money
          enters (income, transfer in, refund, card payment). Amounts are whole VND — type{' '}
          <code>35000</code>, <code>35.000</code> or <code>35k</code>.
        </p>
      </Section>
      <Section className="help__types" title="Transaction types">
        <ul className="help__type-list list-disc space-y-1 pl-5 text-[14px]">
          <li className="help__type-item">
            <b>Expense</b> — real spending (the only type counted as spending).
          </li>
          <li className="help__type-item">
            <b>Income</b> — real income; derived from transactions (the sheet&apos;s income table
            was empty).
          </li>
          <li className="help__type-item">
            <b>Transfer</b> — between your own wallets, 2 legs that must add up to 0 (Savings, Fund
            Certificates…).
          </li>
          <li className="help__type-item">
            <b>Card payment</b> — paying a credit card from a bank (the sheet counted it as spending
            twice).
          </li>
          <li className="help__type-item">
            <b>Adjustment</b> — dated, noted correction (reconciliation, constants carried from the
            sheet). Immutable: void and re-create.
          </li>
        </ul>
      </Section>
      <Section className="help__balances" title="How balances are calculated">
        <ul className="help__formula-list list-disc space-y-1 pl-5 text-[14px]">
          <li className="help__formula-item">
            Wallet balance = opening balance of the year + Σ signed amounts.
          </li>
          <li className="help__formula-item">
            Card outstanding = MAX(−balance, 0); available = MAX(0, MIN(limit, limit −
            outstanding)); due soon = MAX(outstanding − this month&apos;s charges, 0).
          </li>
          <li className="help__formula-item">
            Liquid = spendable wallets (Cash, banks, Momo); spending power = liquid + credit
            available; net worth = all wallets − card debt.
          </li>
          <li className="help__formula-item">
            All formulas live in PostgreSQL (<code>core/db/sql/02_formulas.sql</code>); every screen
            reads them, nothing is computed twice.
          </li>
        </ul>
      </Section>
      <Section className="help__screens" title="Screens">
        <ul className="help__screen-list space-y-1 text-[14px]">
          {SCREENS.map(([href, name, text]) => (
            <li key={href} className="help__screen-item">
              <Link className="help__screen-link font-semibold text-primary" href={href}>
                {name}
              </Link>{' '}
              — {text}
            </li>
          ))}
        </ul>
      </Section>
      <Section className="help__routine" title="Monthly routine">
        <ol className="help__routine-list list-decimal space-y-1 pl-5 text-[14px]">
          <li className="help__routine-step">
            Enter this month&apos;s income (split across wallets if needed).
          </li>
          <li className="help__routine-step">
            Pay credit card bills as a <b>card payment</b> transfer (bank → card).
          </li>
          <li className="help__routine-step">
            Contribute to Fund Certificates as a transfer into that wallet.
          </li>
          <li className="help__routine-step">
            Log expenses daily; reconcile cards with the statement once a month.
          </li>
        </ol>
      </Section>
    </Page>
  );
}
