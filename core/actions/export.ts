'use server';

import ExcelJS from 'exceljs';
import { requireUser } from '@/core/auth';
import { rows, sql } from '@/core/db';
import { MONTHS, MONTHS_LONG } from '@/core/domain/dates';

type Row = {
  txn_date: string;
  seq: number;
  description: string;
  category: string | null;
  wallet: string;
  amount: string;
  note: string | null;
  txn_type: string;
};

/**
 * Export a year to .xlsx in the month-sheet layout (Day header · # · Description ·
 * Category · Payment · Amount), so the workbook stays usable. Returns base64.
 */
export async function exportWorkbook(
  year: number,
): Promise<{ ok: true; fileName: string; base64: string } | { ok: false; error: string }> {
  try {
    await requireUser();
  } catch {
    return { ok: false, error: 'Your session expired. Please sign in again.' };
  }
  const y = Number(year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) return { ok: false, error: 'Invalid year' };

  const data = await rows<Row>(sql`
    SELECT t.txn_date, t.seq, t.description, c.name AS category, w.name AS wallet, t.amount, t.note, t.txn_type
    FROM transactions t JOIN wallets w ON w.id = t.wallet_id LEFT JOIN categories c ON c.id = t.category_id
    WHERE t.voided_at IS NULL AND extract(year FROM t.txn_date) = ${y}
    ORDER BY t.txn_date, t.seq, t.id`);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Revelio';
  for (let m = 1; m <= 12; m++) {
    const ws = wb.addWorksheet(`📅 ${MONTHS[m - 1]}`);
    ws.columns = [
      { width: 4 },
      { width: 6 },
      { width: 12 },
      { width: 40 },
      { width: 22 },
      { width: 26 },
      { width: 16 },
      { width: 6 },
      { width: 40 },
    ];
    ws.getCell('B2').value = `${MONTHS_LONG[m - 1]} ${y}`;
    ws.getCell('B2').font = { bold: true, size: 16 };
    ws.getRow(8).values = [
      '',
      'Day',
      '#',
      'Description',
      'Category',
      'Payment',
      'Amount',
      '',
      'Note',
    ];
    ws.getRow(8).font = { bold: true };
    let r = 9;
    let current = '';
    let n = 0;
    for (const t of data.filter((d) => Number(d.txn_date.slice(5, 7)) === m)) {
      if (t.txn_date !== current) {
        current = t.txn_date;
        n = 0;
        const row = ws.getRow(r++);
        row.getCell(2).value = Number(current.slice(8, 10));
        row.getCell(3).value = new Date(`${current}T00:00:00Z`);
        row.getCell(3).numFmt = 'dd/mm/yyyy';
        row.font = { bold: true };
      }
      const row = ws.getRow(r++);
      row.getCell(3).value = ++n;
      row.getCell(4).value = t.description;
      row.getCell(5).value = t.category ?? '';
      row.getCell(6).value = t.wallet;
      row.getCell(7).value = Number(t.amount);
      row.getCell(7).numFmt = '#,##0 "₫"';
      const note = [
        t.txn_type !== 'expense' && t.txn_type !== 'income' ? `[${t.txn_type}]` : '',
        t.note ?? '',
      ]
        .filter(Boolean)
        .join(' ');
      if (note) row.getCell(9).value = note;
    }
  }
  const buf = await wb.xlsx.writeBuffer();
  return {
    ok: true,
    fileName: `revelio-${y}.xlsx`,
    base64: Buffer.from(buf as ArrayBuffer).toString('base64'),
  };
}
