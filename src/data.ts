import { toNumber, type ColumnInfo, type GefHeader } from "./header.js";
import type { GefType } from "./required.js";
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

interface Separators {
  columns: string | RegExp;
  records: string | RegExp;
}

// More lenient than the spec's space and CR/LF: files line up their columns
// with several spaces, and often have only LF
const WHITESPACE: Separators = { columns: /\s+/, records: /\r?\n/ };

/** What the specs say to use when a file doesn't declare its separators */
const DEFAULT_SEPARATORS: Record<GefType, Separators> = {
  CPT: WHITESPACE,
  DISS: WHITESPACE,
  // Compulsory in GEF-BORE-Report, with these values
  BORE: { columns: ";", records: "!" },
};

export function readRecords(
  type: GefType,
  data: string,
  firstLine: number,
  columns: Array<GefColumn>,
  header: GefHeader,
  warn: (warning: WarningDetails) => void,
): Array<GefRecord> {
  if (data.trim() === "") {
    return [];
  }
  const names = ["RECORDSEPARATOR", "COLUMNSEPARATOR"] as const;
  for (const name of names) {
    const separator = header[name];
    // A single column has nothing to separate
    const isNeeded = name === "RECORDSEPARATOR" || columns.length > 1;
    if (separator !== undefined && isNeeded && !data.includes(separator)) {
      warn({ type: "separatorNotFound", header: name, separator });
    }
  }
  const defaults = DEFAULT_SEPARATORS[type];
  const columnSeparator = header.COLUMNSEPARATOR ?? defaults.columns;
  const records = splitRecords(
    data,
    header.RECORDSEPARATOR ?? defaults.records,
    firstLine,
  );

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
