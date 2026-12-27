// -- Common header warnings --

interface MissingHeaderWarning {
  type: "missingHeader";
  header: "ZID" | "XYID";
  filename: string;
}

/** An item that the report type makes compulsory is missing */
interface MissingRequiredItemWarning {
  type: "missingRequiredItem";
  filename: string;
  /** Header name, e.g. "COMPANYID" */
  header: string;
  /** Which #MEASUREMENTTEXT or #MEASUREMENTVAR, and what it holds */
  id: number | undefined;
  description: string | undefined;
}

/** #LASTSCAN does not match the number of records in the data block */
interface ScanCountMismatchWarning {
  type: "scanCountMismatch";
  filename: string;
  declared: number;
  actual: number;
}

/** A #CHILD line that can't be read, and is left out of `children` */
interface InvalidChildWarning {
  type: "invalidChild";
  filename: string;
  /** What the line holds, e.g. "sapro.gef, 1.25" */
  value: string;
}

interface UnknownHeightSystemWarning {
  type: "unknownHeightSystem";
  filename: string;
  heightCode: string;
}

interface UnknownCoordinateSystemWarning {
  type: "unknownCoordinateSystem";
  filename: string;
  coordinateCode: string;
}

interface ZidWithoutHeightWarning {
  type: "zidWithoutHeight";
  filename: string;
}

interface MissingColumnInfoQuantityWarning {
  type: "missingColumnInfoQuantity";
  filename: string;
  count: number;
}

/** A column of the data block has no #COLUMNINFO line; it is named "column 3" */
interface MissingColumnInfoWarning {
  type: "missingColumnInfo";
  filename: string;
  columnNumber: number;
}

/** Columns share a name; the later ones get their number added: "qc (3)" */
interface DuplicateColumnNameWarning {
  type: "duplicateColumnName";
  filename: string;
  columnNumber: number;
  /** The new name */
  columnName: string;
}

/** The data block is binary, which is not supported: only the header is read */
interface BinaryDataNotSupportedWarning {
  type: "binaryDataNotSupported";
  filename: string;
}

// -- Data parsing warnings (CPT, BORE, DISS) --
// `line` is the line of the file, `record` counts within the data block

interface InvalidNumberWarning {
  type: "invalidNumber";
  line: number;
  record: number;
  column: string;
  rawValue: string;
}

interface MissingColumnTextHeaderWarning {
  type: "missingColumnTextHeader";
  line: number;
  record: number;
  textValue: string;
}

interface MissingColumnsWarning {
  type: "missingColumns";
  line: number;
  record: number;
  found: number;
  expected: number;
}

interface ExtraColumnsWarning {
  type: "extraColumns";
  line: number;
  record: number;
  found: number;
  expected: number;
  extraValues: Array<string>;
}

// -- BORE-specific --

interface InvalidDepthWarning {
  type: "invalidDepth";
  line: number;
  record: number;
  depthTop: number;
  depthBottom: number;
}

interface InvertedDepthWarning {
  type: "invertedDepth";
  line: number;
  record: number;
  depthTop: number;
  depthBottom: number;
}

/** A specimen has no top or bottom depth, which is then null */
interface MissingSpecimenDepthWarning {
  type: "missingSpecimenDepth";
  filename: string;
  specimenNumber: number;
  missing: Array<"depthTop" | "depthBottom">;
}

// -- CPT/DISS header warnings --

interface DuplicateQuantityWarning {
  type: "duplicateQuantity";
  filename: string;
  quantityNumber: number;
  quantityName: string;
  columns: Array<number>;
}

interface MissingRequiredColumnWarning {
  type: "missingRequiredColumn";
  filename: string;
  quantityNumber: number;
  quantityName: string;
}

interface ColumnMinMaxExceededWarning {
  type: "columnMinMaxExceeded";
  filename: string;
  columnNumber: number;
  columnName: string;
  actualMin: number;
  actualMax: number;
  declaredMin: number;
  declaredMax: number;
}

export type GefWarning =
  | MissingHeaderWarning
  | MissingRequiredItemWarning
  | ScanCountMismatchWarning
  | InvalidChildWarning
  | UnknownHeightSystemWarning
  | UnknownCoordinateSystemWarning
  | ZidWithoutHeightWarning
  | MissingColumnInfoQuantityWarning
  | MissingColumnInfoWarning
  | DuplicateColumnNameWarning
  | BinaryDataNotSupportedWarning
  | InvalidNumberWarning
  | MissingColumnTextHeaderWarning
  | MissingColumnsWarning
  | ExtraColumnsWarning
  | InvalidDepthWarning
  | InvertedDepthWarning
  | MissingSpecimenDepthWarning
  | DuplicateQuantityWarning
  | MissingRequiredColumnWarning
  | ColumnMinMaxExceededWarning;
