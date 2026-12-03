/** Raw items read from the workbook. Amounts are integer VND as strings. */
export type RawTxn = {
  kind: 'txn';
  month: number;
  date: string; // YYYY-MM-DD
  seq: number;
  description: string;
  category: string;
  payment: string;
  amount: string;
  note?: string;
};

/** Budget Overview Group 1 row: opening balance and the sheet's current balance. */
export type RawOpening = {
  kind: 'opening';
  label: string;
  opening: string;
  sheetBalance: string | null;
  hints: string[]; // literal constants found inside the row's formulas (§3 item 9)
};

/** Budget Overview Group 2 row: card limit and the sheet's outstanding. */
export type RawCard = {
  kind: 'card';
  label: string;
  limit: string | null;
  outstanding: string | null;
  hints: string[];
};

/** Income Received by Source: one cell = income that landed in a wallet in a month. */
export type RawIncome = {
  kind: 'income';
  label: string;
  month: number;
  amount: string;
  note?: string;
};

export type RawItem = RawTxn | RawOpening | RawCard | RawIncome;

export type ParsedRow = { sheet: string; row: number; raw: RawItem };

export type ParsedWorkbook = {
  year: number | null;
  rows: ParsedRow[];
  warnings: string[];
  sheets: string[];
};

export type ReconItem = {
  key: string; // wallet:<code> | card:<code>
  kind: 'wallet' | 'card';
  label: string;
  walletId: number;
  walletCode: string;
  sheet: string; // value in the workbook
  app: string; // value the database computes after import
  diff: string; // sheet − app
  hints: string[];
};

export type Decision = { choice: 'accept' | 'adjust'; reason?: string };

export type MonthCounts = { new: number; updated: number; unchanged: number };

export type PreviewState = {
  counts: {
    total: number;
    new: number;
    updated: number;
    unchanged: number;
    skipped: number;
    perMonth: Record<string, MonthCounts>;
  };
  unknownWallets: string[];
  unknownCategories: string[];
  resolutions: { wallets: Record<string, number>; categories: Record<string, number> };
  items: ReconItem[];
  stale: number;
  generatedAt: string;
  decisions?: Record<string, Decision>;
  after?: ReconItem[];
};
