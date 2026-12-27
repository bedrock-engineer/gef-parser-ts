/**
 * What can be wrong with a file. `line` is a line of the file and `column` a
 * column number, both from 1. A warning with a `count` is about the first of
 * that many: per column, or else of the file.
 */
export type WarningDetails =
  // -- Header --
  /** A header line that can't be read, and is left out */
  | {
      type: "invalidHeader";
      /** Name of the header line, if it can be recognised */
      header: string | undefined;
      line: number;
      value: string;
      reason: string;
    }
  /** There is no #EOH, so the data block can't be found: there are no rows */
  | { type: "missingEndOfHeader" }
  /** #REPORTCODE, or else #PROCEDURECODE, names no known type; read as CPT */
  | { type: "unknownReportType"; value: string | undefined }
  /** An item that the report type makes compulsory is missing */
  | {
      type: "missingRequiredItem";
      header: string;
      /** Which #MEASUREMENTTEXT or #MEASUREMENTVAR, and what it holds */
      id: number | undefined;
      description: string | undefined;
    }
  | { type: "unknownCoordinateSystem"; code: string }
  | { type: "unknownHeightSystem"; code: string }
  // -- Columns --
  /** A column of the data block has no #COLUMNINFO line */
  | { type: "missingColumnInfo"; column: number }
  /** A #COLUMNINFO line doesn't say which quantity the column holds */
  | { type: "missingQuantity"; column: number }
  | {
      type: "missingRequiredColumn";
      quantity: number;
      description: string;
    }
  /** Several columns hold the same quantity; the first one gets its name */
  | { type: "duplicateQuantity"; quantity: number; columns: Array<number> }
  | {
      type: "columnMinMaxExceeded";
      column: number;
      actual: [min: number, max: number];
      declared: [min: number, max: number];
    }
  // -- Data block --
  /** The data block is binary: only the header is read */
  | { type: "binaryDataNotSupported" }
  /** The declared separator is not in the data block, so it can't be split */
  | {
      type: "separatorNotFound";
      header: "COLUMNSEPARATOR" | "RECORDSEPARATOR";
      separator: string;
    }
  /** #LASTSCAN does not match the number of records */
  | { type: "scanCountMismatch"; declared: number; actual: number }
  | {
      type: "invalidNumber";
      line: number;
      column: number;
      value: string;
      count: number;
    }
  /** A record has fewer values than there are columns */
  | {
      type: "missingValues";
      line: number;
      found: number;
      expected: number;
      count: number;
    }
  /** Values after the columns, while #COLUMNTEXT doesn't announce text */
  | {
      type: "extraValues";
      line: number;
      values: Array<string>;
      count: number;
    }
  // -- CPT --
  /** A negative length or depth, which is made positive */
  | { type: "negativeLength"; line: number; column: number; count: number }
  // -- BORE --
  /** A layer without a readable top or bottom, or with its bottom above its top */
  | {
      type: "invalidLayer";
      line: number;
      depthTop: number | null;
      depthBottom: number | null;
      count: number;
    }
  | {
      type: "missingSpecimenDepth";
      specimen: number;
      missing: Array<"depthTop" | "depthBottom">;
    };

export type GefWarning = WarningDetails & {
  /** The warning as an English sentence */
  message: string;
};

function describe(warning: WarningDetails): string {
  switch (warning.type) {
    case "invalidHeader": {
      const name = warning.header ? `#${warning.header}` : "Header line";
      return `${name} on line ${warning.line} is ignored: ${warning.reason} ("${warning.value}")`;
    }
    case "missingEndOfHeader": {
      return "The header has no #EOH, so there is no data";
    }
    case "unknownReportType": {
      return warning.value
        ? `Unknown report type "${warning.value}", read as a CPT`
        : "The file has no report type, read as a CPT";
    }
    case "missingRequiredItem": {
      const { header, id, description } = warning;
      return id === undefined
        ? `#${header} is missing`
        : `#${header} ${id} is missing: ${description ?? ""}`;
    }
    case "unknownCoordinateSystem": {
      return `Unknown coordinate system "${warning.code}"`;
    }
    case "unknownHeightSystem": {
      return `Unknown height system "${warning.code}"`;
    }
    case "missingColumnInfo": {
      return `Column ${warning.column} has no #COLUMNINFO`;
    }
    case "missingQuantity": {
      return `#COLUMNINFO doesn't say which quantity column ${warning.column} holds`;
    }
    case "missingRequiredColumn": {
      return `There is no column for quantity ${warning.quantity}: ${warning.description}`;
    }
    case "duplicateQuantity": {
      return `Columns ${warning.columns.join(", ")} all hold quantity ${warning.quantity}`;
    }
    case "columnMinMaxExceeded": {
      const { column, actual, declared } = warning;
      return `Column ${column} runs from ${actual.join(" to ")}, outside the declared ${declared.join(" to ")}`;
    }
    case "binaryDataNotSupported": {
      return "Binary data is not supported, only the header is read";
    }
    case "separatorNotFound": {
      return `The separator "${warning.separator}" of #${warning.header} is not in the data`;
    }
    case "scanCountMismatch": {
      return `#LASTSCAN says ${warning.declared} records, but there are ${warning.actual}`;
    }
    case "invalidNumber": {
      return `"${warning.value}" in column ${warning.column} on line ${warning.line} is not a number`;
    }
    case "missingValues": {
      return `Line ${warning.line} has ${warning.found} values instead of ${warning.expected}`;
    }
    case "extraValues": {
      return `Line ${warning.line} has values after the last column: ${warning.values.join(", ")}`;
    }
    case "negativeLength": {
      return `Column ${warning.column} has a negative length on line ${warning.line}, made positive`;
    }
    case "invalidLayer": {
      const { line, depthTop, depthBottom } = warning;
      return `The layer on line ${line} is left out: it runs from ${depthTop ?? "unknown"} to ${depthBottom ?? "unknown"}`;
    }
    case "missingSpecimenDepth": {
      return `Specimen ${warning.specimen} has no ${warning.missing.join(" and ")}`;
    }
  }
}

export function toWarning(details: WarningDetails): GefWarning {
  const others = "count" in details ? details.count - 1 : 0;
  const message = describe(details);
  return {
    ...details,
    message: others > 0 ? `${message} (and ${others} more)` : message,
  };
}
