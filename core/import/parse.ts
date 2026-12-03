/**
 * Workbook parser (plan §7). Pure: buffer in, raw rows out. No database.
 * Reads cached formula results, so totals and dates match what Excel shows.
 */
import ExcelJS from 'exceljs';
import { MONTHS } from '@/core/domain/dates';
import type { ParsedRow, ParsedWorkbook, RawTxn } from './types';

type Prim = string | number | boolean | Date | null;

const MONTH_RE = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/i;
const FIRST_LEDGER_ROW = 6; // the first day header sits in row 8 (row 7 holds the column titles)
const EXTRA_COLS = [9, 10, 11, 12, 13, 14]; // I–N
const DAY_MS = 86_400_000;

function monthIndex(text: string): number | null {
  const m = MONTH_RE.exec(text);
  if (!m) return null;
  return MONTHS.findIndex((x) => x.toLowerCase() === m[1].toLowerCase()) + 1 || null;
}

function isDateFormat(fmt: string | undefined): boolean {
  if (!fmt) return false;
  const f = fmt.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '');
  return /[dy]/i.test(f) || /m{3,}/i.test(f);
}

/** Excel serial → UTC Date (1900 date system). */
const serialToDate = (n: number) => new Date(Math.round((n - 25569) * DAY_MS));

export function cellValue(cell: ExcelJS.Cell): Prim {
  const v = cell.value as unknown;
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if ('result' in o) {
      const r = o.result;
      if (r instanceof Date) return r;
      if (r && typeof r === 'object') return null; // {error: '#REF!'}
      if (typeof r === 'number' && isDateFormat(cell.numFmt)) return serialToDate(r);
      return (r as Prim) ?? null;
    }
    if ('richText' in o && Array.isArray(o.richText))
      return (o.richText as { text: string }[]).map((t) => t.text).join('');
    if ('text' in o) return String(o.text);
    return null; // error value or formula without cached result
  }
  return v as Prim;
}

export function text(v: Prim): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).replace(/\s+/g, ' ').trim();
}

export function toIsoDate(v: Prim): string | null {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    const d = new Date(Math.floor((v.getTime() + 1000) / DAY_MS) * DAY_MS);
    return d.toISOString().slice(0, 10);
  }
  if (typeof v === 'string') {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v.trim()); // dd/mm/yyyy
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(v.trim());
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }
  return null;
}

/** Comment text without the "Author:" prefix and "=====" separators. */
export function cleanNote(raw: string): string {
  return raw
    .split(/\r?\n/)
    .map((l) => l.replace(/^[^:\n]{2,40}:\s*/, (m) => (/^\s*(https?|tel)/i.test(m) ? m : '')))
    .map((l) => l.replace(/=+/g, '').trim())
    .filter(Boolean)
    .join(' ')
    .trim();
}

function noteOf(cell: ExcelJS.Cell): string {
  const n = cell.note as unknown;
  if (!n) return '';
  if (typeof n === 'string') return cleanNote(n);
  const texts = (n as { texts?: { text: string }[] }).texts;
  return texts ? cleanNote(texts.map((t) => t.text).join('')) : '';
}

function toIntegerVnd(n: number): { value: string; rounded: boolean } {
  const r = Math.round(n);
  return { value: String(r), rounded: Math.abs(r - n) > 1e-6 };
}

/** Literal constants hidden inside a formula, e.g. "=C11+D11-E11+1000000" → ["+1,000,000"]. */
export function formulaConstants(formula: string | undefined): string[] {
  if (!formula) return [];
  const out: string[] = [];
  const re = /(^|[+\-=(,])\s*(\d{4,})(?![\d:!])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(formula))) {
    const sign = m[1] === '-' ? '−' : '+';
    out.push(`${sign}${Number(m[2]).toLocaleString('en-US')}`);
  }
  return out;
}

