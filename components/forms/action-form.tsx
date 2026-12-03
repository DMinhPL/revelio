'use client';

import { useActionState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import type { ActionResult, ServerAction } from '@/core/domain/action-result';
import { useCloseDialog } from '@/components/layout/dialog';

type Props = {
  action: ServerAction;
  children: React.ReactNode;
  submitLabel?: string;
  className?: string;
  /** Clear the inputs after a successful save (default true). */
  reset?: boolean;
  /** Ask before submitting. */
  confirm?: string;
  /** Add a client-generated requestId so a double-click doesn't insert twice. */
  idempotent?: boolean;
  /** Navigate after success, e.g. "/manage/import?batch={batchId}". */
  redirectTo?: string;
  submitClassName?: string;
  inline?: boolean;
  /** Inside a Dialog: close it after a successful save. */
  closeDialog?: boolean;
  /** With redirectTo: keep the scroll position (e.g. when only the search params change). */
  keepScroll?: boolean;
};

/** Form wired to a Server Action through useActionState; shows errors and the success message. */
export function ActionForm({
  action,
  children,
  submitLabel = 'Save',
  className,
  reset = true,
  confirm,
  idempotent,
  redirectTo,
  submitClassName,
  inline,
  closeDialog,
  keepScroll,
}: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const closeSurroundingDialog = useCloseDialog();
  // One id per logical submission: kept across failed retries, cleared after success.
  const requestIdRef = useRef<string | null>(null);
  const [state, run, pending] = useActionState<ActionResult | null, FormData>(async (prev, fd) => {
    if (idempotent) fd.set('requestId', (requestIdRef.current ??= crypto.randomUUID()));
    const result = await action(prev, fd);
    if (result.ok) {
      requestIdRef.current = null;
      if (reset) formRef.current?.reset();
      if (redirectTo) {
        const data = (result.data ?? {}) as Record<string, unknown>;
        router.push(
          redirectTo.replace(/\{(\w+)\}/g, (_, k: string) => String(data[k] ?? '')),
          keepScroll ? { scroll: false } : undefined,
        );
      } else if (closeDialog) {
        closeSurroundingDialog?.();
      }
    }
    return result;
  }, null);

  return (
    <form
      ref={formRef}
      action={run}
      className={clsx(
        'action-form',
        inline && 'action-form--inline',
        inline ? 'flex flex-wrap items-end gap-2' : 'flex flex-col gap-3',
        className,
      )}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      <div className={clsx('action-form__footer flex items-center gap-3', inline ? '' : 'mt-1')}>
        <button
          className={clsx('action-form__submit btn', submitClassName ?? 'btn-primary')}
          disabled={pending}
        >
          {pending ? 'Saving…' : submitLabel}
        </button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}

export function FormStatus({ state }: { state: ActionResult | null }) {
  if (!state) return null;
  if (state.ok)
    return state.message ? (
      <span className="form-status form-status--success text-[13px] text-success-text">
        {state.message}
      </span>
    ) : null;
  return (
    <span className="form-status form-status--error text-[13px] text-danger" role="alert">
      {state.error}
    </span>
  );
}

/** One-click action (void, archive, delete…) with hidden fields and an optional confirm. */
export function ActionButton({
  action,
  fields,
  label,
  confirm,
  variant = 'ghost',
  title,
}: {
  action: ServerAction;
  fields: Record<string, string | number>;
  label: string;
  confirm?: string;
  variant?: 'ghost' | 'danger' | 'primary';
  title?: string;
}) {
  const [state, run, pending] = useActionState<ActionResult | null, FormData>(
    (prev, fd) => action(prev, fd),
    null,
  );
  return (
    <form
      action={run}
      className={`action-button action-button--${variant} inline-flex items-center gap-2`}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={String(v)} />
      ))}
      <button
        className={clsx('action-button__button btn btn-sm', `btn-${variant}`)}
        disabled={pending}
        title={title}
      >
        {pending ? '…' : label}
      </button>
      {state && !state.ok && (
        <span className="action-button__error max-w-[260px] text-[12px] text-danger" role="alert">
          {state.error}
        </span>
      )}
    </form>
  );
}
