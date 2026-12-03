'use client';

import { useState, useTransition } from 'react';

type Exporter = (
  year: number,
) => Promise<{ ok: true; fileName: string; base64: string } | { ok: false; error: string }>;

export function ExportButton({ action, defaultYear }: { action: Exporter; defaultYear: number }) {
  const [year, setYear] = useState(defaultYear);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div
      className={
        pending
          ? 'export-button export-button--pending flex items-center gap-2'
          : 'export-button flex items-center gap-2'
      }
    >
      <input
        className="export-button__year-input input w-28"
        type="number"
        value={year}
        onChange={(e) => setYear(Number(e.target.value))}
        aria-label="Year"
      />
      <button
        className="export-button__submit btn btn-primary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await action(year);
            if (!r.ok) return setError(r.error);
            const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
            const url = URL.createObjectURL(
              new Blob([bytes], {
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              }),
            );
            const a = document.createElement('a');
            a.href = url;
            a.download = r.fileName;
            a.click();
            URL.revokeObjectURL(url);
          })
        }
      >
        {pending ? 'Exporting…' : 'Export .xlsx'}
      </button>
      {error && <span className="export-button__error text-[13px] text-danger">{error}</span>}
    </div>
  );
}
