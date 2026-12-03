# Plan: pagination for every list, and wallet editing and reconciliation

Status: **proposal, nothing implemented yet**. Written 2026-12-03.

## Context (what exists today)

| Area              | Today                                                                                                                                                                                      | Source                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Wallet CRUD       | Already exists at **Manage → Wallets**: add, edit (a `<details>` popover), archive/restore, delete, sheet aliases                                                                          | `screens/manage/wallets.tsx`, `core/actions/catalog.ts` (`saveWallet`, `archiveWallet`, `restoreWallet`, `deleteWallet`) |
| Remove guards     | **Archive** is refused while the wallet holds money (`trg_wallet_archive_guard`). **Delete** is refused once it has transactions or opening balances (`fn_delete_wallet`).                 | `core/db/sql/05_manage.sql`                                                                                              |
| Reconcile         | Credit cards only: `reconcileCard` previews, then writes a dated `adjustment` and a `card_reconciliations` row. **Normal wallets (cash, bank, Momo…) have no "set to real balance" flow.** | `core/actions/planning.ts`, `screens/cards/components/reconcile-form.tsx`                                                |
| Balance on a date | `fn_wallet_balances(year, as_of)` already returns opening, in, out and balance per wallet as of a date                                                                                     | `core/db/sql/02_formulas.sql`                                                                                            |
| `/wallets` page   | Read-only balances table plus selected wallet history (`getLedger … limit 300`). No edit or reconcile entry points.                                                                        | `screens/wallets/*`                                                                                                      |
| Pagination        | None. Lists are either unbounded (transfers, adjustments, card reconciliations) or silently capped (income 200, wallet history 300, import batches 50, audit 50).                          | `core/queries/*.ts`                                                                                                      |

**Blast radius checked with GitNexus** (upstream impact):

| Symbol               | Risk                                                                |
| -------------------- | ------------------------------------------------------------------- |
| `getLedger`          | **HIGH**: 4 direct callers (expenses, calendar, income, wallets)    |
| `getTransfers`       | LOW                                                                 |
| `getReconciliations` | LOW                                                                 |
| `getBatches`         | LOW                                                                 |
| `ManageWallets`      | LOW                                                                 |
| `WalletsView`        | LOW                                                                 |
| `ActionForm`         | **CRITICAL**, from the earlier check. This plan does not modify it. |

The index predates the two newest files (`day-dialog.tsx`, `money-input.tsx`), so re-run impact on those before editing them.

**Knowns:** there are no decisions or docs on these areas. Related tasks are `oe2cb9` (calendar, in review) and `bpj9lj` (money inputs, done).

---

## Part A: Pagination

### A1. Approach

- **URL-driven.** The page lives in a search param (`?page=3`), like the rest of the app (month, filters, `day`, `edit`).
  - Links stay shareable, the back button works, and there is no client state.
  - A screen with several lists uses one key per list: `tpage`, `upage`, `apage`.
- **Two ways to page a list, one component for both:**
  - **Server-paged:** for lists that grow without bound. The query gets `LIMIT/OFFSET` plus `count(*) OVER () AS total_count`, so one round trip returns both rows and total.
  - **In-memory paged:** for lists already loaded whole and bounded (wallets, categories, subscriptions…). The view slices the array.
- **The control hides itself when everything fits on one page.** So "every list has pagination" holds, but short lists show no control. For example, 9 wallets show nothing until there are more than 20.
- **Page size:** 20 by default, and `?per=` accepts 20, 50 or 100.
- **Edge cases:**
  - A page past the end is clamped to the last page.
  - Filter forms already rebuild the query string, so changing a filter returns to page 1.
- **Stable ordering:** every paged query gets an `id` tie-breaker, so rows never jump between pages.

### A2. New building blocks

