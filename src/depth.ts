import type { Values } from "./columns.js";
import type { CPT_COLUMNS } from "./spec/columns.js";

type CptValues = Values<(typeof CPT_COLUMNS)[number]["key"]>;

const RADIANS = Math.PI / 180;

/**
 * Inclination from the vertical in radians: the resultant if the file has it,
 * otherwise combined from two perpendicular components. A missing one counts
 * as 0.
 */
function getInclination(row: CptValues): number {
  if (row.inclinationResultant !== undefined) {
    return (row.inclinationResultant ?? 0) * RADIANS;
  }
  const pairs = [
    [row.inclinationNS, row.inclinationEW],
    [row.inclinationX, row.inclinationY],
  ];
  for (const [a, b] of pairs) {
    if (a !== undefined && b !== undefined) {
      const tan = (degrees: number | null) =>
        Math.tan((degrees ?? 0) * RADIANS);
      return Math.atan(Math.hypot(tan(a), tan(b)));
    }
  }
  return 0;
}

/**
 * Depth of each row: its own corrected depth if the file has that, otherwise
 * the penetration length corrected for inclination, as the sum of
 * cos(inclination) × the step in length. Null for a row without a length.
 */
export function calculateDepths(rows: Array<CptValues>): Array<number | null> {
  let depth = 0;
  let previousLength: number | null = null;

  return rows.map((row) => {
    if (row.depth !== undefined) {
      return row.depth;
    }
    const length = row.penetrationLength ?? null;
    if (length === null) {
      return null;
    }
    // The first row starts at its own length
    depth =
      previousLength === null
        ? length
        : depth +
          Math.cos(getInclination(row)) * Math.abs(length - previousLength);
    previousLength = length;
    return depth;
  });
}
