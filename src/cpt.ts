import { readRows, type Column, type Values } from "./columns.js";
import { readBase, type GefBase, type GefSource } from "./common.js";
import { calculateDepths } from "./depth.js";
import type { FileReference, GefHeader, MeasurementVar } from "./header.js";
import {
  nameMeasurements,
  nameTexts,
  selectTexts,
  type CommentedText,
  type Measurement,
  type TextItem,
} from "./items.js";
import { CPT_COLUMNS } from "./spec/columns.js";
import {
  CPT_COLUMN_FORMULA_IDS,
  CPT_MEASUREMENTS,
  CPT_REMARK_IDS,
  CPT_TEXTS,
} from "./spec/cpt-items.js";
import type { ItemDialect, ItemSpec } from "./spec/types.js";
import { parseSoilDescription, type SoilCode } from "./soil/codes.js";
import { describeSoilCode } from "./soil/decode.js";

export type CptColumnKey = (typeof CPT_COLUMNS)[number]["key"];
export type CptMeasurementKey = (typeof CPT_MEASUREMENTS)[number]["key"];
export type CptTextKey = (typeof CPT_TEXTS)[number]["key"];

/** Which additions to the spec a file uses; "dutch" is BRO, VOTB and klasse 1 */
export type CptDialect = "standard" | "dutch" | "belgian";

export type CptRow = Values<CptColumnKey> & {
  /** Depth in m below the level of `elevation`, corrected for inclination */
  depth: number | null;
  /** Height in m in the system of `elevation`: its height minus the depth */
  elevation: number | null;
  /** Text at the end of the row */
  comment: string | undefined;
};

/** Soil that was removed before the test */
export interface PreExcavationLayer {
  depthTop: number;
  depthBottom: number;
  /** As in the file */
  description: string;
  /** NEN 5104 code derived from the description, "NBE" if none is recognised */
  soilCode: string;
  soil: SoilCode;
  /** The code in words: "Klei, zwak siltig" */
  soilText: string;
}

/** A CPT measurement, with the additions to the spec that it is from */
export interface CptMeasurement extends Measurement<CptMeasurementKey> {
  dialect: ItemDialect;
}

/** A CPT text, with the additions to the spec that it is from */
export interface CptTextItem extends TextItem<CptTextKey> {
  dialect: ItemDialect;
}

/** The header items that CPTs and dissipation tests share */
export interface CptItems {
  measurements: Partial<
    Record<CptMeasurementKey, Measurement<CptMeasurementKey>>
  >;
  texts: Partial<Record<CptTextKey, TextItem<CptTextKey>>>;
  remarks: Array<string>;
  /**
   * How columns were calculated. The comment may say which column: "calculation
   * formula for column 7".
   */
  columnFormulas: Array<CommentedText>;
  userDefined: Array<CommentedText>;
}

export interface GefCpt
  extends GefBase, Omit<CptItems, "measurements" | "texts"> {
  type: "CPT";
  dialect: CptDialect;
  measurements: Partial<Record<CptMeasurementKey, CptMeasurement>>;
  texts: Partial<Record<CptTextKey, CptTextItem>>;
  columns: Array<Column<CptColumnKey>>;
  rows: Array<CptRow>;
  preExcavationLayers: Array<PreExcavationLayer>;
  /** Files that belong to this one, such as dissipation tests */
  children: Array<FileReference>;
}

const DIALECTS: Record<CptDialect, ReadonlyArray<ItemDialect>> = {
  standard: ["standard"],
  dutch: ["standard", "bro", "votb", "klasse1"],
  belgian: ["standard", "dov"],
};

/**
 * Goes by the numbers in the file, not the declared version: BRO fields belong
 * to GEF-CPT-Report 1.1.3, but plenty of files with BRO fields declare 1.1.2.
 *
 * A file has Dutch or Belgian fields, never both. So although #MEASUREMENTVAR
 * 130 is in the tables of both, any other Dutch field settles that it is the
 * Dutch one.
 */
// Belgian Lambert 72 and the two codes of Ostend height
const isInBelgium = ({ XYID, ZID }: GefHeader) =>
  XYID?.code === "32000" || ZID?.code === "32000" || ZID?.code === "32001";

function detectDialect(header: GefHeader): CptDialect {
  const { MEASUREMENTVAR, MEASUREMENTTEXT } = header;
  const variables = new Set(MEASUREMENTVAR.map(({ id }) => id));
  const texts = new Set(MEASUREMENTTEXT.map(({ id }) => id));
  const used = new Set<ItemDialect>(
    [
      ...CPT_MEASUREMENTS.filter(({ id }) => id !== 130 && variables.has(id)),
      ...CPT_TEXTS.filter(({ id }) => texts.has(id)),
    ].map(({ dialect }) => dialect),
  );
  if (used.has("bro") || used.has("votb") || used.has("klasse1")) {
    return "dutch";
  }
  // Dutch files also use DOV numbers for their own texts, such as 130 for the
  // cone area, so these only count in a file that is in Belgium
  const isDov = used.has("dov") || variables.has(130);
  return isDov && isInBelgium(header) ? "belgian" : "standard";
}

