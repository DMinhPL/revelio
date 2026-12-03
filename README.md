# Revelio

A personal-finance dashboard that replaces the Excel budget workbook. It is built with Next.js 16 (App Router, Server Components and Server Actions) on PostgreSQL 16.

## Setup

You need Node 24+, pnpm, and Docker.

```bash
docker compose up -d db          # Postgres 16 on localhost:5433 (db/user/password: revelio)
pnpm install
```

Create `.env.local`. It is git-ignored.

```ini
DATABASE_URL=postgres://revelio:revelio@localhost:5433/revelio
AUTH_EMAIL=you@example.com
AUTH_PASSWORD=choose-a-password
AUTH_SECRET=at-least-16-random-characters   # e.g. openssl rand -hex 32
```

Then:

```bash
pnpm db:migrate     # 01_schema + 03_seed run once; 02_formulas + 05_manage every time; then sets search_path/timezone
pnpm dev            # http://localhost:3000 → sign in with AUTH_EMAIL / AUTH_PASSWORD
```

## Loading the workbook

```bash
pnpm db:load path/to/budget.xlsx                          # dry run: prints the plan and the reconciliation diff
pnpm db:load path/to/budget.xlsx --commit --match-sheet   # commit; each balance difference becomes an adjustment
pnpm db:load path/to/budget.xlsx --map "Mystery=ambiguous" # map an unknown sheet label to a category/wallet code
pnpm db:parity                                            # run 04_parity_check.sql against the loaded data
```

Imports are idempotent. Every row gets an `import_key`, so loading the same file again inserts nothing. You can also run imports from the UI at **Manage → Import**: preview, then resolve differences, then commit. Undo is available per batch.

Other scripts:

- `pnpm db:status`: shows the migrations that have been applied.
- `pnpm db:generate`: regenerates the Prisma client (also runs on `pnpm install`).
- `pnpm db:backup`: writes a pg_dump to `./backups`.
- `pnpm db:down`: stops the database container.

## Database access

The app talks to Postgres through **Prisma 7** with the `pg` driver adapter (`core/db/client.ts`).

- **Plain CRUD** uses the model API: `tx.wallet.create({ data })`, `tx.transaction.createMany(...)`.
  - Columns typed `@db.Date` take a `Date`; use `dateOnly('2026-12-01')`.
  - `transactions.id` comes back as a BigInt; wrap it in `Number(...)` before returning it.
- **Views and functions** use raw SQL: `rows<T>(sql`…`, tx)`, `one<T>(...)`, and `exec(...)`, which returns the affected-row count.
  - Raw results keep the app's exact types: `bigint` and `numeric` come back as strings, `date` as `'YYYY-MM-DD'`.
  - Arrays are sent as a single parameter: `= ANY(${ids}::int[])`.
- **Transactions:** every Server Action runs in one `$transaction` (`createAction`). The import dry run uses `inRolledBackSavepoint`.
- **Schema changes:** the SQL files are the source of truth.
  - After changing a table, edit `core/db/schema.prisma` to match, then run `pnpm db:generate`.
  - `prisma db pull` would overwrite the PascalCase model names and their `@map`s, so don't use it on the existing schema.
- **Connection poolers:** the app sends no startup options, so it works through poolers such as Neon's. `search_path` and `timezone` are database defaults set by `db:migrate`.
  - A pooler keeps its old sessions open, so restart it (or the Neon compute) after the first migrate.

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

## Layout

| Path              | What lives there                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `app/`            | Routes only: each page calls a screen container                                                         |
| `screens/<name>/` | `container.tsx` (server: auth + queries) → `view.tsx` (presentational)                                  |
| `components/`     | Pure UI: layout, finance primitives, forms, charts. No DB, query or action imports (enforced by ESLint) |
| `core/db/`        | Prisma client over the pg pool (`client.ts`), `schema.prisma`, SQL migrations `sql/01–05`               |
| `core/queries/`   | Read-only SQL (`server-only`), mostly over the views in `02_formulas.sql`                               |
| `core/actions/`   | Server Actions via `createAction`: auth → zod → transaction → revalidate                                |
| `core/domain/`    | Money (bigint VND), formatting, dates, zod schemas, reference calcs                                     |
| `core/import/`    | Workbook parse → normalise/pair → stage → preview/commit/undo                                           |
| `scripts/`        | `db.ts` (migrate/parity/status/backup), `load-workbook.ts`                                              |

