import { readRows, type Column, type Values } from "./columns.js";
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

export function parseDiss(
  source: GefSource,
): Omit<GefDiss, "warnings" | "raw"> {
  const { header } = source.raw;
  return {
    type: "DISS",
    ...readBase(source),
    // The Dutch and Belgian additions are for CPTs only
    ...readCptItems(header, "standard"),
    parent: header.PARENT,
    ...readRows(source, DISS_COLUMNS),
  };
}
