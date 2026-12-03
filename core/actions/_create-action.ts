import 'server-only';
import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import type { z } from 'zod';
import { getDb, TX_OPTIONS, type Tx } from '@/core/db';
import { requireUser, UnauthorizedError, type User } from '@/core/auth';
import type { ActionIssue, ActionResult } from '@/core/domain/action-result';

type Ctx = { tx: Tx; user: User };

/** FormData → plain object. Repeated keys and keys ending in [] become arrays. */
export function formDataToObject(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [rawKey, value] of fd.entries()) {
    if (rawKey.startsWith('$ACTION')) continue;
    const isArray = rawKey.endsWith('[]');
    const key = isArray ? rawKey.slice(0, -2) : rawKey;
    if (isArray) {
      ((out[key] ??= []) as unknown[]).push(value);
    } else if (key in out) {
      const prev = out[key];
      out[key] = Array.isArray(prev) ? [...prev, value] : [prev, value];
    } else {
      out[key] = value;
    }
  }
  return out;
}

type ErrorNode = {
  code?: unknown;
  originalCode?: unknown;
  message?: unknown;
  originalMessage?: unknown;
  constraint?: unknown;
  cause?: unknown;
  meta?: { driverAdapterError?: { cause?: unknown } };
};

/**
 * Find the Postgres error under whatever wraps it. Prisma puts it in
 * `meta.driverAdapterError.cause` as { originalCode, originalMessage, constraint: { index } };
 * check-constraint names only appear in the message.
 */
function pgError(e: unknown): { code: string; message: string; constraint?: string } | null {
  let cur: unknown = e;
  for (let i = 0; i < 6 && cur; i++) {
    const c = cur as ErrorNode;
    const code = c.originalCode ?? c.code;
    // SQLSTATE is 5 chars; Prisma's own codes (P1xxx–P6xxx) are not, despite looking alike. P0001 = RAISE.
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) && !/^P[1-6]\d{3}$/.test(code)) {
      const message = String(c.originalMessage ?? c.message ?? '');
      const named = c.constraint as { index?: string } | string | undefined;
      const constraint =
        (typeof named === 'string' ? named : named?.index) ??
        message.match(/constraint "([^"]+)"/)?.[1];
      return { code, message, constraint };
    }
    cur = c.meta?.driverAdapterError?.cause ?? c.cause;
  }
  return null;
}

/** Prisma's own "record to update/delete not found" (update/delete by id on a missing row). */
const isNotFound = (e: unknown) => (e as { code?: unknown })?.code === 'P2025';

const CONSTRAINT_MESSAGES: Record<string, string> = {
  credit_limit_only_for_cards: 'Credit cards need a credit limit; other wallets cannot have one.',
  market_value_only_investment: 'Market value (NAV) is only for investment wallets.',
  cards_not_spendable_cash: 'A credit card cannot count as spendable cash.',
  transfer_needs_group: 'Transfers need two legs.',
  adjustment_needs_note: 'Adjustments need a note explaining why.',
  category_required_for_real_flows: 'Expenses and income need a category.',
  budget_target_exactly_one: 'A budget targets one category or one group.',
  budgets_unique: 'A budget for this target and period already exists.',
};

/** Turn database errors into messages a person can act on. */
export function mapDbError(e: unknown): string {
  if (e instanceof UnauthorizedError) return 'Your session expired. Please sign in again.';
  if (isNotFound(e)) return 'This item no longer exists. Refresh the page.';
  const pe = pgError(e);
  if (pe) {
    if (pe.code === 'P0001') return pe.message; // RAISE EXCEPTION from our triggers/functions
    if (pe.constraint && CONSTRAINT_MESSAGES[pe.constraint])
      return CONSTRAINT_MESSAGES[pe.constraint];
    if (pe.code === '23505') return `That value is already used (${pe.constraint ?? 'unique'}).`;
    if (pe.code === '23503') return 'This item is still referenced by other records.';
    if (pe.code === '23514') return `Rejected by rule ${pe.constraint ?? ''}`.trim();
    return pe.message;
  }
  if (e instanceof Error) return e.message;
  return 'Something went wrong.';
}

export class ActionError extends Error {}

/**
 * Wrapper for every Server Action (plan §5.6):
 * 1. auth  2. zod validation  3. one DB transaction  4. refresh views.
 * The returned function accepts (formData) for <form action>, (prevState, formData)
 * for useActionState, or (plainObject) for direct calls.
 */
export function createAction<S extends z.ZodType, O>(
  schema: S,
  handler: (input: z.output<S>, ctx: Ctx) => Promise<O>,
  opts: { revalidate?: boolean; message?: string | ((o: O) => string); transaction?: boolean } = {},
) {
  return async (a: unknown, b?: unknown): Promise<ActionResult<O>> => {
    let user: User;
    try {
      user = await requireUser();
    } catch {
      return { ok: false, error: 'Your session expired. Please sign in again.' };
    }
    const raw =
      b instanceof FormData
        ? formDataToObject(b)
        : a instanceof FormData
          ? formDataToObject(a)
          : (b ?? a);
    const parsed = schema.safeParse(raw ?? {});
    if (!parsed.success) {
      const issues: ActionIssue[] = parsed.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      }));
      return { ok: false, error: issues[0]?.message ?? 'Invalid input', issues };
    }
    try {
      const data = await getDb().$transaction(
        (tx) => handler(parsed.data, { tx, user }),
        TX_OPTIONS,
      );
      if (opts.revalidate !== false) revalidatePath('/', 'layout');
      const message = typeof opts.message === 'function' ? opts.message(data) : opts.message;
      return { ok: true, data, message };
    } catch (e) {
      unstable_rethrow(e); // let redirect()/notFound() through
      if (!(e instanceof ActionError)) console.error('[action]', e);
      return { ok: false, error: e instanceof ActionError ? e.message : mapDbError(e) };
    }
  };
}