## Conventions

- Amounts are whole VND, stored as `bigint`. They stay strings or `bigint` end to end and are never JS floats.
- Money fields use `<MoneyInput>` (`components/forms/money-input.tsx`): it groups thousands with commas while typing (`332,000`), keeps the caret in place, and expands shorthand such as `35k` on blur. The server accepts every form through `parseMoneyInput`.
- Sign rule: negative means money left the wallet, positive means money came in.
- The transaction type comes from the category. Transfers are created only through the Transfer form, and they always post two legs that sum to 0.
- Every meaningful element carries a semantic BEM class, listed before its Tailwind utilities (`className="wallets__balances-table tbl"`).
  - Shared components own their block names: `page`, `page-header`, `section`, `sidebar`, `txn-row`, `month-matrix`, `kpi`, `amount`, `action-form`, `action-button`, `heatmap`, `dialog`, and so on.
  - Each screen roots its own block via `<Page className="wallets">` and names its parts `wallets__*`. Separate files under `/manage` and `/summary` use prefixed blocks, such as `manage-import` and `summary-monthly`.
  - State is shown with a modifier, such as `sidebar__link--active`, `txn-row--voided` or `amount--negative`. Element names are never nested (`a__b-c`, not `a__b__c`).
  - Page, Section, PageHeader, Empty, Kpi, MonthMatrix and TxnRow accept a `className` that is appended to their own classes.
- Historical rows are never deleted. They are voided, with an audit trail. The years locked under **Manage → Years** reject edits at the database level.

## Look and feel

- **Navigation** is a macOS-style dock at the bottom (`components/layout/dock.tsx`). Icons near the pointer magnify. Summary and Manage open as stacks above their icons.
  - The menu bar at the top (`menu-bar.tsx`) holds the brand, the current page, warnings and sign-out.
  - Both read their items from `components/layout/nav.ts`.
- **Liquid glass:**
  - Panels use `.glass`, or `.glass-window` for the content area: a translucent frost with a bright rim and a highlight.
  - On Chromium, `.glass-refract` also bends the background through the SVG filter `#liquid-glass` (`backdrop.tsx`, enabled by `liquid-flag.tsx`). Other browsers keep the plain frost.
- **Background:** a slowly drifting cool aurora (`backdrop.tsx`). The animation stops when the OS asks for reduced motion.
- **Dialogs** (`components/layout/dialog.tsx`) are URL-driven native `<dialog>`s: rendered when the server sees a param such as `?edit=12`, closed by Esc, the backdrop or ✕ (which drop the param). `<ActionForm closeDialog>` closes one after a successful save.
- **Expenses** is a month calendar (`screens/expenses/components/month-calendar.tsx`). A day opens `?day=YYYY-MM-DD` as a large dialog (`day-dialog.tsx`) with that day's transactions, quick-add for the day, void/restore, and edit in place (`&edit=<id>`).
- **Theme classes:** the custom classes in `app/globals.css` (`.btn`, `.input`, `.card`, `.glass`, …) sit in `@layer components`. That means Tailwind utilities on the same element override them.

## Deviations from the build plan

- **No shadcn/ui, Redux, nuqs, React Hook Form or Auth.js.** I used plain Tailwind v4 components, URL search params, `useActionState`, and a single-user HMAC session cookie (`proxy.ts` + `core/auth`). That is enough for one user and needs fewer dependencies.
- **Migrations are the hand-written SQL files**, applied by `scripts/db.ts`, not by `prisma migrate`. Prisma is the typed client only (see Database access).
- **`05_manage.sql`** is new. It adds locked years, archive guards, safe delete functions and category merge, which the Manage screens need.
- **The font is Be Vietnam Pro**, not Poppins, because Poppins lacks the stacked Vietnamese diacritics.
