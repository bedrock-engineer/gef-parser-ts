import { toNumber, type GefHeader } from "./header.js";
import { DEFAULT_SEPARATORS } from "./spec/separators.js";
import type { GefType } from "./spec/types.js";
import type { WarningDetails } from "./warnings.js";

// Layer 2, the data block: columns and records, whatever the report type

export interface GefColumn {
  /** From 1, as in #COLUMNINFO */
  number: number;
  name: string;
  unit: string;
  quantity: number | undefined;
  /**
   * The range that #COLUMNMINMAX declares. Values outside it give a warning,
   * and stay as they are.
   */
  range: { min: number; max: number } | undefined;
}

export interface GefRecord {
  /** Line of the file that the record starts on */
  line: number;
  /** One per column; null for void, empty and unreadable values */
  values: Array<number | null>;
  /** What comes after the columns, without quotes. An empty one keeps its place. */
  texts: Array<string>;
}

/**
 * Put the columns in the order of the data block. Their lines may be in any
 * order, and a column without a line gets a nameless one. Otherwise its values
 * would shift into the next column, or into the text at the end.
 */
export function orderColumns(
  { COLUMN = 0, COLUMNINFO, COLUMNMINMAX }: GefHeader,
  warn: (warning: WarningDetails) => void,
): Array<GefColumn> {
  const count = Math.max(COLUMN, ...COLUMNINFO.map(({ number }) => number));
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    const [column, ...others] = COLUMNINFO.filter(
      (item) => item.number === number,
    );
    // Of several lines for a column, the first one counts, as of #COLUMNINFO
    const declared = COLUMNMINMAX.find((item) => item.number === number);
    const range = declared && { min: declared.min, max: declared.max };
    if (!column) {
      warn({ type: "missingColumnInfo", column: number });
      return { number, name: "", unit: "", quantity: undefined, range };
    }
    if (others.length > 0) {
      warn({ type: "duplicateColumnInfo", column: number });
    }
    if (column.quantity === undefined) {
      warn({ type: "missingQuantity", column: number });
    }
    return { ...column, range };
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
 * More lenient than the spec's space and CR/LF: files line up their columns with
 * several spaces, and often have only LF
 */
function toLenient(separator: string): string | RegExp {
  switch (separator) {
    case " ": {
      return /\s+/;
    }
    case "\r\n": {
      return /\r?\n/;
    }
    default: {
      return separator;
    }
  }
}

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
  const columnSeparator = header.COLUMNSEPARATOR ?? toLenient(defaults.columns);
  const records = splitRecords(
    data,
    header.RECORDSEPARATOR ?? toLenient(defaults.records),
    firstLine,
  );

  const voidValues = new Map(
    header.COLUMNVOID.map(({ number, value }) => [number, value]),
  );

  return records.map(({ line, text }) => {
    const fields = text.split(columnSeparator).map((field) => field.trim());
    if (fields.length < columns.length) {
      warn({
        type: "missingValues",
        line,
        found: fields.length,
        expected: columns.length,
        count: 1,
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
          column: number,
          value: field,
          count: 1,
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
