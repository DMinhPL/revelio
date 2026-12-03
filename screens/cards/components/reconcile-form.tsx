'use client';

import { useActionState, useState } from 'react';
import type { ActionResult, ServerAction } from '@/core/domain/action-result';
import { FormStatus } from '@/components/forms/action-form';
import { formatVnd } from '@/core/domain/format';
import { MoneyInput } from '@/components/forms/money-input';

type Result = { preview: boolean; computed: string; target: string; correction: string };

/** Two-step: Preview → Confirm. The server recomputes on confirm; nothing from the preview is trusted. */
export function ReconcileForm({
  action,
  today,
  children,
  kind = 'card',
}: {
  action: ServerAction;
  today: string;
  children: React.ReactNode;
  kind?: 'card' | 'wallet';
}) {
  const [state, run, pending] = useActionState<ActionResult | null, FormData>(
    (prev, fd) => action(prev, fd),
    null,
  );
  const [confirm, setConfirm] = useState(false);
  const data = state?.ok ? (state.data as Result) : null;
  return (
    <form action={run} className="reconcile-form flex flex-col gap-3">
      <input type="hidden" name="confirm" value={confirm ? 'on' : ''} />
      <div className="reconcile-form__fields grid grid-cols-2 gap-3 md:grid-cols-4">
        {children}
        <label className="reconcile-form__date-field field">
          {kind === 'card' ? 'Statement date' : 'Balance date'}
          <input
            className="reconcile-form__date-input input"
            type="date"
            name="reconciledOn"
            defaultValue={today}
            required
          />
        </label>
        <label className="reconcile-form__available-field field">
          {kind === 'card' ? 'Available credit on statement' : 'Real balance'}
          <MoneyInput
            className="reconcile-form__available-input input"
            name={kind === 'card' ? 'statementAvailable' : 'realBalance'}
            placeholder="32,918,234"
            required
          />
        </label>
        <label className="reconcile-form__note-field field">
          Note
          <input className="reconcile-form__note-input input" name="note" placeholder="optional" />
        </label>
      </div>
      {data && (
        <div
          className={`reconcile-form__preview ${data.preview ? 'reconcile-form__preview--pending' : 'reconcile-form__preview--saved'} rounded-button bg-surface-muted p-3 text-[13px]`}
        >
          App outstanding <b className="reconcile-form__computed num">{formatVnd(data.computed)}</b>{' '}
          · statement outstanding{' '}
          <b className="reconcile-form__target num">{formatVnd(data.target)}</b> · correction{' '}
          <b className="reconcile-form__correction num">
            {formatVnd(data.correction, { sign: true })}
          </b>
          {data.preview ? ' — confirm to write the adjustment.' : ' — saved.'}
        </div>
      )}
      <div className="reconcile-form__actions flex items-center gap-2">
        <button
          className="reconcile-form__preview-button btn btn-ghost"
          disabled={pending}
          onClick={() => setConfirm(false)}
        >
          Preview
        </button>
        <button
          className="reconcile-form__confirm-button btn btn-primary"
          disabled={pending || !data?.preview}
          onClick={() => setConfirm(true)}
        >
          Confirm & save
        </button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
