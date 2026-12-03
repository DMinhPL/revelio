import Link from 'next/link';
import { getBatch, getBatchesPage, type BatchDetail } from '@/core/queries/imports';
import {
  getCategoryOptions,
  getWalletOptions,
  type CategoryOption,
  type WalletOption,
} from '@/core/queries/catalog';
import { commitImport, previewImport, resolveImport, undoImport } from '@/core/actions/import';
import { Page } from '@/components/layout/page';
import { Empty, PageHeader, Section } from '@/components/layout/page-header';
import { ActionButton, ActionForm } from '@/components/forms/action-form';
import { Field, Select } from '@/components/forms/fields';
import { formatVnd } from '@/core/domain/format';
import { sp, type SearchParams } from '@/core/domain/params';
import { toBig } from '@/core/domain/money';
import { paginateArray, parsePage } from '@/core/domain/pagination';
import { Pagination } from '@/components/layout/pagination';

export async function ManageImport({ searchParams }: { searchParams: SearchParams }) {
  const batchId = Number(sp(searchParams, 'batch')) || null;
  const [batches, batch, wallets, categories] = await Promise.all([
    getBatchesPage(parsePage(searchParams)),
    batchId ? getBatch(batchId) : Promise.resolve(undefined),
    getWalletOptions(),
    getCategoryOptions(),
  ]);
  return (
    <Page className="manage-import">
      <PageHeader
        className="manage-import__header"
        title="Import & sync"
        subtitle="Upload the workbook → preview → resolve → confirm. Re-uploading the same file adds nothing."
      />

      <Section className="manage-import__upload" title="Upload workbook">
        <div className="manage-import__upload-card card max-w-3xl">
          <ActionForm
            className="manage-import__upload-form"
            action={previewImport}
            submitLabel="Upload & preview"
            redirectTo="/manage/import?batch={batchId}"
          >
            <div className="manage-import__upload-fields grid grid-cols-1 gap-3 md:grid-cols-3">
              <Field label="Workbook (.xlsx)" className="md:col-span-3">
                <input
                  className="manage-import__file-input input pt-1.5"
                  type="file"
                  name="file"
                  accept=".xlsx"
                  required
                />
              </Field>
              <Field label="Mode">
                <select
                  className="manage-import__mode-select input"
                  name="mode"
                  defaultValue="merge"
                >
                  <option value="merge">Merge — add new, update changed</option>
                  <option value="replace_months">
                    Replace months — re-insert imported rows of the file&apos;s months
                  </option>
                </select>
              </Field>
              <Field label="Year" hint="Leave empty to read it from the title">
                <input
                  className="manage-import__year-input input"
                  name="year"
                  type="number"
                  placeholder="auto"
                />
              </Field>
            </div>
            <p className="manage-import__upload-hint text-[12px] text-ink-2/60">
              Parsed in memory; only the file hash and the raw rows are kept (for traceability).
              Manual entries are never touched.
            </p>
          </ActionForm>
        </div>
      </Section>

      {batch && (
        <BatchPreview
          batch={batch}
          wallets={wallets}
          categories={categories}
          searchParams={searchParams}
        />
      )}

      <Section className="manage-import__history" title="History">
        {batches.rows.length ? (
          <table className="manage-import__batch-table tbl">
            <thead>
              <tr>
                <th>#</th>
                <th>File</th>
                <th>Year</th>
                <th>Mode</th>
                <th>Status</th>
                <th className="r">New</th>
                <th className="r">Updated</th>
                <th className="r">Skipped</th>
                <th>Uploaded</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {batches.rows.map((b) => (
                <tr
                  key={b.id}
                  className={
                    b.id === batchId
                      ? 'manage-import__batch-row manage-import__batch-row--selected bg-primary/5'
                      : 'manage-import__batch-row'
                  }
                >
                  <td className="manage-import__batch-id">
                    <Link
                      className="manage-import__batch-link text-primary"
                      href={`/manage/import?batch=${b.id}`}
                    >
                      {b.id}
                    </Link>
                  </td>
                  <td className="manage-import__batch-file">{b.file_name}</td>
                  <td className="manage-import__batch-year">{b.year}</td>
                  <td className="manage-import__batch-mode text-[13px]">{b.mode}</td>
                  <td className="manage-import__batch-status">
                    <StatusPill s={b.status} />
                  </td>
                  <td className="manage-import__batch-new r">{b.rows_new}</td>
                  <td className="manage-import__batch-updated r">{b.rows_updated}</td>
                  <td className="manage-import__batch-skipped r">{b.rows_skipped}</td>
                  <td className="manage-import__batch-uploaded text-[13px]">
                    {new Date(b.uploaded_at).toLocaleString('en-GB')}
                  </td>
                  <td className="manage-import__batch-actions text-right">
                    {b.status === 'committed' && (
                      <ActionButton
                        action={undoImport}
                        fields={{ batchId: b.id }}
                        label="Undo"
                        variant="danger"
                        confirm={`Undo batch ${b.id}? Every row it inserted is voided (opening balances and updated rows stay).`}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty className="manage-import__history-empty">No imports yet.</Empty>
        )}
        <Pagination paged={batches} params={searchParams} anchor="history" />
      </Section>
    </Page>
  );
}

function StatusPill({ s }: { s: string }) {
  const cls: Record<string, string> = {
    preview: 'bg-warning/15 text-[#a65800]',
    committed: 'bg-success/15 text-success-text',
    undone: 'bg-track text-ink-2',
    failed: 'bg-danger/10 text-danger',
  };
  return (
    <span
      className={`import-status import-status--${s} rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase ${cls[s] ?? ''}`}
    >
      {s}
    </span>
  );
}

function BatchPreview({
  batch,
  wallets,
  categories,
  searchParams,
}: {
  batch: BatchDetail;
  wallets: WalletOption[];
  categories: CategoryOption[];
  searchParams: SearchParams;
}) {
  const st = batch.reconciliation;
  if (!st)
    return (
      <Section className="batch-preview batch-preview--empty" title={`Batch ${batch.id}`}>
        <Empty className="batch-preview__empty">No preview data.</Empty>
      </Section>
    );
  const unknown = st.unknownWallets.length + st.unknownCategories.length;
  const diffs = st.items.filter((i) => toBig(i.diff) !== 0n);
  const isPreview = batch.status === 'preview';
  const shown = batch.status === 'committed' && st.after ? st.after : st.items;
  const warnings = paginateArray(batch.warnings, parsePage(searchParams, 'wpage'));

  return (
    <Section
      className={`batch-preview batch-preview--${batch.status}`}
      title={`Batch ${batch.id} — ${batch.file_name} (${batch.year})`}
      actions={<StatusPill s={batch.status} />}
    >
      <div className="batch-preview__counts mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ['Rows read', st.counts.total],
          ['New', st.counts.new],
          ['Updated', st.counts.updated],
          ['Unchanged', st.counts.unchanged],
          ['Skipped', st.counts.skipped],
        ].map(([l, v]) => (
          <div key={l} className="batch-preview__count rounded-card bg-surface-muted p-3">
            <div className="batch-preview__count-label label-sm">{l}</div>
            <div className="batch-preview__count-value text-[20px] font-semibold">{v}</div>
          </div>
        ))}
      </div>

      <details className="batch-preview__per-month mb-6">
        <summary className="batch-preview__per-month-toggle cursor-pointer text-[14px] font-semibold">
          Per month
        </summary>
        <table className="batch-preview__month-table tbl mt-2 max-w-xl">
          <thead>
            <tr>
              <th>Month</th>
              <th className="r">New</th>
              <th className="r">Updated</th>
              <th className="r">Unchanged</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(st.counts.perMonth)
              .sort()
              .map(([m, c]) => (
                <tr key={m} className="batch-preview__month-row">
                  <td className="batch-preview__month-name">{m}</td>
                  <td className="batch-preview__month-new r">{c.new}</td>
                  <td className="batch-preview__month-updated r">{c.updated}</td>
                  <td className="batch-preview__month-unchanged r">{c.unchanged}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>

      {batch.warnings.length > 0 && (
        <details className="batch-preview__warnings mb-6">
          <summary className="batch-preview__warnings-toggle cursor-pointer text-[14px] font-semibold">
            Warnings ({batch.warnings.length})
          </summary>
          <ul className="batch-preview__warning-list mt-2 list-disc space-y-1 pl-5 text-[13px] text-ink-2/80">
            {warnings.rows.map((w, i) => (
              <li key={i} className="batch-preview__warning">
                {w}
              </li>
            ))}
          </ul>
          <Pagination paged={warnings} params={searchParams} paramKey="wpage" anchor="warnings" />
        </details>
      )}

      {isPreview && unknown > 0 && (
        <div className="batch-preview__resolve mb-6 rounded-card border border-warning/50 bg-warning/5 p-5">
          <h3 className="batch-preview__resolve-title mb-1 text-[16px] font-semibold text-heading">
            Resolve {unknown} unknown name(s)
          </h3>
          <p className="batch-preview__resolve-hint mb-3 text-[13px] text-ink-2/70">
            Rows using these names are skipped until mapped. Mappings are saved as aliases when you
            commit.
          </p>
          <ActionForm
            className="batch-preview__resolve-form"
            action={resolveImport}
            reset={false}
            submitLabel="Apply mapping & refresh preview"
          >
            <input type="hidden" name="batchId" value={batch.id} />
            <div className="batch-preview__mappings grid gap-2 md:grid-cols-2">
              {st.unknownWallets.map((l) => (
                <div
                  key={`w${l}`}
                  className="batch-preview__mapping batch-preview__mapping--wallet flex items-center gap-2"
                >
                  <input type="hidden" name="walletLabels[]" value={l} />
                  <span className="batch-preview__mapping-label w-48 truncate text-[13px]">
                    Wallet <b>{l}</b> →
                  </span>
                  <Select
                    className="batch-preview__wallet-select"
                    name="walletIds[]"
                    options={wallets}
                    placeholder="map to…"
                  />
                </div>
              ))}
              {st.unknownCategories.map((l) => (
                <div
                  key={`c${l}`}
                  className="batch-preview__mapping batch-preview__mapping--category flex items-center gap-2"
                >
                  <input type="hidden" name="categoryLabels[]" value={l} />
                  <span className="batch-preview__mapping-label w-48 truncate text-[13px]">
                    Category <b>{l}</b> →
                  </span>
                  <Select
                    className="batch-preview__category-select"
                    name="categoryIds[]"
                    options={categories}
                    placeholder="map to…"
                    groupBy={(o) => (o as CategoryOption).group}
                  />
                </div>
              ))}
            </div>
          </ActionForm>
        </div>
      )}

      <h3 className="batch-preview__recon-title mb-2 text-[16px] font-semibold text-heading">
        Reconciliation — sheet vs app{batch.status === 'committed' ? ' (after commit)' : ''}
      </h3>
      <p className="batch-preview__recon-hint mb-3 text-[13px] text-ink-2/70">
        Every difference needs a decision. <b>Accept app value</b> when the app is right (e.g. rows
        the sheet&apos;s formula skipped, like 1 Nov).
        <b> Match sheet</b> writes a dated, noted adjustment — the way hidden constants (+1.000.000
        Momo Saving, typed VCB Saving…) become visible.
      </p>
      {isPreview ? (
        <ActionForm
          className="batch-preview__commit-form"
          action={commitImport}
          reset={false}
          submitLabel="Commit import"
          redirectTo={`/manage/import?batch=${batch.id}`}
          confirm={
            unknown > 0
              ? 'Some names are still unknown — commit will be refused. Continue?'
              : 'Commit this import in one transaction?'
          }
        >
          <input type="hidden" name="batchId" value={batch.id} />
          <ReconTable items={shown} editable />
          {st.stale > 0 && (
            <label className="batch-preview__void-stale flex items-center gap-2 text-[13px]">
              <input
                className="batch-preview__void-stale-checkbox"
                type="checkbox"
                name="voidStale"
              />{' '}
              Void {st.stale} previously imported row(s) of these months that are no longer in the
              file
            </label>
          )}
          {diffs.length === 0 && (
            <p className="batch-preview__all-match text-[13px] text-success-text">
              All balances match the workbook ✓
            </p>
          )}
        </ActionForm>
      ) : (
        <ReconTable items={shown} decisions={st.decisions} />
      )}
    </Section>
  );
}

function ReconTable({
  items,
  editable,
  decisions,
}: {
  items: NonNullable<BatchDetail['reconciliation']>['items'];
  editable?: boolean;
  decisions?: Record<string, { choice: string; reason?: string }>;
}) {
  return (
    <table className={editable ? 'recon-table recon-table--editable tbl' : 'recon-table tbl'}>
      <thead>
        <tr>
          <th>Item</th>
          <th className="r">Sheet</th>
          <th className="r">App</th>
          <th className="r">Difference</th>
          <th>Hints</th>
          <th>{editable ? 'Decision' : 'Decided'}</th>
        </tr>
      </thead>
      <tbody>
        {items.map((it) => {
          const diff = toBig(it.diff);
          return (
            <tr
              key={it.key}
              className={
                diff === 0n
                  ? 'recon-table__row recon-table__row--ok'
                  : 'recon-table__row recon-table__row--diff'
              }
            >
              <td className="recon-table__label font-medium">{it.label}</td>
              <td className="recon-table__sheet r">{formatVnd(it.sheet)}</td>
              <td className="recon-table__app r">{formatVnd(it.app)}</td>
              <td
                className={`recon-table__diff r font-semibold ${diff === 0n ? 'text-success-text' : 'text-danger'}`}
              >
                {diff === 0n ? '✓' : formatVnd(diff, { sign: true })}
              </td>
              <td className="recon-table__hints max-w-xs text-[12px] text-ink-2/70">
                {it.hints.join(' · ')}
              </td>
              <td className="recon-table__decision">
                {editable && diff !== 0n ? (
                  <div className="recon-table__decision-fields flex flex-col gap-1">
                    <input type="hidden" name="keys[]" value={it.key} />
                    <select
                      name="choices[]"
                      className="recon-table__choice-select input h-8 text-[12px]"
                      required
                      defaultValue=""
                    >
                      <option value="">Choose…</option>
                      <option value="accept">Accept app value</option>
                      <option value="adjust">Match sheet (adjustment)</option>
                    </select>
                    <input
                      name="reasons[]"
                      className="recon-table__reason-input input h-8 text-[12px]"
                      placeholder="reason / note"
                    />
                  </div>
                ) : (
                  <span className="recon-table__decided text-[12px]">
                    {decisions?.[it.key]
                      ? `${decisions[it.key].choice}${decisions[it.key].reason ? ` — ${decisions[it.key].reason}` : ''}`
                      : diff === 0n
                        ? 'match'
                        : ''}
                  </span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
