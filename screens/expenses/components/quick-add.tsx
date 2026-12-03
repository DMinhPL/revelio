'use client';

import { useActionState, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ActionResult, ServerAction } from '@/core/domain/action-result';
import type { Option } from '@/components/forms/types';
import { FormStatus } from '@/components/forms/action-form';
import { MoneyInput } from '@/components/forms/money-input';
import { Field } from '@/components/forms/fields';
import clsx from 'clsx';

type Cat = Option & { group: string; flow: string };

/**
 * Quick-add (plan G6: < 10 seconds). Category is suggested from history when the
 * description loses focus; direction flips to "in" for income categories.
 * layout="row": one compact line (Expenses). layout="stacked": labelled two-column form (dialogs).
 * redirectTo: after a save, go there instead of staying for the next entry; `{date}` and `{month}`
 * are filled from the saved transaction (e.g. "/expenses?month={month}").
 */
export function QuickAdd({
  action,
  suggest,
  wallets,
  categories,
  defaultDate,
  layout = 'row',
  redirectTo,
}: {
  action: ServerAction;
  suggest: (description: string) => Promise<number | null>;
  wallets: Option[];
  categories: Cat[];
  defaultDate: string;
  layout?: 'row' | 'stacked';
  redirectTo?: string;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const descRef = useRef<HTMLInputElement>(null);
  const requestIdRef = useRef<string | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [direction, setDirection] = useState<'out' | 'in'>('out');
  const [date, setDate] = useState(defaultDate);

  const [state, run, pending] = useActionState<ActionResult | null, FormData>(async (prev, fd) => {
    fd.set('requestId', (requestIdRef.current ??= crypto.randomUUID()));
    const result = await action(prev, fd);
    if (result.ok && redirectTo) {
      const savedDate = String(fd.get('txnDate') ?? defaultDate);
      router.push(
        redirectTo.replace('{date}', savedDate).replace('{month}', savedDate.slice(0, 7)),
      );
      return result;
    }
    if (result.ok) {
      requestIdRef.current = null;
      formRef.current?.reset();
      setCategoryId('');
      setDirection('out');
      descRef.current?.focus();
    }
    return result;
  }, null);

  const pickCategory = (id: string) => {
    setCategoryId(id);
    const c = categories.find((x) => String(x.id) === id);
    setDirection(c?.flow === 'income' ? 'in' : 'out');
  };

  const groups = new Map<string, Cat[]>();
  for (const c of categories)
    (groups.get(c.group) ?? groups.set(c.group, []).get(c.group)!).push(c);

  const dateInput = (
    <input
      className="quick-add__date input"
      type="date"
      name="txnDate"
      value={date}
      onChange={(e) => setDate(e.target.value)}
      required
      aria-label="Date"
    />
  );
  const descriptionInput = (
    <input
      ref={descRef}
      className="quick-add__description input"
      name="description"
      placeholder="Description (e.g. cafe, grab)"
      aria-label="Description"
      autoComplete="off"
      onBlur={async (e) => {
        if (categoryId || !e.target.value.trim()) return;
        const id = await suggest(e.target.value);
        if (id) pickCategory(String(id));
      }}
    />
  );
  const categorySelect = (
    <select
      className="quick-add__category input"
      name="categoryId"
      value={categoryId}
      onChange={(e) => pickCategory(e.target.value)}
      required
      aria-label="Category"
    >
      <option value="">Category…</option>
      {[...groups].map(([g, cs]) => (
        <optgroup key={g} label={g}>
          {cs.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
  const walletSelect = (
    <select
      className="quick-add__wallet input"
      name="walletId"
      required
      aria-label="Wallet"
      defaultValue=""
    >
      <option value="">Wallet…</option>
      {wallets.map((w) => (
        <option key={w.id} value={w.id}>
          {w.label}
        </option>
      ))}
    </select>
  );
  const amountInput = (
    <MoneyInput
      className="quick-add__amount input"
      name="amount"
      placeholder="35k / 35,000"
      inputMode="decimal"
      required
      aria-label="Amount"
    />
  );
  const noteInput = (extra: string) => (
    <input
      className={clsx('quick-add__note input', extra)}
      name="note"
      placeholder="Note (optional)"
      aria-label="Note"
    />
  );

  if (layout === 'stacked') {
    return (
      <form
        ref={formRef}
        action={run}
        className={clsx('quick-add quick-add--stacked', pending && 'quick-add--pending')}
      >
        <input type="hidden" name="direction" value={direction} />
        <div className="quick-add__fields grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
          <Field
            label="Description"
            className="quick-add__field quick-add__field--description sm:col-span-2"
          >
            {descriptionInput}
          </Field>
          <Field label="Amount" className="quick-add__field quick-add__field--amount">
            {amountInput}
          </Field>
          <div className="quick-add__field quick-add__field--direction field">
            <span className="field__label">Direction</span>
            <div
              className="quick-add__direction-toggle segmented"
              role="radiogroup"
              aria-label="Direction"
            >
              {(['out', 'in'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={direction === d}
                  className={clsx(
                    'segmented__option',
                    `segmented__option--${d}`,
                    direction === d && 'segmented__option--active',
                  )}
                  onClick={() => setDirection(d)}
                >
                  {d === 'out' ? '− Money out' : '+ Money in'}
                </button>
              ))}
            </div>
          </div>
          <Field label="Category" className="quick-add__field quick-add__field--category">
            {categorySelect}
          </Field>
          <Field label="Wallet" className="quick-add__field quick-add__field--wallet">
            {walletSelect}
          </Field>
          <Field label="Date" className="quick-add__field quick-add__field--date">
            {dateInput}
          </Field>
          <Field label="Note" className="quick-add__field quick-add__field--note">
            {noteInput('')}
          </Field>
        </div>
        <div className="quick-add__footer mt-4 flex items-center justify-end gap-3">
          <div className="quick-add__status mr-auto">
            <FormStatus state={state} />
          </div>
          <button className="quick-add__submit btn btn-primary min-w-32" disabled={pending}>
            {pending ? 'Saving…' : 'Add transaction'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form
      ref={formRef}
      action={run}
      className={clsx(
        'quick-add',
        pending && 'quick-add--pending',
        'rounded-card bg-surface-muted p-4',
      )}
    >
      <div className="quick-add__fields grid grid-cols-2 gap-2 md:grid-cols-[130px_minmax(160px,1fr)_180px_150px_90px_140px_auto]">
        {dateInput}
        {descriptionInput}
        {categorySelect}
        {walletSelect}
        <select
          className="quick-add__direction input"
          name="direction"
          value={direction}
          onChange={(e) => setDirection(e.target.value as 'out' | 'in')}
          aria-label="Direction"
        >
          <option value="out">− Out</option>
          <option value="in">+ In</option>
        </select>
        {amountInput}
        <button className="quick-add__submit btn btn-primary" disabled={pending}>
          {pending ? '…' : 'Add'}
        </button>
      </div>
      <div className="quick-add__footer mt-2 flex items-center gap-3">
        {noteInput('h-8 max-w-md text-[13px]')}
        <FormStatus state={state} />
      </div>
    </form>
  );
}
