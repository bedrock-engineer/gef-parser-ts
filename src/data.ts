import { toNumber, type ColumnInfo, type GefHeader } from "./header.js";
import type { WarningDetails } from "./warnings.js";

// Layer 2, the data block: columns and records, whatever the report type

export interface GefColumn {
  /** From 1, as in #COLUMNINFO */
  number: number;
  name: string;
  unit: string;
  quantity: number | undefined;
}

export interface GefRecord {
  /** Line of the file that the record starts on */
  line: number;
  /** One per column; null for void, empty and unreadable values */
  values: Array<number | null>;
  /** What comes after the columns, without quotes. An empty one keeps its place. */
  texts: Array<string>;
}

// The most columns that GEF allows
const MAX_COLUMNS = 250;

/**
 * Put the columns in the order of the data block. Their lines may be in any
 * order, and a column without a line gets a nameless one, so that the others
 * keep their own values. Without usable numbers the order of the lines is kept.
 */
export function orderColumns(
  columns: Array<ColumnInfo>,
  warn: (warning: WarningDetails) => void,
): Array<GefColumn> {
  const byNumber = new Map(columns.map((column) => [column.number, column]));
  const count = Math.max(0, ...byNumber.keys());
  if (byNumber.size < columns.length || count > MAX_COLUMNS) {
    return columns.map((column, index) => ({ ...column, number: index + 1 }));
  }
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    const column = byNumber.get(number);
    if (!column) {
      warn({ type: "missingColumnInfo", column: number });
    }
    return column ?? { number, name: "", unit: "", quantity: undefined };
  });
}

/** Split the data block into its records, without the empty ones */
function splitRecords(
  data: string,
  separator: string | RegExp,
  firstLine: number,
): Array<{ line: number; text: string }> {
  const countLines = (text: string) => text.split("\n").length - 1;
  const linesInSeparator = typeof separator === "string" ? 0 : 1;

  const records = [];
  let line = firstLine;
  for (const part of data.split(separator)) {
    const text = part.trim();
    if (text !== "") {
      const leading = part.slice(0, part.length - part.trimStart().length);
      records.push({ line: line + countLines(leading), text });
    }
    line += countLines(part) + linesInSeparator;
  }
  return records;
}

/**
 * Read the data block. Some files declare a separator but don't use it, and
 * others use one without declaring it, so this looks at the data as well.
 */
export function readRecords(
  data: string,
  firstLine: number,
  columns: Array<GefColumn>,
  header: GefHeader,
  warn: (warning: WarningDetails) => void,
): Array<GefRecord> {
  if (data.trim() === "") {
    return [];
  }
  const usedSeparator = (
    name: "COLUMNSEPARATOR" | "RECORDSEPARATOR",
  ): string | undefined => {
    const separator = header[name];
    if (separator === undefined || data.includes(separator)) {
      return separator;
    }
    warn({ type: "separatorNotFound", header: name, separator });
    return undefined;
  };

  // The spec's default is CR/LF, but files with only LF are common
  const recordSeparator = usedSeparator("RECORDSEPARATOR") ?? /\r?\n/;
  const records = splitRecords(data, recordSeparator, firstLine);

  // By most of the records, as any one of them can be damaged
  const withSemicolon = records.filter(({ text }) => text.includes(";"));
  const usualSeparator =
    withSemicolon.length > records.length / 2 ? ";" : /\s+/;
  const columnSeparator =
    (columns.length > 1
      ? usedSeparator("COLUMNSEPARATOR")
      : header.COLUMNSEPARATOR) ?? usualSeparator;

  const voidValues = new Map(
    header.COLUMNVOID.map(({ number, value }) => [number, value]),
  );

  return records.map(({ line, text }, index) => {
    const record = index + 1;
    const fields = text.split(columnSeparator).map((field) => field.trim());
    if (fields.length < columns.length) {
      warn({
        type: "missingValues",
        line,
        record,
        found: fields.length,
        expected: columns.length,
      });
    }

    const values = columns.map(({ number }, i) => {
      // An empty field is a missing value; "-" is one that is not a number
      const field = fields[i] ?? "";
      const value = toNumber(field);
      if (value === undefined && field !== "") {
        warn({
          type: "invalidNumber",
          line,
          record,
          column: number,
          value: field,
        });
      }
      return value === undefined || value === voidValues.get(number)
        ? null
        : value;
    });
    const texts = fields
      .slice(columns.length)
      .map((field) => field.replace(/^'|'$/g, "").trim());

    return { line, values, texts };
  });
}