| File                                                                   | Contents                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `core/domain/pagination.ts` (new, pure, unit-tested)                   | `PAGE_SIZES`; `parsePage(searchParams, key = 'page')`, which returns `{ page, pageSize, offset }`; `type Paged<T> = { rows; total; page; pageSize; pages }`; `toPaged(rows, total, …)`; `paginateArray(rows, page, size)`                                                                                          |
| `components/layout/pagination.tsx` (new, server component, links only) | Markup `‹ 1 2 … 8 9 ›` plus "21–40 of 312" plus a page-size switch. Props: `paged`, `params` (current search params to keep), `paramKey`, `anchor` (scrolls back to the list's section, not the top of the page). BEM block `pagination` (`pagination__link`, `pagination__link--current`, `pagination__summary`). |
| `core/queries/transactions.ts`                                         | **New** `getLedgerPage(filter, page)` that returns `Paged<LedgerRow>`. **`getLedger` stays unchanged** because of its HIGH risk; only callers that switch over use the new function.                                                                                                                               |
| README                                                                 | One short section: "Lists are paged with `<Pagination>`; server-paged queries return `Paged<T>`."                                                                                                                                                                                                                  |

### A3. List inventory and the decision for each

| #   | Screen and list                                                               | Today                                              | Plan                                              | Param   |
| --- | ----------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------- | ------- |
| 1   | Transfers: transfer pairs                                                     | `getTransfers(year)`, unbounded                    | server-paged `getTransfersPage`                   | `tpage` |
| 2   | Transfers: unpaired legs                                                      | `getUnpaired(year)`, unbounded                     | server-paged                                      | `upage` |
| 3   | Transfers: adjustments                                                        | `getAdjustments(year)`, unbounded                  | server-paged                                      | `apage` |
| 4   | Income: income list                                                           | `getLedger(... limit 200)`, silently capped        | `getLedgerPage` (removes the cap)                 | `page`  |
| 5   | Wallets: selected wallet history                                              | `getLedger(... limit 300)`, capped                 | `getLedgerPage`                                   | `hpage` |
| 6   | Cards: reconciliation history                                                 | `getReconciliations()`, unbounded                  | server-paged                                      | `rpage` |
| 7   | Manage → Import: batches                                                      | `LIMIT 50`, capped                                 | server-paged                                      | `page`  |
| 8   | Manage → Import: batch warnings                                               | all in one `<ul>` (an earlier batch had **1,304**) | in-memory                                         | `wpage` |
| 9   | Manage → Import: reconciliation items                                         | small                                              | in-memory (control usually hidden)                | `ipage` |
| 10  | Expenses: day dialog rows                                                     | one day, usually < 20                              | in-memory                                         | `dpage` |
| 11  | Expenses / day dialog: change history in the edit form                        | `LIMIT 50`                                         | in-memory, 10 per page                            | `hist`  |
| 12  | Calendar: selected day ledger                                                 | `getLedger({from: day, to: day})`                  | in-memory                                         | `page`  |
| 13  | Subscriptions                                                                 | ~15 rows                                           | in-memory                                         | `page`  |
| 14  | Budgets: budget rows                                                          | one per category                                   | in-memory                                         | `page`  |
| 15  | Manage → Wallets                                                              | ~9 rows                                            | in-memory                                         | `page`  |
| 16  | Manage → Categories (per group)                                               | ~28 total                                          | in-memory, per group or flat (see D3)             | `page`  |
| 17  | Manage → Years: openings                                                      | wallets × year                                     | in-memory                                         | `page`  |
| —   | Dashboard: recent 8                                                           | fixed widget                                       | **excluded**; add a "View all →" link to Expenses | —       |
| —   | Expenses month view                                                           | calendar grid, not a list                          | **excluded**                                      | —       |
| —   | Summary tables and month matrices (12 columns), cards status, wallet balances | fixed-size tables with total rows                  | **excluded**: paging would split the totals       | —       |

### A4. Steps

1. Add `pagination.ts` and its tests: parse, clamp, offset, `paginateArray`, invalid input.
2. Build the `Pagination` component and its CSS (glass pill buttons, matching `.btn-ghost`). Show it on one list first (Transfers → adjustments) and check it on desktop and mobile.
3. Convert the server-paged lists, #1–#7. Each step changes one query, its container and its view. Impact for each is LOW, except that `getLedger` itself is left alone.
4. Convert the in-memory lists, #8–#17. Changes are in the views only.
5. Final pass: `rg "\.map\(\(" screens` to confirm no list was missed. Update the README.

---

## Part B: Wallet editing, add/remove, and reconciling to the real balance

### B1. What changes for you

- **The `/wallets` page becomes the place to manage wallets.** Each row gets **Reconcile**, **Edit** and **⋯** (archive / delete) buttons, and the page gets **+ Add wallet**. Manage → Wallets stays as the full setup screen (aliases, ordering), and both use the same dialogs.
- **Edit and Add open in the shared `Dialog`** (`?wallet-edit=<id>` / `?wallet-new=1`), replacing the `<details>` popover, so it matches the expense edit. It uses the same `saveWallet` action, so no server change is needed.
- **Reconcile ("set to real amount")** opens a dialog (`?reconcile=<walletId>`):
  1. You enter the **date** (default today) and the **real balance** you see in the bank or Momo app, with comma formatting from `MoneyInput`. A note is optional.
  2. **Preview** shows: app balance on that date = X; real = Y; **difference = Y − X**, as a signed amount in red or green.
  3. **Confirm** writes one `adjustment` transaction on that date for the difference:
     - description `Balance reconciliation — <wallet>`
     - note `Real balance Y (app showed X)`
     - `source = 'manual'`
  4. If the difference is 0, nothing is written. It still records that the wallet was checked if D1 = B.
  5. **Undo** = void that adjustment, which the existing void/audit flow already handles.
  6. Credit cards keep their statement-based flow (`reconcileCard`). The Reconcile button on a card row opens that form instead.
- **Remove a wallet that still holds money.** Today Archive just fails. The archive dialog will offer two ways to empty the wallet first, then archive in the **same transaction**:
  - **(a) Move the remaining balance to another wallet**, which posts a normal two-leg transfer.
  - **(b) Write it off**, which reconciles the wallet to 0 with an adjustment.
- **Delete** stays limited to wallets with no history, enforced by the database guard. The UI explains "has N transactions, archive it instead".
- **Optional, phase B4: "Check all balances".** One form lists every active wallet with a "real balance" input. Submitting previews all differences and then commits all adjustments at once. This is useful for a monthly check-up.

### B2. Server work

| Item                                                       | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reconcileWallet` action (new, `core/actions/planning.ts`) | zod input: `{ walletId, reconciledOn, realBalance: money, note?, confirm? }`. Logic: computed = `fn_wallet_balances(year(date), date)` row for the wallet; diff = real − computed. Without `confirm` it only previews (like `reconcileCard`). With `confirm` it inserts the adjustment and, if D1 = B, the history row. Refuses credit cards (they use the card flow) and archived wallets. A locked year is rejected by the existing trigger and mapped to a friendly message in `pgError`. |
| `archiveWallet` (extended, impact LOW)                     | Optional `{ moveToWalletId? \| writeOff? }`. Empties the balance first (transfer or adjustment), then sets `archived_at`, all inside the one `createAction` transaction, so the guard trigger passes.                                                                                                                                                                                                                                                                                        |
| `getWalletBalanceOn(walletId, date)` (new query)           | Thin wrapper over `fn_wallet_balances`.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Schema (only if D1 = B)                                    | New `core/db/sql/06_wallet_reconciliations.sql` (mode `once`), mirroring `card_reconciliations`: `wallet_id, reconciled_on, real_balance, computed_balance, difference, adjustment_txn_id, note, created_at`. Add the model to `schema.prisma` by hand, then run `pnpm db:generate`. **Needs `pnpm db:migrate` on local and on Neon.**                                                                                                                                                       |

### B3. Steps

1. Write the `reconcileWallet` action and its tests (preview math, zero diff writes nothing, card rejected, sign of the adjustment).
2. Build the Reconcile dialog on `/wallets` and the per-row buttons.
3. Move Edit and Add into `Dialog`, on `/wallets` and Manage → Wallets (shared `WalletForm`).
4. Build the archive dialog with move-balance / write-off, and extend `archiveWallet`.
5. (Optional) "Check all balances" batch form.
6. README: a "Reconciling a wallet" paragraph.

---

## Decisions needed from you

| ID  | Question                                                    | Options                                                                                                                                                                                                                                                        | Recommendation                                                |
| --- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| D1  | Keep a reconciliation **history** for normal wallets?       | **A.** No schema change; the history is just the adjustments list (Transfers → Adjustments). **B.** New `wallet_reconciliations` table, like the card one: shows "last checked on …" per wallet and records zero-difference checks. Needs a migration on Neon. | **B**, if "last checked" matters to you; otherwise A          |
| D2  | Where does wallet management live?                          | **A.** On `/wallets` (row actions plus dialogs), with Manage → Wallets kept for aliases and setup. **B.** Only Manage → Wallets.                                                                                                                               | **A**                                                         |
| D3  | Manage → Categories: page per group or one flat paged list? | per group / flat                                                                                                                                                                                                                                               | per group (keeps the grouping)                                |
| D4  | Default page size                                           | 20 / 50                                                                                                                                                                                                                                                        | **20** (lists sit in glass cards, and 20 rows fit one screen) |
| D5  | Is the "Check all balances" batch form wanted now?          | now / later                                                                                                                                                                                                                                                    | later (phase B4)                                              |

## Verification plan

- **Run against the local Docker DB, not Neon.** Earlier checks were limited to read-only because the dev server points at the real Neon data.
  - Point `.env.local` at `localhost:5433`.
  - Run `pnpm db:migrate`, then `pnpm db:load <workbook> --commit` for realistic volumes.
- **Unit tests:** pagination helpers; reconcile preview and difference; the archive-with-move flow.
- **Playwright on local:**
  - Page through Transfers and adjustments, change page size, and check that filters reset the page.
  - Reconcile a wallet: preview, commit, confirm the balance equals the real value, then void it and see the balance return.
  - Archive a wallet with money via move and via write-off.
  - Check 390 px mobile.
- **Checks:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
- **Graph:** `detect_changes` needs a first git commit. The repo has no commits yet, so without a baseline commit only per-symbol `impact` is available.

## Risks

- `getLedger` is HIGH risk. It is mitigated by adding `getLedgerPage` instead of changing `getLedger`.
- `ActionForm` is CRITICAL and is not touched by this plan.
- A schema change (D1 = B) must be applied to Neon too. Restart the pooler or compute afterwards (see the README, "Connection poolers").
- Reconciling into a **locked year** is refused at the database level, which is intended. The UI should say "unlock the year first".
- Write-off on archive hides real money movement if misused. The dialog shows the amount and requires a note.

## Rough size

Part A: ~1 day (2 new modules, 7 query and container pairs, about 10 views). Part B: ~1–1.5 days (+0.5 day if D1 = B, +0.5 day for B4).
