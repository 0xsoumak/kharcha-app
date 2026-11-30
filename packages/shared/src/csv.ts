// CSV export format, shared so the API and the mock produce identical files.
import type { LocalDate, PaymentMethod, TxType } from "./types";

export const CSV_HEADER = ["Date", "Type", "Category", "Amount (INR)", "Method", "Note"] as const;

export interface CsvRow {
  occurredOn: LocalDate;
  type: TxType;
  categoryName: string | null;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  note: string;
}

/**
 * One text cell. Cells starting with = + - @ (or tab/CR) are run as formulas
 * by spreadsheet apps, so they get a leading apostrophe; quotes, commas and
 * newlines are quoted.
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** One CRLF-terminated line. */
export function csvLine(r: CsvRow): string {
  return (
    [
      r.occurredOn,
      r.type,
      csvCell(r.categoryName ?? ""),
      (r.amountPaise / 100).toFixed(2),
      r.paymentMethod,
      csvCell(r.note),
    ].join(",") + "\r\n"
  );
}

export const csvHeaderLine = () => CSV_HEADER.join(",") + "\r\n";

/** Whole file, rows in the order given. */
export function toCsv(rows: Iterable<CsvRow>): string {
  let out = csvHeaderLine();
  for (const r of rows) out += csvLine(r);
  return out;
}
