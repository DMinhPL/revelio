import 'server-only';
import { one, rows, sql } from '@/core/db';
import type { PreviewState } from '@/core/import/types';
import { toPaged, type PageRequest, type Paged } from '@/core/domain/pagination';

export type BatchRow = {
  id: number;
  file_name: string;
  year: number;
  mode: string;
  status: string;
  rows_total: number;
  rows_new: number;
  rows_updated: number;
  rows_skipped: number;
  uploaded_at: string;
  committed_at: string | null;
};

export function getBatches() {
  return rows<BatchRow>(sql`
    SELECT id, file_name, year, mode, status, rows_total, rows_new, rows_updated, rows_skipped, uploaded_at, committed_at
    FROM import_batches ORDER BY id DESC LIMIT 50`);
}

export async function getBatchesPage(page: PageRequest): Promise<Paged<BatchRow>> {
  const result = await rows<BatchRow & { total_count: string }>(sql`
    SELECT id, file_name, year, mode, status, rows_total, rows_new, rows_updated, rows_skipped, uploaded_at, committed_at,
           count(*) OVER () AS total_count
    FROM import_batches ORDER BY id DESC
    LIMIT ${page.pageSize} OFFSET ${page.offset}`);
  return toPaged(
    result.map(({ total_count, ...row }) => {
      void total_count;
      return row;
    }),
    Number(result[0]?.total_count ?? 0),
    page,
  );
}

export type BatchDetail = BatchRow & { warnings: string[]; reconciliation: PreviewState | null };
export function getBatch(id: number) {
  return one<BatchDetail>(sql`SELECT * FROM import_batches WHERE id = ${id}`);
}
