/**
 * Synthetic workbook in the 2026 layout (no personal data): one month sheet + the
 * Budget Overview cells the parser reads. Used by tests and `pnpm db:load --sample`.
 */
import ExcelJS from 'exceljs';

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

export async function buildSampleWorkbook(): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();

  const ov = wb.addWorksheet('💰 Budget Overview');
  ov.getCell('B2').value = 'PERSONAL SPENDING MANAGEMENT — 2026';
  ov.getRow(5).values = ['', 'Source', 'Opening Balance', '+ Income', '− Spent', '= Current'];
  const g1: [string, number, number | { formula: string; result: number }][] = [
    ['Cash', 1_000_000, 1_000_000 - 35_000 - 50_000 + 200_000],
    [
      'Banking (Vietcombank)',
      5_000_000,
      { formula: 'C7+D7-E7', result: 5_000_000 + 15_000_000 - 2_000_000 - 200_000 - 3_000_000 },
    ],
    ['Banking (VCB - Saving)', 0, 28_500_000], // typed constant, like the real sheet
    ['Banking (Sacombank)', 2_000_000, 2_000_000],
    ['Momo', 100_000, 100_000],
    ['Momo (Saving)', 0, { formula: 'C11+D11-E11+1000000', result: 1_000_000 + 3_000_000 }],
    ['Fund Certificates', 0, 0],
  ];
  g1.forEach(([label, opening, current], i) => {
    const r = 6 + i;
    ov.getCell(r, 2).value = label;
    ov.getCell(r, 3).value = opening;
    ov.getCell(r, 6).value = current;
  });
  ov.getCell('B17').value = 'Credit Card (Sacombank)';
  ov.getCell('C17').value = 40_000_000;
  ov.getCell('D17').value = 120_000 - 0;
  ov.getCell('B18').value = 'Credit Card (VIB)';
  ov.getCell('C18').value = 40_000_000;
  ov.getCell('D18').value = 0;
  ov.getCell('B36').value = 'Source';
  ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].forEach(
    (m, i) => (ov.getCell(36, 3 + i).value = m),
  );
  ov.getCell('B37').value = 'Banking (Vietcombank)';
  ov.getCell(37, 3 + 10).value = 12_000_000; // Nov salary
  ov.getCell('B38').value = 'Momo (Saving)';
  ov.getCell(38, 3 + 10).value = 3_000_000; // split, as in the sheet's tip
  ov.getCell('B39').value = 'Banking (Sacombank)';
  ov.getCell(39, 3 + 9).value = { formula: '6000000', result: 0 } as unknown as number; // empty month
  ov.getCell(39, 3 + 10).value = 0;

  const nov = wb.addWorksheet('📅 Nov');
  nov.getCell('B2').value = 'November 2026';
  nov.getRow(8).values = ['', 'Day', '#', 'Description', 'Category', 'Payment', 'Amount'];
  const rows: unknown[][] = [
    ['', 1, d('2026-11-01')],
    ['', '', 1, 'cafe sáng', 'Coffee & Drinks', 'Cash', -35_000],
    ['', '', 2, 'nạp tiền momo', 'Savings', 'Banking (Vietcombank)', -2_000_000],
    ['', '', 3, 'nạp tiền momo', 'Savings', 'Banking (Vietcombank)', 2_000_000], // will not pair (same wallet)
    ['', 'Day 1 Total', '', 'Cash: -35,000', '', '', -35_000],
    ['', 2, d('2026-11-02')],
    ['', '', 1, 'grab', 'Transport', 'cas', -50_000],
    ['', '', 2, 'Mo tiet kiem momo', 'Savings', 'Banking (Vietcombank)', -3_000_000],
    ['', '', 3, 'Mo tiet kiem momo', 'Savings', 'Momo (Saving)', 3_000_000],
    ['', '', 4, 'shopee', 'Shopping', 'Credit Card (Sacombank)', -320_000],
    ['', '', 5, 'hoàn tiền shopee', 'Shopping', 'Credit Card (Sacombank)', 200_000], // refund
    ['', '', 6, 'rút tiền', 'Ambigous cost', 'Cash', 200_000],
    ['', '', 7, 'thứ lạ', 'Mystery', 'Cash', -1_000],
  ];
  rows.forEach((r, i) => (nov.getRow(9 + i).values = r as ExcelJS.CellValue[]));
  // Like the real sheets: each day header carries a hint merged across D:I, so E/F are not empty.
  for (const r of [9, 14]) {
    nov.getCell(`D${r}`).value = '← Description · Category ▼ · Payment ▼ ·';
    nov.mergeCells(`D${r}:I${r}`);
  }
  nov.getCell('C10').note = 'Minh: \n======\nĂn sinh nhật a Hải';
  nov.getCell('I11').value = 'chuyển cho momo';
  nov.getCell('C9').numFmt = 'dd/mm/yyyy';
  nov.getCell('C14').numFmt = 'dd/mm/yyyy';

  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}
