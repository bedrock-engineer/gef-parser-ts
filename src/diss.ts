import {
  checkColumns,
  checkExtraValues,
  getComment,
  nameColumns,
  toValues,
  type Column,
  type RequiredColumn,
  type Values,
} from "./columns.js";
import { readBase, type GefBase, type GefSource } from "./common.js";
import { readCptItems, type CptItems } from "./cpt.js";
import type { FileReference } from "./header.js";
import { DISS_COLUMNS } from "./spec/columns.js";

export type DissColumnKey = (typeof DISS_COLUMNS)[number]["key"];

export type DissRow = Values<DissColumnKey> & {
  /** Text at the end of the row */
  comment: string | undefined;
};

export interface GefDiss extends GefBase, CptItems {
  type: "DISS";
  columns: Array<Column<DissColumnKey>>;
  rows: Array<DissRow>;
  /** The CPT that the test belongs to, and the penetration length it is at */
  parent: FileReference | undefined;
}

// Files from the BRO give the time as 12 instead of 21, and one of the three
// pore pressures is enough
const REQUIRED_COLUMNS: ReadonlyArray<RequiredColumn> = [
  {
    quantities: [21, 12],
    description: "Time since start of dissipation test",
  },
  { quantities: [2], description: "Cone resistance" },
  { quantities: [6, 5, 7], description: "Pore pressure (u1, u2 or u3)" },
];

export function parseDiss(
  source: GefSource,
): Omit<GefDiss, "warnings" | "raw"> {
  const { raw, warn } = source;
  const { header, records } = raw;

  const columns = nameColumns(raw.columns, DISS_COLUMNS);
  checkColumns(raw.columns, records, header, REQUIRED_COLUMNS, warn);
  checkExtraValues(records, header, warn);

  return {
    type: "DISS",
    ...readBase(source),
    // The Dutch and Belgian additions are for CPTs only
    ...readCptItems(header, "standard"),
    parent: header.PARENT,
    columns,
    rows: records.map((record) => ({
      ...toValues(record, columns),
      comment: getComment(record, header),
    })),
  };
}
