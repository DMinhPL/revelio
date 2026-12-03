import 'server-only';
import { rows, sql } from '@/core/db';

export type BudgetVsActual = {
  target: 'category' | 'group';
  target_name: string;
  budget: string;
  actual: string;
  remaining: string;
  used_pct: string | null;
  color: string | null;
  /** 'transfer' for Savings / Emergency Fund / Credit Card Refill: planned, but not spending */
  cat_type: string | null;
};

/** fn_budget_vs_actual + the group color for the progress bar. */
export function getBudgetVsActual(year: number, month: number) {
  return rows<BudgetVsActual>(sql`
    SELECT b.*, coalesce(g.color, cg.color) AS color, c.default_type AS cat_type
    FROM fn_budget_vs_actual(${year}, ${month}) b
    LEFT JOIN category_groups g ON b.target = 'group' AND g.name = b.target_name
    LEFT JOIN categories c ON b.target = 'category' AND c.name = b.target_name
    LEFT JOIN category_groups cg ON cg.id = c.group_id
    ORDER BY b.budget DESC`);
}

export type BudgetRow = {
  id: number;
  year: number;
  month: number | null;
  category_id: number | null;
  group_id: number | null;
  target_name: string;
  target_kind: 'category' | 'group';
  amount: string;
  note: string | null;
  color: string | null;
};
export function getBudgets(year: number) {
  return rows<BudgetRow>(sql`
    SELECT b.id, b.year, b.month, b.category_id, b.group_id,
           coalesce(c.name, g.name) AS target_name,
           CASE WHEN b.category_id IS NULL THEN 'group' ELSE 'category' END AS target_kind,
           b.amount, b.note, coalesce(g.color, cg.color) AS color
    FROM budgets b
    LEFT JOIN categories c ON c.id = b.category_id
    LEFT JOIN category_groups cg ON cg.id = c.group_id
    LEFT JOIN category_groups g ON g.id = b.group_id
    WHERE b.year = ${year}
    ORDER BY b.month NULLS FIRST, b.amount DESC`);
}
