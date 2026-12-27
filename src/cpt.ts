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
import type { ItemDialect } from "./spec/types.js";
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

/** The header items that CPTs and dissipation tests share */
export interface CptItems {
  measurements: Partial<Record<CptMeasurementKey, Measurement>>;
  texts: Partial<Record<CptTextKey, TextItem>>;
  remarks: Array<string>;
  /**
   * How columns were calculated. The comment may say which column: "calculation
   * formula for column 7".
   */
  columnFormulas: Array<CommentedText>;
  userDefined: Array<CommentedText>;
}

export interface GefCpt extends GefBase, CptItems {
  type: "CPT";
  dialect: CptDialect;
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
function detectDialect(header: GefHeader): CptDialect {
  const usesOneOf = (dialects: ReadonlyArray<ItemDialect>) => {
    const isUsed = (
      specs: ReadonlyArray<{ id: number; dialect: ItemDialect }>,
      items: Array<{ id: number }>,
    ) =>
      specs.some(
        ({ id, dialect }) =>
          dialects.includes(dialect) && items.some((item) => item.id === id),
      );
    return (
      isUsed(
        CPT_MEASUREMENTS.filter(
          ({ id, dialect }) => !(id === 130 && dialect === "bro"),
        ),
        header.MEASUREMENTVAR,
      ) || isUsed(CPT_TEXTS, header.MEASUREMENTTEXT)
    );
  };
  if (usesOneOf(["bro", "votb", "klasse1"])) {
    return "dutch";
  }
  return usesOneOf(["dov"]) ? "belgian" : "standard";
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

const REQUIRED_COLUMNS: ReadonlyArray<RequiredColumn> = [
  { quantities: [1], description: "Penetration length" },
  { quantities: [2], description: "Cone resistance" },
];

/** Some files wrongly give lengths and depths as negative numbers */
const absolute = (value: number | null | undefined) =>
  typeof value === "number" ? Math.abs(value) : value;

export function parseCpt(source: GefSource): Omit<GefCpt, "warnings" | "raw"> {
  const { raw, warn } = source;
  const { header, records } = raw;
  const base = readBase(source);
  const dialect = detectDialect(header);

  const columns = nameColumns(raw.columns, CPT_COLUMNS);
  checkColumns(raw.columns, records, header, REQUIRED_COLUMNS, warn);
  checkExtraValues(records, header, warn);

  const values = records.map((record) => {
    const row = toValues(record, columns);
    for (const key of ["penetrationLength", "depth"] as const) {
      if (row[key] !== undefined) {
        row[key] = absolute(row[key]);
      }
    }
    return row;
  });
  const depths = calculateDepths(values);
  const surface = base.elevation?.height;

  return {
    type: "CPT",
    ...base,
    dialect,
    ...readCptItems(header, dialect),
    preExcavationLayers: readPreExcavationLayers(header.SPECIMENVAR),
    children: header.CHILD,
    columns,
    rows: values.map((row, index) => {
      const depth = depths[index] ?? null;
      return {
        ...row,
        depth,
        elevation:
          surface === undefined || depth === null ? null : surface - depth,
        comment: getComment(records[index], header),
      };
    }),
  };
}
