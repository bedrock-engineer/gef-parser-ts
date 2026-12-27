import type { GefSource } from "./common.js";
import type { GefColumn, GefRecord } from "./data.js";
import type { ColumnSpec } from "./spec/types.js";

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

/** The columns and rows of a CPT or dissipation test */
export function readRows<Spec extends ColumnSpec>(
  { raw, warn }: GefSource,
  specs: ReadonlyArray<Spec>,
) {
  const columns = nameColumns(raw.columns, specs);
  const rows = raw.records.map((record, index) => {
    const texts = record.texts.filter(Boolean);
    const isComment = raw.header.COLUMNTEXT && texts.length > 0;
    if (!isComment && texts.length > 0) {
      const { line } = record;
      warn({ type: "extraValues", line, record: index + 1, values: texts });
    }
    return {
      ...toValues(record, columns),
      /** Text at the end of the row, if #COLUMNTEXT says that it is there */
      comment: isComment ? texts.join(" ") : undefined,
    };
  });
  return { columns, rows };
}
