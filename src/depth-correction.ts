import type { ColumnInfo, ZID, MeasurementVar } from "./gef-schemas.js";
import { getMeasurementVarValue } from "./gef-common.js";
import { findColumnByQuantity } from "./gef-cpt.js";

/**
 * GEF Quantity Numbers for depth-related columns
 */
const QUANTITY_NUMBERS = {
  PENETRATION_LENGTH: 1,
  INCLINATION_RESULTANT: 8,
  INCLINATION_NS: 9,
  INCLINATION_EW: 10,
  CORRECTED_DEPTH: 11,
  INCLINATION_X: 21,
  INCLINATION_Y: 22,
} as const;

const PRE_EXCAVATED_DEPTH_MEASUREMNTVAR_ID = 13;

/**
 * How to read a row's inclination from the vertical, in degrees: the resultant
 * if the file has it, otherwise combined from a pair of perpendicular
 * components (N-S and E-W, or X and Y). Null when the file has neither.
 */
function getInclinationReader(
  columnInfo: Array<ColumnInfo>,
): ((row: Record<string, number>) => number) | null {
  const resultant = findColumnByQuantity(
    columnInfo,
    QUANTITY_NUMBERS.INCLINATION_RESULTANT,
  );
  if (resultant) {
    return (row) => row[resultant.name] ?? 0;
  }

  const pairs = [
    [QUANTITY_NUMBERS.INCLINATION_NS, QUANTITY_NUMBERS.INCLINATION_EW],
    [QUANTITY_NUMBERS.INCLINATION_X, QUANTITY_NUMBERS.INCLINATION_Y],
  ] as const;
  for (const [a, b] of pairs) {
    const colA = findColumnByQuantity(columnInfo, a);
    const colB = findColumnByQuantity(columnInfo, b);
    if (colA && colB) {
      const tan = (degrees: number) => Math.tan((degrees * Math.PI) / 180);
      return (row) =>
        (Math.atan(
          Math.hypot(tan(row[colA.name] ?? 0), tan(row[colB.name] ?? 0)),
        ) *
          180) /
        Math.PI;
    }
  }

  return null;
}

/**
 * Calculate true depth (corrected for inclination) from penetration length
 *
 * Based on pygef implementation:
 * - If depth column (quantity 11) exists, use it directly
 * - If inclination exists, calculate: depth = cumsum(cos(inclination) * delta_penetration)
 * - Otherwise, depth = penetration length (no correction)
 *
 * A row without a value for its depth or length gets no trueDepth.
 */
function calculateTrueDepth(
  data: Array<Record<string, number>>,
  columnInfo: Array<ColumnInfo>,
): Array<Record<string, number>> {
  // Check if corrected depth already exists (quantity 11)
  const correctedDepthCol = findColumnByQuantity(
    columnInfo,
    QUANTITY_NUMBERS.CORRECTED_DEPTH,
  );

  if (correctedDepthCol) {
    // Already have corrected depth, add as 'trueDepth' alias
    return data.map((row) => withDepthFrom(row, correctedDepthCol.name));
  }

  // Find penetration length and inclination columns
  const penetrationCol = findColumnByQuantity(
    columnInfo,
    QUANTITY_NUMBERS.PENETRATION_LENGTH,
  );
  const readInclination = getInclinationReader(columnInfo);

  if (!penetrationCol) {
    // No penetration length, can't calculate
    return data;
  }

  const penetrationKey = penetrationCol.name;

  if (!readInclination) {
    // No inclination data, true depth = penetration length
    return data.map((row) => withDepthFrom(row, penetrationKey));
  }

  // Calculate corrected depth using inclination
  // depth_i = sum(cos(inclination_j) * (penetration_j - penetration_{j-1}))
  let cumulativeDepth = 0;
  // Of the last row that has a length
  let previousPenetration: number | null = null;

  return data.map((row) => {
    const penetration = row[penetrationKey] ?? null;
    if (penetration === null) {
      return row;
    }

    if (previousPenetration === null) {
      // First length: depth = penetration length
      cumulativeDepth = Math.abs(penetration);
    } else {
      // Convert degrees to radians and apply cosine correction
      const correctionFactor = Math.cos((readInclination(row) * Math.PI) / 180);
      cumulativeDepth +=
        correctionFactor * Math.abs(penetration - previousPenetration);
    }
    previousPenetration = penetration;

    return { ...row, trueDepth: cumulativeDepth };
  });
}

/** The row with a column as its trueDepth, if it has a value for that column */
function withDepthFrom(
  row: Record<string, number>,
  column: string,
): Record<string, number> {
  const depth = row[column] ?? null;
  return depth === null ? row : { ...row, trueDepth: Math.abs(depth) };
}

/**
 * Calculate elevation (height relative to datum, e.g., NAP) from true depth
 *
 * Formula: elevation = ZID.height - trueDepth
 *
 * Where:
 * - ZID.height = elevation of the reference level (e.g., ground level at +5.0m NAP)
 * - trueDepth = inclination-corrected depth
 */
function calculateElevation(
  data: Array<Record<string, number>>,
  zid: ZID | undefined,
): Array<Record<string, number>> {
  const referenceHeight = zid?.height;
  if (referenceHeight === undefined) {
    // No height reference, can't calculate elevation
    return data;
  }

  return data.map((row) => {
    const trueDepth = row.trueDepth;
    if (trueDepth === undefined) {
      return row;
    }

    return {
      ...row,
      elevation: referenceHeight - trueDepth,
    };
  });
}

export type CptRow = Record<
  string,
  number | boolean | string | null | undefined
> & {
  preExcavatedDepth: number;
  isVoid?: boolean;
  comment?: string;
};

/**
 * Add computed depth columns to GEF data
 *
 * Adds:
 * - trueDepth: Inclination-corrected depth (positive, increasing down)
 * - elevation: Height relative to datum like NAP (can be negative)
 *
 * Handles pre-excavated depth (MEASUREMENTVAR 13) which indicates
 * soil was removed before testing, so first measurements start at that depth.
 */
export function addComputedDepthColumns(
  data: Array<Record<string, number>>,
  columnInfo: Array<ColumnInfo>,
  zid: ZID | undefined,
  measurementVars: Array<MeasurementVar> | undefined,
): Array<CptRow> {
  const preExcavatedDepth = measurementVars
    ? (getMeasurementVarValue(
        measurementVars,
        PRE_EXCAVATED_DEPTH_MEASUREMNTVAR_ID,
      ) ?? 0)
    : 0;

  // First calculate true depth
  let result = calculateTrueDepth(data, columnInfo);

  // Then calculate elevation if ZID is available
  // Pre-excavated depth doesn't affect elevation calculation since
  // the penetration length is still measured from the reference level
  result = calculateElevation(result, zid);

  // Mark rows in pre-excavation zone as void
  if (preExcavatedDepth > 0) {
    const penetrationCol = findColumnByQuantity(
      columnInfo,
      QUANTITY_NUMBERS.PENETRATION_LENGTH,
    );
    const penetrationKey = penetrationCol?.name;

    const resultWithVoid: Array<CptRow> = result.map((row) => {
      const penetration = penetrationKey ? (row[penetrationKey] ?? 0) : 0;
      // Per GEF spec section 3.6.2, data in pre-excavation zone should be treated as void
      const isVoid = penetration < preExcavatedDepth;

      return {
        ...row,
        preExcavatedDepth,
        isVoid,
      };
    });
    return resultWithVoid;
  }

  // Add preExcavatedDepth to all rows even if it's 0
  return result.map((row) => ({
    ...row,
    preExcavatedDepth,
  }));
}
