import type { GefColumn, GefRecord } from "./data.js";
import type { GefHeader } from "./header.js";
import type { ColumnSpec } from "./spec/types.js";
import type { WarningDetails } from "./warnings.js";

// Layer 3: from the file's own column names to the same names in every file

/** A column that holds no known quantity, or one that another column has */
export type OtherColumnKey = `column${number}`;

export interface Column<Key extends string> extends GefColumn {
  /** Name in the rows, e.g. "coneResistance", or "column7" */
  key: Key | OtherColumnKey;
  description: string | undefined;
  category: string | undefined;
}

export type Values<Key extends string> = Partial<
  Record<Key | OtherColumnKey, number | null>
>;

/**
 * Name the columns by their quantity. When several could have the same name, it
 * goes to the one whose quantity is first in `specs`, and then to the first.
 */
export function nameColumns<Spec extends ColumnSpec>(
  columns: Array<GefColumn>,
  specs: ReadonlyArray<Spec>,
): Array<Column<Spec["key"]>> {
  const taken = new Set<string>();
  const specOf = new Map<GefColumn, Spec>();
  for (const spec of specs) {
    const column = columns.find(({ quantity }) => quantity === spec.quantity);
    if (column && !taken.has(spec.key)) {
      taken.add(spec.key);
      specOf.set(column, spec);
    }
  }
  return columns.map((column) => {
    const spec = specOf.get(column);
    const key: Spec["key"] | OtherColumnKey =
      spec?.key ?? `column${column.number}`;
    return {
      key,
      ...column,
      description: spec?.description,
      category: spec?.category,
    };
  });
}

export function toValues<Key extends string>(
  { values }: GefRecord,
  columns: Array<Column<Key>>,
): Values<Key> {
  const result: Values<Key> = {};
  columns.forEach(({ key }, index) => {
    result[key] = values[index] ?? null;
  });
  return result;
}

export interface RequiredColumn {
  /** Any of these will do */
  quantities: ReadonlyArray<number>;
  description: string;
}

/** The checks on columns that CPT and DISS share */
export function checkColumns(
  columns: Array<GefColumn>,
  records: Array<GefRecord>,
  { COLUMNMINMAX }: GefHeader,
  required: ReadonlyArray<RequiredColumn>,
  warn: (warning: WarningDetails) => void,
): void {
  const quantities = new Map<number, Array<number>>();
  for (const { number, quantity } of columns) {
    if (quantity === undefined) {
      warn({ type: "missingQuantity", column: number });
    } else if (quantity > 0) {
      quantities.set(quantity, [...(quantities.get(quantity) ?? []), number]);
    }
  }
  for (const [quantity, numbers] of quantities) {
    if (numbers.length > 1) {
      warn({ type: "duplicateQuantity", quantity, columns: numbers });
    }
  }

  for (const { quantities: options, description } of required) {
    const [quantity] = options;
    if (
      quantity !== undefined &&
      !options.some((option) => quantities.has(option))
    ) {
      warn({ type: "missingRequiredColumn", quantity, description });
    }
  }

  for (const { number, min, max } of COLUMNMINMAX) {
    // Void values are null and don't count
    const values = records
      .map((record) => record.values[number - 1])
      .filter((value) => typeof value === "number");
    const actualMin = values.reduce((a, b) => Math.min(a, b), Infinity);
    const actualMax = values.reduce((a, b) => Math.max(a, b), -Infinity);
    if (actualMin < min || actualMax > max) {
      warn({
        type: "columnMinMaxExceeded",
        column: number,
        actual: [actualMin, actualMax],
        declared: [min, max],
      });
    }
  }
}

/** Warn about values after the columns that #COLUMNTEXT doesn't announce */
export function checkExtraValues(
  records: Array<GefRecord>,
  { COLUMNTEXT }: GefHeader,
  warn: (warning: WarningDetails) => void,
): void {
  if (COLUMNTEXT) {
    return;
  }
  records.forEach(({ line, texts }, index) => {
    const values = texts.filter(Boolean);
    if (values.length > 0) {
      warn({ type: "extraValues", line, record: index + 1, values });
    }
  });
}

/** The text at the end of a row, if #COLUMNTEXT says that it is there */
export function getComment(
  record: GefRecord | undefined,
  { COLUMNTEXT }: GefHeader,
): string | undefined {
  const comment = record?.texts.filter(Boolean).join(" ");
  return COLUMNTEXT && comment ? comment : undefined;
}