function parseMonthSheet(
  ws: ExcelJS.Worksheet,
  month: number,
  out: ParsedRow[],
  warnings: string[],
) {
  let current: string | null = null;
  let seqAuto = 0;
  const seenSeq = new Set<number>();
  const last = ws.rowCount;
  for (let r = FIRST_LEDGER_ROW; r <= last; r++) {
    const row = ws.getRow(r);
    const cB = cellValue(row.getCell(2));
    const cC = cellValue(row.getCell(3));
    const cD = cellValue(row.getCell(4));
    const cE = cellValue(row.getCell(5));
    const cF = cellValue(row.getCell(6));
    const cG = cellValue(row.getCell(7));
    const tB = text(cB),
      tD = text(cD),
      tE = text(cE),
      tF = text(cF);

    // "Day N Total" rows and other totals: never transactions
    if (/\btotal\b/i.test(`${tB} ${text(cC)} ${tD}`)) continue;
    if (/^description$/i.test(tD)) continue;

    // Day header: a date in C and no amount in G. D:I are often merged and hold the
    // "← Description · Category ▼ · Payment ▼" hint, so E/F are not necessarily empty.
    const headerDate = toIsoDate(cC);
    if (headerDate && !(typeof cG === 'number' && cG !== 0)) {
      current = headerDate;
      seqAuto = 0;
      seenSeq.clear();
      if (Number(headerDate.slice(5, 7)) !== month) {
        warnings.push(`${ws.name} row ${r}: date ${headerDate} is outside the sheet's month`);
      }
      continue;
    }

    const extras = EXTRA_COLS.map((c) => text(cellValue(row.getCell(c)))).filter(Boolean);

    if (typeof cG === 'number' && cG !== 0 && (tE || tF || tD)) {
      if (!current) {
        warnings.push(`${ws.name} row ${r}: transaction before any day header, skipped`);
        continue;
      }
      let seq =
        typeof cC === 'number' && Number.isInteger(cC) && cC > 0 && cC < 1000 ? cC : seqAuto + 1;
      while (seenSeq.has(seq)) seq++;
      seenSeq.add(seq);
      seqAuto = seq;

      const amount = toIntegerVnd(cG);
      if (amount.rounded)
        warnings.push(`${ws.name} row ${r}: amount ${cG} rounded to ${amount.value}`);

      const notes = [2, 3, 4, 5, 6, 7].map((c) => noteOf(row.getCell(c))).filter(Boolean);
      if (extras.length) notes.push(extras.join(' · '));

      const raw: RawTxn = {
        kind: 'txn',
        month,
        date: current,
        seq,
        description: tD,
        category: tE,
        payment: tF,
        amount: amount.value,
        ...(notes.length ? { note: notes.join(' | ') } : {}),
      };
      out.push({ sheet: ws.name, row: r, raw });
    } else if (extras.length && !tD && !tE) {
      warnings.push(
        `${ws.name} row ${r}: note outside a transaction row (I–N): "${extras.join(' · ')}"`,
      );
    }
  }
}

