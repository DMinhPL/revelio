import type { CategoryOption, SubscriptionRow, WalletOption } from '@/core/queries/catalog';
import {
  markSubscriptionPaid,
  saveSubscription,
  toggleSubscription,
} from '@/core/actions/planning';
import { Page } from '@/components/layout/page';
import { PageHeader, Section } from '@/components/layout/page-header';
import { ActionButton, ActionForm } from '@/components/forms/action-form';
import { Field, Select } from '@/components/forms/fields';
import { formatDate, formatVnd } from '@/core/domain/format';
import { daysInMonth, isoDate, parts, shiftMonth } from '@/core/domain/dates';
import { sumBig } from '@/core/domain/money';
import { MoneyInput } from '@/components/forms/money-input';

function nextBilling(today: string, day: number): string {
  const { year, month, day: d } = parts(today);
  if (day >= d) return isoDate(year, month, Math.min(day, daysInMonth(year, month)));
  const n = shiftMonth(year, month, 1);
  return isoDate(n.year, n.month, Math.min(day, daysInMonth(n.year, n.month)));
}

export function SubscriptionsView({
  today,
  subs,
  wallets,
  categories,
}: {
  today: string;
  subs: SubscriptionRow[];
  wallets: WalletOption[];
  categories: CategoryOption[];
}) {
  const active = subs.filter((s) => s.active);
  const { year, month } = parts(today);
  return (
    <Page className="subscriptions">
      <PageHeader
        className="subscriptions__header"
        title="Subscriptions"
        subtitle={`${active.length} active · ${formatVnd(sumBig(active.map((s) => s.amount)))} per month`}
      />
      <Section className="subscriptions__services" title="Services">
        <table className="subscriptions__table tbl">
          <thead>
            <tr>
              <th>Service</th>
              <th className="r">Monthly price</th>
              <th>Next billing</th>
              <th>Wallet</th>
              <th>Account</th>
              <th>This month</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {subs.map((s) => (
              <tr
                key={s.id}
                className={`subscriptions__row ${s.active ? '' : 'subscriptions__row--inactive opacity-50'} ${s.paid_this_month ? 'subscriptions__row--paid' : ''}`}
              >
                <td className="subscriptions__service font-medium">
                  {s.service}
                  <div className="subscriptions__category text-[11px] text-ink-2/60">
                    {s.category}
                  </div>
                </td>
                <td className="subscriptions__price r">{formatVnd(s.amount)}</td>
                <td className="subscriptions__next-billing text-[13px]">
                  {s.active ? formatDate(nextBilling(today, s.billing_day)) : '—'}
                </td>
                <td className="subscriptions__wallet text-[13px]">{s.wallet ?? '—'}</td>
                <td className="subscriptions__account text-[13px]">{s.account_label}</td>
                <td className="subscriptions__this-month">
                  {s.paid_this_month ? (
                    <span className="subscriptions__paid text-[13px] text-success-text">
                      Paid ✓
                    </span>
                  ) : s.active && Number(s.amount) > 0 ? (
                    <ActionForm
                      className="subscriptions__mark-paid-form"
                      action={markSubscriptionPaid}
                      inline
                      submitLabel="Mark paid"
                      submitClassName="btn-ghost btn-sm"
                      reset={false}
                    >
                      <input type="hidden" name="id" value={s.id} />
                      <input
                        type="hidden"
                        name="txnDate"
                        value={isoDate(
                          year,
                          month,
                          Math.min(s.billing_day, daysInMonth(year, month)),
                        )}
                      />
                      <Select
                        name="walletId"
                        options={wallets}
                        defaultValue={s.wallet_id}
                        required
                        className="subscriptions__wallet-select h-7 w-32 text-[12px]"
                      />
                    </ActionForm>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="subscriptions__actions-cell text-right">
                  <div className="subscriptions__actions flex justify-end gap-1">
                    <details className="subscriptions__edit relative">
                      <summary className="subscriptions__edit-toggle btn btn-ghost btn-sm list-none">
                        Edit
                      </summary>
                      <div className="subscriptions__edit-popover absolute right-0 z-10 mt-1 w-[420px] rounded-card bg-white p-4 text-left shadow-xl ring-1 ring-divider">
                        <SubscriptionForm s={s} wallets={wallets} categories={categories} />
                      </div>
                    </details>
                    <ActionButton
                      action={toggleSubscription}
                      fields={{ id: s.id }}
                      label={s.active ? 'Deactivate' : 'Reactivate'}
                    />
                  </div>
                </td>
              </tr>
            ))}
            <tr className="subscriptions__total total">
              <td>Monthly total (active)</td>
              <td className="r">{formatVnd(sumBig(active.map((s) => s.amount)))}</td>
              <td colSpan={5} />
            </tr>
          </tbody>
        </table>
      </Section>
      <Section className="subscriptions__add" title="Add subscription">
        <div className="subscriptions__add-card card">
          <SubscriptionForm wallets={wallets} categories={categories} />
        </div>
      </Section>
    </Page>
  );
}

function SubscriptionForm({
  s,
  wallets,
  categories,
}: {
  s?: SubscriptionRow;
  wallets: WalletOption[];
  categories: CategoryOption[];
}) {
  return (
    <ActionForm
      className={
        s ? 'subscription-form subscription-form--edit' : 'subscription-form subscription-form--new'
      }
      action={saveSubscription}
      reset={!s}
      submitLabel={s ? 'Save' : 'Add'}
    >
      {s && <input type="hidden" name="id" value={s.id} />}
      <input type="hidden" name="active" value={s && !s.active ? '' : 'on'} />
      <div className="subscription-form__fields grid grid-cols-2 gap-3">
        <Field label="Service">
          <input
            className="subscription-form__service-input input"
            name="service"
            defaultValue={s?.service}
            required
          />
        </Field>
        <Field label="Monthly price">
          <MoneyInput
            className="subscription-form__amount-input input"
            name="amount"
            defaultValue={s?.amount}
            required
          />
        </Field>
        <Field label="Billing day">
          <input
            className="subscription-form__billing-day-input input"
            type="number"
            min={1}
            max={31}
            name="billingDay"
            defaultValue={s?.billing_day ?? 1}
            required
          />
        </Field>
        <Field label="Account label">
          <input
            className="subscription-form__account-input input"
            name="accountLabel"
            defaultValue={s?.account_label ?? ''}
          />
        </Field>
        <Field label="Wallet">
          <Select
            className="subscription-form__wallet-select"
            name="walletId"
            options={wallets}
            defaultValue={s?.wallet_id}
          />
        </Field>
        <Field label="Category">
          <Select
            className="subscription-form__category-select"
            name="categoryId"
            options={categories}
            defaultValue={s?.category_id}
          />
        </Field>
      </div>
    </ActionForm>
  );
}