export function readCptItems(
  { MEASUREMENTVAR, MEASUREMENTTEXT }: GefHeader,
  dialect: CptDialect,
): CptItems {
  const isUsed = (item: { dialect: ItemDialect }) =>
    DIALECTS[dialect].includes(item.dialect);
  const texts = CPT_TEXTS.filter(isUsed);
  const known = new Set<number>([
    ...texts.map(({ id }) => id),
    ...CPT_REMARK_IDS,
    ...CPT_COLUMN_FORMULA_IDS,
  ]);
  return {
    measurements: nameMeasurements(
      MEASUREMENTVAR,
      CPT_MEASUREMENTS.filter(isUsed),
    ),
    texts: nameTexts(MEASUREMENTTEXT, texts),
    remarks: selectTexts(MEASUREMENTTEXT, (id) =>
      CPT_REMARK_IDS.includes(id),
    ).map(({ value }) => value),
    columnFormulas: selectTexts(MEASUREMENTTEXT, (id) =>
      CPT_COLUMN_FORMULA_IDS.includes(id),
    ),
    userDefined: selectTexts(MEASUREMENTTEXT, (id) => !known.has(id)),
  };
}

/**
 * Each item with the dialect of its spec entry. Only for CPTs: dissipation
 * tests use the standard items alone.
 */
function withDialects<Key extends string, Item extends { key: Key }>(
  items: Partial<Record<Key, Item>>,
  specs: ReadonlyArray<ItemSpec>,
): Partial<Record<Key, Item & { dialect: ItemDialect }>> {
  const result: Partial<Record<Key, Item & { dialect: ItemDialect }>> = {};
  for (const item of Object.values<Item | undefined>(items)) {
    if (item) {
      // Every CPT spec entry has a dialect
      const spec = specs.find(({ key }) => key === item.key);
      result[item.key] = { ...item, dialect: spec?.dialect ?? "standard" };
    }
  }
  return result;
}

/** Each #SPECIMENVAR gives the bottom of a layer, from the surface down */
function readPreExcavationLayers(
  specimens: Array<MeasurementVar>,
): Array<PreExcavationLayer> {
  let depthTop = 0;
  return [...specimens]
    .sort((a, b) => a.id - b.id)
    .flatMap(({ value: depthBottom, comment: description = "" }) => {
      if (depthBottom === undefined) {
        return [];
      }
      const soil = parseSoilDescription(description);
      const layer = {
        depthTop,
        depthBottom,
        description,
        soilCode: soil.lithology,
        soil,
        soilText: describeSoilCode(soil),
      };
      depthTop = depthBottom;
      return [layer];
    });
}

/**
 * Lengths and depths must be positive (GEF-CPT-Report 1.1.2, par. 3.5.1), but some
 * files have them negative
 */
function makePositive(
  { raw, warn }: GefSource,
  columns: Array<Column<CptColumnKey>>,
  rows: Array<Values<CptColumnKey>>,
): void {
  for (const { key, number } of columns) {
    if (key !== "penetrationLength" && key !== "depth") {
      continue;
    }
    rows.forEach((row, index) => {
      const value = row[key] ?? 0;
      if (value < 0) {
        row[key] = -value;
        const line = raw.records[index]?.line ?? 0;
        warn({ type: "negativeLength", line, column: number, count: 1 });
      }
    });
  }
}

export function parseCpt(source: GefSource): Omit<GefCpt, "warnings" | "raw"> {
  const { header } = source.raw;
  const base = readBase(source);
  const dialect = detectDialect(header);
  const surface = base.elevation?.height;

  const { columns, rows } = readRows(source, CPT_COLUMNS);
  makePositive(source, columns, rows);
  const depths = calculateDepths(rows);
  const items = readCptItems(header, dialect);

  return {
    type: "CPT",
    ...base,
    dialect,
    ...items,
    measurements: withDialects(items.measurements, CPT_MEASUREMENTS),
    texts: withDialects(items.texts, CPT_TEXTS),
    preExcavationLayers: readPreExcavationLayers(header.SPECIMENVAR),
    children: header.CHILD,
    columns,
    rows: rows.map((row, index) => {
      const depth = depths[index] ?? null;
      return {
        ...row,
        depth,
        elevation:
          surface === undefined || depth === null ? null : surface - depth,
      };
    }),
  };
}
