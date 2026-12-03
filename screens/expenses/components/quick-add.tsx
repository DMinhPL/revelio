'use client';

import { useActionState, useRef, useState } from 'react';
import type { ActionResult, ServerAction } from '@/core/domain/action-result';
import type { Option } from '@/components/forms/types';
import { FormStatus } from '@/components/forms/action-form';
import { MoneyInput } from '@/components/forms/money-input';

type Cat = Option & { group: string; flow: string };

/**
 * Quick-add row (plan G6: < 10 seconds). Category is suggested from history when the
 * description loses focus; direction flips to "in" for income categories.
 */
export function QuickAdd({
  action, suggest, wallets, categories, defaultDate,
}: {
  action: ServerAction;
  suggest: (description: string) => Promise<number | null>;
  wallets: Option[];
  categories: Cat[];
  defaultDate: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const descRef = useRef<HTMLInputElement>(null);
  const requestIdRef = useRef<string | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [direction, setDirection] = useState<'out' | 'in'>('out');
  const [date, setDate] = useState(defaultDate);

  const [state, run, pending] = useActionState<ActionResult | null, FormData>(async (prev, fd) => {
    fd.set('requestId', (requestIdRef.current ??= crypto.randomUUID()));
    const result = await action(prev, fd);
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
  for (const c of categories) (groups.get(c.group) ?? groups.set(c.group, []).get(c.group)!).push(c);

  return (
    <form ref={formRef} action={run} className={`quick-add${pending ? ' quick-add--pending' : ''} rounded-card bg-surface-muted p-4`}>
      <div className="quick-add__fields grid grid-cols-2 gap-2 md:grid-cols-[130px_minmax(160px,1fr)_180px_150px_90px_140px_auto]">
        <input className="quick-add__date input" type="date" name="txnDate" value={date} onChange={(e) => setDate(e.target.value)} required aria-label="Date" />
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
        <select className="quick-add__category input" name="categoryId" value={categoryId} onChange={(e) => pickCategory(e.target.value)} required aria-label="Category">
          <option value="">Category…</option>
          {[...groups].map(([g, cs]) => (
            <optgroup key={g} label={g}>
              {cs.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </optgroup>
          ))}
        </select>
        <select className="quick-add__wallet input" name="walletId" required aria-label="Wallet" defaultValue="">
          <option value="">Wallet…</option>
          {wallets.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
        </select>
        <select className="quick-add__direction input" name="direction" value={direction} onChange={(e) => setDirection(e.target.value as 'out' | 'in')} aria-label="Direction">
          <option value="out">− Out</option>
          <option value="in">+ In</option>
        </select>
        <MoneyInput className="quick-add__amount input" name="amount" placeholder="35k / 35,000" inputMode="decimal" required aria-label="Amount" />
        <button className="quick-add__submit btn btn-primary" disabled={pending}>{pending ? '…' : 'Add'}</button>
      </div>
      <div className="quick-add__footer mt-2 flex items-center gap-3">
        <input className="quick-add__note input h-8 max-w-md text-[13px]" name="note" placeholder="Note (optional)" aria-label="Note" />
        <FormStatus state={state} />
      </div>
    </form>
  );
}
