/**
 * Database tasks.
 *   pnpm db:migrate   apply 01 (once) → 02 (always) → 05 (always) → 03 seed (once),
 *                     then set the database's search_path/timezone defaults
 *   pnpm db:parity    run 04_parity_check.sql (golden values from the 2026 workbook)
 *   pnpm db:status    list applied files and row counts
 *   pnpm db:backup    pg_dump through the docker container into ./backups
 */
import './_env';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { closeDb, getPool } from '../core/db/client';

const SQL_DIR = path.join(process.cwd(), 'core', 'db', 'sql');

// once: applied a single time and recorded. always: idempotent, re-applied every run.
const PLAN: { file: string; mode: 'once' | 'always' }[] = [
  { file: '01_schema.sql', mode: 'once' },
  { file: '02_formulas.sql', mode: 'always' },
  { file: '05_manage.sql', mode: 'always' },
  { file: '03_seed.sql', mode: 'once' },
];

async function migrate() {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS public.revelio_migrations (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const applied = new Set(
      (await client.query<{ name: string }>('SELECT name FROM public.revelio_migrations')).rows.map(
        (r) => r.name,
      ),
    );
    for (const step of PLAN) {
      if (step.mode === 'once' && applied.has(step.file)) {
        console.log(`  skip   ${step.file} (already applied)`);
        continue;
      }
      const text = await readFile(path.join(SQL_DIR, step.file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(text);
        await client.query(
          `INSERT INTO public.revelio_migrations (name) VALUES ($1)
           ON CONFLICT (name) DO UPDATE SET applied_at = now()`,
          [step.file],
        );
        await client.query('COMMIT');
        console.log(`  apply  ${step.file}`);
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`${step.file}: ${(e as Error).message}`);
      }
    }
    // Session defaults for every new connection, pooled or not (the app sends no startup options).
    try {
      await client.query(`DO $$ BEGIN
        EXECUTE format('ALTER DATABASE %I SET search_path TO finance, public', current_database());
        EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'Asia/Ho_Chi_Minh');
      END $$`);
      console.log(
        '  set    database defaults: search_path = finance, public; timezone = Asia/Ho_Chi_Minh',
      );
    } catch (e) {
      throw new Error(
        `Could not set database defaults (${(e as Error).message}). Connect as the database owner, ` +
          `or run: ALTER ROLE <app user> SET search_path TO finance, public; ALTER ROLE <app user> SET timezone TO 'Asia/Ho_Chi_Minh';`,
      );
    }
    console.log('Migrations done.');
  } finally {
    client.release();
  }
}

async function parity() {
  const pool = getPool();
  const client = await pool.connect();
  client.on('notice', (n) => console.log(`${n.severity ?? 'NOTICE'}: ${n.message}`));
  try {
    await client.query(await readFile(path.join(SQL_DIR, '04_parity_check.sql'), 'utf8'));
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  } finally {
    client.release();
  }
}

async function status() {
  const pool = getPool();
  const m = await pool
    .query('SELECT name, applied_at FROM public.revelio_migrations ORDER BY name')
    .catch(() => ({ rows: [] }));
  console.table(m.rows);
  const counts = await pool
    .query(
      `
    SELECT (SELECT count(*) FROM finance.wallets) AS wallets,
           (SELECT count(*) FROM finance.categories) AS categories,
           (SELECT count(*) FROM finance.transactions WHERE voided_at IS NULL) AS transactions,
           (SELECT count(*) FROM finance.import_batches) AS import_batches`,
    )
    .catch(() => ({ rows: [] }));
  console.table(counts.rows);
}

async function backup() {
  await mkdir('backups', { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const out = execFileSync(
    'docker',
    ['exec', 'revelio-db', 'pg_dump', '-U', 'revelio', '-d', 'revelio', '--schema=finance'],
    {
      maxBuffer: 1024 * 1024 * 512,
    },
  );
  const file = path.join('backups', `revelio-${stamp}.sql`);
  await writeFile(file, out);
  console.log(`Backup written to ${file}`);
}

const tasks: Record<string, () => Promise<void>> = { migrate, parity, status, backup };
const name = process.argv[2] ?? 'migrate';
const task = tasks[name];
if (!task) {
  console.error(`Unknown task "${name}". Use one of: ${Object.keys(tasks).join(', ')}`);
  process.exit(1);
}
task()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
