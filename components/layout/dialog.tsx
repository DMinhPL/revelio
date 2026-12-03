'use client';

import { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { X } from 'lucide-react';

const DialogContext = createContext<(() => void) | null>(null);

/** Close the surrounding Dialog, or null outside one. */
export const useCloseDialog = () => useContext(DialogContext);

/**
 * URL-driven modal on the native <dialog>: open while it is rendered, so the server decides
 * (e.g. `?edit=12`). Esc, the ✕ button or a click on the backdrop navigate to `closeHref`.
 * Focus trapping and inertness of the page come from showModal().
 */
export function Dialog({
  title,
  closeHref,
  className,
  initialFocus,
  children,
}: {
  title: React.ReactNode;
  closeHref: string;
  className?: string;
  /** CSS selector inside the dialog to focus on open (default: the browser's first focusable, the ✕). */
  initialFocus?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) {
      el.showModal(); // no close() on unmount: that would fire onClose and navigate again
      if (initialFocus) el.querySelector<HTMLElement>(initialFocus)?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- focus only when the dialog first opens
  }, []);

  const close = useCallback(() => ref.current?.close(), []);

  return (
    <dialog
      ref={ref}
      className={clsx('dialog', className)}
      onClose={() => router.replace(closeHref, { scroll: false })}
      onClick={(e) => {
        if (e.target === e.currentTarget) close(); // backdrop: the click lands on <dialog> itself
      }}
    >
      <div className="dialog__panel glass glass-refract">
        <header className="dialog__header">
          <h2 className="dialog__title">{title}</h2>
          <button
            type="button"
            className="dialog__close btn btn-ghost btn-sm"
            onClick={close}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </header>
        <div className="dialog__body">
          <DialogContext.Provider value={close}>{children}</DialogContext.Provider>
        </div>
      </div>
    </dialog>
  );
}