const num = (v: Prim) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function parseOverview(ws: ExcelJS.Worksheet, out: ParsedRow[], warnings: string[]) {
  const label = (r: number) => text(cellValue(ws.getCell(r, 2)));
  const skipLabel = (s: string) => !s || /total|subtotal|source|wallet|card$/i.test(s);

  // Group 1 — C6:F12  Source · Opening · +Income · −Spent · =Current
  for (let r = 6; r <= 12; r++) {
    const l = label(r);
    if (skipLabel(l)) continue;
    const opening = num(cellValue(ws.getCell(r, 3)));
    const current = num(cellValue(ws.getCell(r, 6)));
    const hints = [4, 5, 6].flatMap((c) => formulaConstants(ws.getCell(r, c).formula));
    const note = [3, 4, 5, 6].map((c) => noteOf(ws.getCell(r, c))).filter(Boolean);
    if (note.length) hints.push(...note.map((n) => `note: ${n}`));
    // A typed (non-formula) current balance is a hidden constant too (§3 item 4)
    if (current !== null && !ws.getCell(r, 6).formula)
      hints.push('current balance is typed, not a formula');
    out.push({
      sheet: ws.name,
      row: r,
      raw: {
        kind: 'opening',
        label: l,
        opening: String(Math.round(opening ?? 0)),
        sheetBalance: current === null ? null : String(Math.round(current)),
        hints,
      },
    });
  }

  // Group 2 — C17:E18  Card · Limit · Outstanding · Available
  for (let r = 17; r <= 18; r++) {
    const l = label(r);
    if (skipLabel(l)) continue;
    const limit = num(cellValue(ws.getCell(r, 3)));
    const outstanding = num(cellValue(ws.getCell(r, 4)));
    const hints = [4].flatMap((c) => formulaConstants(ws.getCell(r, c).formula));
    out.push({
      sheet: ws.name,
      row: r,
      raw: {
        kind: 'card',
        label: l,
        limit: limit === null ? null : String(Math.round(limit)),
        outstanding: outstanding === null ? null : String(Math.round(outstanding)),
        hints,
      },
    });
  }

  // Income Received by Source — rows 37–43, month columns found from the header row
  const monthCols = new Map<number, number>();
  for (let hr = 34; hr <= 37 && monthCols.size < 12; hr++) {
    monthCols.clear();
    ws.getRow(hr).eachCell((cell, col) => {
      const m = monthIndex(text(cellValue(cell)));
      if (m && !monthCols.has(m)) monthCols.set(m, col);
    });
  }
  if (monthCols.size < 12) {
    monthCols.clear();
    for (let m = 1; m <= 12; m++) monthCols.set(m, 2 + m); // C..N
    warnings.push(
      `${ws.name}: month header for "Income Received by Source" not found; assumed columns C–N`,
    );
  }
  for (let r = 37; r <= 43; r++) {
    const l = label(r);
    if (skipLabel(l)) continue;
    for (const [m, col] of monthCols) {
      const cell = ws.getCell(r, col);
      const v = num(cellValue(cell));
      if (!v) continue;
      const n = noteOf(cell);
      out.push({
        sheet: ws.name,
        row: r * 100 + m, // unique per (row, month) inside import_rows
        raw: {
          kind: 'income',
          label: l,
          month: m,
          amount: String(Math.round(v)),
          ...(n ? { note: n } : {}),
        },
      });
    }
  }
}

function detectYear(wb: ExcelJS.Workbook, rows: ParsedRow[]): number | null {
  for (const ws of wb.worksheets.slice(0, 3)) {
    for (let r = 1; r <= 4; r++) {
      for (let c = 1; c <= 6; c++) {
        const m = /\b(20\d{2})\b/.exec(text(cellValue(ws.getCell(r, c))));
        if (m) return Number(m[1]);
      }
    }
  }
  const counts = new Map<number, number>();
  for (const r of rows)
    if (r.raw.kind === 'txn')
      counts.set(
        Number(r.raw.date.slice(0, 4)),
        (counts.get(Number(r.raw.date.slice(0, 4))) ?? 0) + 1,
      );
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export async function parseWorkbook(buffer: ArrayBuffer | Uint8Array): Promise<ParsedWorkbook> {
  const wb = new ExcelJS.Workbook();
  // exceljs' typings predate Uint8Array<ArrayBuffer>; it accepts any ArrayBuffer view.
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const rows: ParsedRow[] = [];
  const warnings: string[] = [];
  const sheets: string[] = [];

  for (const ws of wb.worksheets) {
    sheets.push(ws.name);
    if (/overview/i.test(ws.name)) {
      parseOverview(ws, rows, warnings);
      continue;
    }
    if (/summary|dashboard|categor|subscription|how to/i.test(ws.name)) continue;
    const m = monthIndex(ws.name);
    if (m) parseMonthSheet(ws, m, rows, warnings);
  }
  return { year: detectYear(wb, rows), rows, warnings, sheets };
}
