/**
 * Database client (Prisma 7 + the `pg` driver adapter). Shared by the Next.js server
 * (via core/db/index.ts, which adds `server-only`) and by Node scripts.
 *
 *  - Model API for plain CRUD:      tx.wallet.create({ data: { … } })
 *  - Raw SQL for views/functions:   rows<T>(sql`SELECT … FROM v_summary_now`)
 *
 * Raw results keep the app's exact types: int8 and numeric come back as strings
 * (money never touches a float), `date` as 'YYYY-MM-DD'. Prisma would otherwise
 * return BigInt / Decimal / a UTC Date for those columns.
 */
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  ColumnTypeEnum,
  type SqlDriverAdapterFactory,
  type SqlQuery,
  type SqlResultSet,
} from '@prisma/driver-adapter-utils';
import { Prisma, PrismaClient } from './generated/client';

// Same exactness for scripts that use the pool directly (migrate, status).
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => v);
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => v);
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);

export type Db = PrismaClient;
export type Tx = Prisma.TransactionClient;
export type Conn = Db | Tx;
export type Sql = Prisma.Sql;

/** Long enough for a workbook import; Prisma's default (5 s) is not. */
export const TX_OPTIONS = { maxWait: 10_000, timeout: 120_000 } as const;

// ------------------------------------------------------------------ exact raw results

/** Prefix that marks SQL sent by rows()/one(); only those results are retyped. */
const RAW_MARK = '/*revelio:raw*/';

const AS_TEXT = new Map<number, number>([
  [ColumnTypeEnum.Int64, ColumnTypeEnum.Text],
  [ColumnTypeEnum.Numeric, ColumnTypeEnum.Text],
  [ColumnTypeEnum.Date, ColumnTypeEnum.Text],
  [ColumnTypeEnum.Int64Array, ColumnTypeEnum.TextArray],
  [ColumnTypeEnum.NumericArray, ColumnTypeEnum.TextArray],
  [ColumnTypeEnum.DateArray, ColumnTypeEnum.TextArray],
]);

function keepExact(rs: SqlResultSet): SqlResultSet {
  return {
    ...rs,
    columnTypes: rs.columnTypes.map(
      (t) => (AS_TEXT.get(t) ?? t) as SqlResultSet['columnTypes'][number],
    ),
  };
}

type Queryable = { queryRaw(q: SqlQuery): Promise<SqlResultSet> };

/** Wraps the adapter (and every transaction it opens) so marked raw queries keep exact types. */
function exactRaw<T extends object>(target: T): T {
  return new Proxy(target, {
    get(obj, prop) {
      if (prop === 'queryRaw') {
        return async (q: SqlQuery) => {
          const rs = await (obj as unknown as Queryable).queryRaw(q);
          return q.sql.startsWith(RAW_MARK) ? keepExact(rs) : rs;
        };
      }
      if (prop === 'connect' || prop === 'startTransaction') {
        return async (...args: unknown[]) =>
          exactRaw(
            await (obj as Record<string, (...a: unknown[]) => Promise<object>>)[prop](...args),
          );
      }
      const value = Reflect.get(obj, prop, obj);
      return typeof value === 'function' ? value.bind(obj) : value;
    },
  });
}

// ------------------------------------------------------------------ client

const globalForDb = globalThis as unknown as { __revelioPool?: pg.Pool; __revelioDb?: Db };

function createPool() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set (see README → Setup).');
  // No `options` startup parameter: connection poolers (Neon, Supabase, PgBouncer) reject it.
  // search_path and timezone are database defaults instead, set by `pnpm db:migrate`.
  return new pg.Pool({ connectionString: url, max: 10 });
}

/** The pg pool under Prisma; scripts use it directly for multi-statement SQL files. */
export function getPool(): pg.Pool {
  if (!globalForDb.__revelioPool) globalForDb.__revelioPool = createPool();
  return globalForDb.__revelioPool;
}

export function getDb(): Db {
  if (!globalForDb.__revelioDb) {
    const adapter = exactRaw(new PrismaPg(getPool()) as SqlDriverAdapterFactory);
    globalForDb.__revelioDb = new PrismaClient({ adapter });
  }
  return globalForDb.__revelioDb;
}

/** Close Prisma and the pool (scripts). */
export async function closeDb(): Promise<void> {
  await globalForDb.__revelioDb?.$disconnect();
  await globalForDb.__revelioPool?.end();
  globalForDb.__revelioDb = undefined;
  globalForDb.__revelioPool = undefined;
}

// ------------------------------------------------------------------ raw SQL helpers

const asSql = (part: unknown): Sql => (part instanceof Prisma.Sql ? part : Prisma.sql`${part}`);

/**
 * Tagged template for parameterised SQL (`Prisma.sql`), plus:
 *   sql.join(parts, sql` AND `)   join fragments (or values) with a separator
 *   sql.raw('…')                  trusted literal SQL, never user input
 * Arrays are sent as one Postgres array parameter: `= ANY(${ids}::int[])`.
 */
export const sql = Object.assign(
  (strings: TemplateStringsArray, ...values: unknown[]): Sql => Prisma.sql(strings, ...values),
  {
    join(parts: readonly unknown[], separator: Sql | string = ', '): Sql {
      const sep = typeof separator === 'string' ? Prisma.raw(separator) : separator;
      return parts.reduce<Sql>(
        (acc, part, i) => (i === 0 ? asSql(part) : Prisma.sql`${acc}${sep}${asSql(part)}`),
        Prisma.empty,
      );
    },
    raw: (text: string): Sql => Prisma.raw(text),
    empty: Prisma.empty,
  },
);

/** Run a SELECT (or … RETURNING) and return typed rows. Money columns come back as strings. */
export async function rows<T>(query: Sql, conn: Conn = getDb()): Promise<T[]> {
  return conn.$queryRaw<T[]>(Prisma.sql`${Prisma.raw(RAW_MARK)}${query}`);
}

export async function one<T>(query: Sql, conn: Conn = getDb()): Promise<T | undefined> {
  return (await rows<T>(query, conn))[0];
}

/** Run a statement for its effect; returns the number of affected rows. */
export async function exec(query: Sql, conn: Conn = getDb()): Promise<number> {
  return conn.$executeRaw(query);
}

/**
 * Run `fn` inside a savepoint and always roll it back (dry runs). Errors still propagate,
 * and the outer transaction stays usable either way.
 */
export async function inRolledBackSavepoint<T>(
  tx: Tx,
  name: string,
  fn: () => Promise<T>,
): Promise<T> {
  const id = Prisma.raw(name.replace(/\W/g, '_'));
  await tx.$executeRaw`SAVEPOINT ${id}`;
  try {
    return await fn();
  } finally {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT ${id}`;
    await tx.$executeRaw`RELEASE SAVEPOINT ${id}`;
  }
}

/** 'YYYY-MM-DD' → Date for Prisma `@db.Date` fields (UTC midnight, so the day never shifts). */
export const dateOnly = (d: string): Date => new Date(`${d}T00:00:00.000Z`);

export { Prisma };
