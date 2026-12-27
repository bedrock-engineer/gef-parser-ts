import { getReport, type GefSource } from "./common.js";
import { isFilledIn, toNumber, type GefHeader } from "./header.js";
import {
  REQUIRED_COLUMNS,
  REQUIRED_ITEMS,
  type RequiredCondition,
} from "./spec/required.js";
import type { GefType } from "./spec/types.js";

/** Whether a file meets the conditions in the tables of compulsory items */
const CONDITIONS: Record<RequiredCondition, (header: GefHeader) => boolean> = {
  localCoordinateSystem: ({ XYID }) => XYID?.code === "00000",
  localHeightSystem: ({ ZID }) => ZID?.code === "00000",
  fromVersion1_1: (header) => {
    const { major = 0, minor = 0 } = getReport(header)?.version ?? {};
    return major > 1 || (major === 1 && minor >= 1);
  },
  inclinationXY: ({ COLUMNINFO }) =>
    COLUMNINFO.some(({ quantity }) => quantity === 21 || quantity === 22),
  nen5104: ({ MEASUREMENTCODE }) =>
    /NEN\s*5104/i.test(MEASUREMENTCODE?.code ?? ""),
};

/**
 * Warn about each compulsory item of the report type that is missing. A line
 * that is there but can't be read has a warning of its own already.
 */
export function checkRequiredItems(
  type: GefType,
  { raw, warn }: GefSource,
): void {
  const present = new Set(
    raw.lines
      .filter(isFilledIn)
      .flatMap(({ name, fields }) => [
        name,
        `${name} ${toNumber(fields[0]) ?? ""}`,
      ]),
  );
  for (const { header, id, description, when } of REQUIRED_ITEMS[type]) {
    const name = id === undefined ? header : `${header} ${id}`;
    if (!present.has(name) && (!when || CONDITIONS[when](raw.header))) {
      warn({ type: "missingRequiredItem", header, id, description });
    }
  }
}

export function checkColumns(type: GefType, { raw, warn }: GefSource): void {
  const { records, header } = raw;

  const quantities = new Map<number, Array<number>>();
  // Columns without a line have a warning already
  for (const { number, quantity } of header.COLUMNINFO) {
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

  for (const { quantity, alternatives, description } of REQUIRED_COLUMNS[
    type
  ]) {
    const isPresent = [quantity, ...(alternatives ?? [])].some((option) =>
      quantities.has(option),
    );
    if (!isPresent) {
      warn({ type: "missingRequiredColumn", quantity, description });
    }
  }

  for (const { number, min, max } of header.COLUMNMINMAX) {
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
