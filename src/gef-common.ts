import z from "zod";
import { convertToWGS84, type WGS84Coords } from "./coordinates.js";
import {
  checkSpecimenDepths,
  parseGefBoreData,
  processBoreMetadata,
  type GefBoreData,
} from "./gef-bore.js";
import {
  generateCptWarnings,
  parseGefCptData,
  processCptMetadata,
  type GefCptData,
} from "./gef-cpt.js";
import {
  generateDissWarnings,
  parseGefDissData,
  processDissMetadata,
  type GefDissData,
} from "./gef-diss.js";
import { formatGefDate, formatGefTime } from "./gef-metadata-processed.js";
import { descriptionToKey } from "./gef-measurement-mappings.js";
import {
  COORDINATE_SYSTEMS,
  HEIGHT_SYSTEMS,
  getReportCode,
  isValidChild,
  normalizeSystemCode,
  type ColumnInfo,
  type GefBoreHeaders,
  type GefCptHeaders,
  type GefDissHeaders,
  type MeasurementText,
} from "./gef-schemas.js";
import type { PreExcavationLayer, GefExtension } from "./gef-cpt.js";
import type { Child } from "./gef-schemas.js";
import type { BoreSpecimen } from "./gef-bore.js";
import type { Parent } from "./gef-schemas.js";
import { checkRequiredItems } from "./gef-required.js";
import type { GefWarning } from "./gef-warnings.js";
import initGefFileToMap, { parse_gef_wasm } from "./wasm/gef_file_to_map.js";

export type GEFHeadersMap = Map<string, Array<Array<string>>>;

export type GefFileType = "CPT" | "BORE" | "DISS";

export type GefData = GefCptData | GefBoreData | GefDissData;

export interface ProcessedItemMetadata {
  id: number;
  category: string;
  description: string;
  descriptionNl?: string;
  required?: boolean;
}

export interface ProcessedMeasurement {
  value: number;
  unit: string;
  metadata: ProcessedItemMetadata;
}

export interface ProcessedText {
  value: string;
  decoded?: string; // Decoded/formatted version (e.g., "Pulsboring (PUL)")
  metadata: ProcessedItemMetadata;
}

/** A #MEASUREMENTTEXT that needs its comment to be understood */
export interface CommentedText {
  id: number;
  value: string;
  /** What the file itself says it is, e.g. "Depth scan step" */
  comment: string | undefined;
}

/** The texts that have a value and an id that `matches`, by id */
export function selectTexts(
  texts: Array<MeasurementText> = [],
  matches: (id: number) => boolean,
): Array<CommentedText> {
  return texts
    .filter(({ id, value }) => matches(id) && value !== "" && value !== "-")
    .sort((a, b) => a.id - b.id)
    .map(({ id, value, comment }) => ({ id, value, comment }));
}

/**
 * Value of a text that may hold one of `codes`. After a code all is comment,
 * even if that has commas itself: "MMET, hoogte, bepaling".
 */
export function getTextValue(
  { text, value }: MeasurementText,
  codes: ReadonlyArray<{ code: string }> | null | undefined,
): string {
  const isCode = codes?.some(
    ({ code }) => code.toUpperCase() === text.toUpperCase(),
  );
  return isCode ? text : value;
}

export interface ProcessedLocation {
  wgs84: WGS84Coords | null;
  wgs84Error: string | null;
  coordinateSystem: {
    code: string;
    name: string;
    nameEn: string;
    epsg: string | null;
  } | null;
  originalX: number | undefined;
  originalY: number | undefined;
  xUncertainty: number | undefined;
  yUncertainty: number | undefined;
}

export interface ProcessedElevation {
  /**
   * Description of the file's own reference level when the height system is
   * the local reference system (00000), e.g. "Site datum +5.00m above MSL".
   * From #MEASUREMENTTEXT 8.
   */
  localReference: string | undefined;
  /** Null when the #ZID code is not a known height system */
  heightSystem: {
    code: string;
    /** Short datum label such as "NAP"; null for the local reference system */
    abbreviation: string | null;
    name: string;
    nameEn: string;
    epsg: string | null;
  } | null;
  surfaceElevation: number | undefined;
  uncertainty: number | undefined;
}

export interface ProcessedCompany {
  name: string;
  /** Identifies the company in its country, e.g. a VAT number */
  number: string | undefined;
  countryCode: string | undefined;
}

export interface ProcessedMetadataBase {
  filename: string;
  fileType: GefFileType;
  projectId: string | undefined;
  /** #PROJECTNAME; some files give the name in a #MEASUREMENTTEXT instead */
  projectName: string | undefined;
  testId: string | undefined;
  company: ProcessedCompany | null;
  startDate: string | undefined;
  startTime: string | undefined;
  location: ProcessedLocation | null;
  elevation: ProcessedElevation | null;
  // File metadata
  gefVersion: string | undefined;
  reportCode: string | undefined;
  measurementCode: string | undefined;
  fileDate: string | undefined;
  fileOwner: string | undefined;
  operatingSystem: string | undefined;
  comments: Array<string>;
  measurements: Record<string, ProcessedMeasurement>;
  texts: Record<string, ProcessedText>;
  /** Texts with a number that is reserved or free to use in the spec */
  userDefined: Array<CommentedText>;
}

/** The texts of a CPT or dissipation test, which use the same numbers */
export interface ProcessedCptTexts {
  texts: Record<string, ProcessedText>;
  /** #MEASUREMENTTEXT 22 and 23 */
  remarks: Array<string>;
  /**
   * How columns were calculated: #MEASUREMENTTEXT 30-35. The comment may say
   * which column: "calculation formula for column 7".
   */
  columnFormulas: Array<CommentedText>;
  userDefined: Array<CommentedText>;
}

export interface ProcessedColumn {
  columnName: string;
  unit: string;
  quantityNumber: number;
  description: string;
  descriptionNl: string;
}

export interface ProcessedCptMetadata
  extends ProcessedMetadataBase, ProcessedCptTexts {
  fileType: "CPT";
  extension: GefExtension;
  columns: Record<string, ProcessedColumn>;
  preExcavationLayers: Array<PreExcavationLayer>;
  children: Array<Child>;
}

export interface ProcessedBoreMetadata extends ProcessedMetadataBase {
  fileType: "BORE";
  specimens: Array<BoreSpecimen>;
  children: Array<Child>;
}

export interface ProcessedDissMetadata
  extends ProcessedMetadataBase, ProcessedCptTexts {
  fileType: "DISS";
  columns: Record<string, ProcessedColumn>;
  parent: Parent | undefined;
}

export type ProcessedMetadata =
  ProcessedCptMetadata | ProcessedBoreMetadata | ProcessedDissMetadata;

// -- Shared data-parsing helpers --

interface GefRecord {
  text: string;
  /** Line of the file that it starts on, from 1 */
  line: number;
}

/**
 * Split the data block into its records, without the empty ones.
 * `firstLine` is the line of the file that the data block starts on.
 */
export function splitRecords(
  dataString: string,
  // Per GEF spec the default is CR/LF, but files with only LF are common
  separator: string | RegExp = /\r?\n/,
  firstLine = 1,
): Array<GefRecord> {
  const countLines = (text: string) => text.split("\n").length - 1;
  // Records without a line break in the separator are often on lines of their own
  const linesInSeparator =
    typeof separator === "string" ? countLines(separator) : 1;

  const records: Array<GefRecord> = [];
  let line = firstLine;
  for (const part of dataString.split(separator)) {
    const text = part.trim();
    if (text !== "") {
      const leading = part.slice(0, part.length - part.trimStart().length);
      records.push({ text, line: line + countLines(leading) });
    }
    line += countLines(part) + linesInSeparator;
  }
  return records;
}

interface ParseRecordsConfig {
  columnSeparator: string | RegExp;
  recordSeparator: string | undefined;
  /** Line of the file that the data block starts on */
  firstLine: number;
  columnInfo: Array<ColumnInfo>;
  voidValues: Map<number, number>;
  hasTextColumn: boolean;
  /** Column numbers where values should be Math.abs()'d (CPT depth normalization) */
  absoluteValueColumns?: Set<number>;
}

interface ParseRecordsResult {
  rows: Array<Record<string, number | string | null | undefined>>;
  warnings: Array<GefWarning>;
}

/**
 * Shared record-parsing loop for CPT and DISS data blocks.
 * Splits records, coerces numbers with zod, checks voids, tracks line numbers,
 * handles text columns, and accumulates warnings.
 */
export function parseGefRecords(
  dataString: string,
  config: ParseRecordsConfig,
): ParseRecordsResult {
  const {
    columnSeparator,
    recordSeparator,
    firstLine,
    columnInfo,
    voidValues,
    hasTextColumn,
    absoluteValueColumns,
  } = config;
  const warnings: Array<GefWarning> = [];

  const records = splitRecords(dataString, recordSeparator, firstLine);

  const rows = records.map(({ text, line }, recordIndex) => {
    // With an explicit separator an empty field is a missing value, and must
    // keep its place so the values after it stay in their own column
    const fields = text.split(columnSeparator);
    const rawValues =
      typeof columnSeparator === "string"
        ? fields
        : fields.filter((val) => val.trim() !== "");
    const extraValues = rawValues
      .slice(columnInfo.length)
      .map((val) => val.trim())
      .filter((val) => val !== "");

    const row: Record<string, number | string | null | undefined> = {};

    // Parse numeric columns
    for (let colIndex = 0; colIndex < columnInfo.length; colIndex++) {
      const val = rawValues[colIndex];
      const col = columnInfo[colIndex];
      const colName = col?.name ?? `column ${colIndex + 1}`;

      if (!val?.trim()) {
        row[colName] = null;
        continue;
      }

      const trimmed = val.trim();
      const result = z.coerce.number().safeParse(trimmed);

      if (!result.success) {
        warnings.push({
          type: "invalidNumber",
          line,
          record: recordIndex + 1,
          column: colName,
          rawValue: trimmed,
        });
        row[colName] = null;
        continue;
      }

      // Check if this is a void value
      const voidValue = voidValues.get(colIndex + 1);
      if (result.data === voidValue) {
        row[colName] = null;
        continue;
      }

      // Normalize values to absolute if configured (e.g. CPT depth columns)
      if (col && absoluteValueColumns?.has(col.colNum)) {
        row[colName] = Math.abs(result.data);
      } else {
        row[colName] = result.data;
      }
    }

    // Check for optional text field (spec: "extra text in the data block if #COLUMNTEXT is used")
    const [textValue] = extraValues;
    if (textValue) {
      if (hasTextColumn) {
        row.comment = textValue;
      } else {
        warnings.push({
          type: "missingColumnTextHeader",
          line,
          record: recordIndex + 1,
          textValue,
        });
      }
    }

    // Warn if there are fewer columns than expected
    const found = rawValues
      .slice(0, columnInfo.length)
      .filter((val) => val.trim() !== "").length;
    if (found < columnInfo.length) {
      warnings.push({
        type: "missingColumns",
        line,
        record: recordIndex + 1,
        found,
        expected: columnInfo.length,
      });
    }

    // Warn if there are more columns than expected (beyond the optional comment)
    if (extraValues.length > 1) {
      warnings.push({
        type: "extraColumns",
        line,
        record: recordIndex + 1,
        found: columnInfo.length + extraValues.length,
        expected: columnInfo.length,
        extraValues: extraValues.slice(1),
      });
    }

    return row;
  });

  return { rows, warnings };
}

/**
 * Check for duplicate quantity numbers in column info.
 * Shared between CPT and DISS warning generators.
 */
export function checkDuplicateQuantities(
  filename: string,
  columnInfo: Array<ColumnInfo>,
  quantitySpec: Record<number, { name: string }>,
): Array<GefWarning> {
  const warnings: Array<GefWarning> = [];

  const quantityMap = new Map<number, Array<number>>();
  for (const col of columnInfo) {
    if (col.quantityNumber > 0) {
      const existing = quantityMap.get(col.quantityNumber) ?? [];
      existing.push(col.colNum);
      quantityMap.set(col.quantityNumber, existing);
    }
  }

  for (const [quantityNum, colNums] of quantityMap) {
    if (colNums.length > 1) {
      const quantityInfo = quantitySpec[quantityNum];
      const quantityName = quantityInfo?.name ?? `Quantity ${quantityNum}`;
      warnings.push({
        type: "duplicateQuantity",
        filename,
        quantityNumber: quantityNum,
        quantityName,
        columns: colNums,
      });
    }
  }

  return warnings;
}

/** Check that column values stay within their declared #COLUMNMINMAX */
export function checkColumnMinMax(
  columnMinMax:
    Array<{ columnNumber: number; min: number; max: number }> | undefined,
  data: Array<Record<string, unknown>> | undefined,
  columnInfo: Array<ColumnInfo>,
  filename: string,
): Array<GefWarning> {
  const warnings: Array<GefWarning> = [];
  if (!columnMinMax || !data) {
    return warnings;
  }

  for (const { columnNumber, min, max } of columnMinMax) {
    const colInfo = columnInfo.find((c) => c.colNum === columnNumber);
    if (!colInfo) {
      continue;
    }

    let actualMin = Infinity;
    let actualMax = -Infinity;
    for (const row of data) {
      const value = row[colInfo.name];
      // Void values are null and don't count
      if (typeof value === "number") {
        actualMin = Math.min(actualMin, value);
        actualMax = Math.max(actualMax, value);
      }
    }

    if (actualMin < min || actualMax > max) {
      warnings.push({
        type: "columnMinMaxExceeded",
        filename,
        columnNumber,
        columnName: colInfo.name,
        actualMin,
        actualMax,
        declaredMin: min,
        declaredMax: max,
      });
    }
  }

  return warnings;
}

/** Whether #COLUMNTEXT announces text in the data block (1 = yes, 0 = no) */
export function hasColumnText(
  columnText: Array<{ columnNumber: number }> | undefined,
): boolean {
  return columnText?.some(({ columnNumber }) => columnNumber !== 0) ?? false;
}

export function processCommonFields(
  filename: string,
  fileType: GefFileType,
  headers: GefCptHeaders | GefBoreHeaders | GefDissHeaders,
): Omit<ProcessedMetadataBase, "measurements" | "texts" | "userDefined"> {
  // Build location sub-object
  let location: ProcessedLocation | null = null;
  if (headers.XYID) {
    const { coordinateSystem } = headers.XYID;
    let wgs84: WGS84Coords | null = null;
    let wgs84Error: string | null = null;

    if (coordinateSystem) {
      const result = convertToWGS84({
        coordinateSystem,
        x: headers.XYID.x,
        y: headers.XYID.y,
      });
      if (result.success) {
        wgs84 = result.coords;
      } else {
        wgs84Error = result.error;
      }
    } else {
      wgs84Error = "Unknown coordinate system - cannot convert to WGS84";
    }

    location = {
      wgs84,
      wgs84Error,
      coordinateSystem: coordinateSystem
        ? {
            code: coordinateSystem,
            name: COORDINATE_SYSTEMS[coordinateSystem].name,
            nameEn: COORDINATE_SYSTEMS[coordinateSystem].nameEn,
            epsg: COORDINATE_SYSTEMS[coordinateSystem].epsg,
          }
        : null,
      originalX: headers.XYID.x,
      originalY: headers.XYID.y,
      xUncertainty: headers.XYID.deltaX,
      yUncertainty: headers.XYID.deltaY,
    };
  }

  // Build elevation sub-object
  let elevation: ProcessedElevation | null = null;
  if (headers.ZID) {
    const { code } = headers.ZID;
    const localReferenceText = headers.MEASUREMENTTEXT?.find(
      (mt) => mt.id === 8,
    );
    elevation = {
      localReference:
        code === "00000" && localReferenceText
          ? [localReferenceText.text, ...localReferenceText.extra]
              .join(", ")
              .trim() || undefined
          : undefined,
      heightSystem: code
        ? {
            code,
            abbreviation: HEIGHT_SYSTEMS[code].abbreviation,
            name: HEIGHT_SYSTEMS[code].name,
            nameEn: HEIGHT_SYSTEMS[code].nameEn,
            epsg: HEIGHT_SYSTEMS[code].epsg,
          }
        : null,
      surfaceElevation: headers.ZID.height,
      uncertainty: headers.ZID.deltaZ,
    };
  }

  // Build company sub-object
  const company: ProcessedCompany | null = headers.COMPANYID
    ? {
        name: headers.COMPANYID.name,
        number: headers.COMPANYID.number,
        countryCode: headers.COMPANYID.countryCode,
      }
    : null;

  // Format file metadata
  const gefVersion = headers.GEFID
    ? `${headers.GEFID.major}.${headers.GEFID.minor}.${headers.GEFID.patch}`
    : undefined;

  const report = getReportCode(headers);
  const reportCode = report
    ? `${report.code} v${report.major}.${report.minor}.${report.patch}`
    : undefined;

  const measurementCode = headers.MEASUREMENTCODE
    ? (() => {
        const hasVersion =
          headers.MEASUREMENTCODE.major > 0 ||
          headers.MEASUREMENTCODE.minor > 0 ||
          headers.MEASUREMENTCODE.patch > 0;
        return hasVersion
          ? `${headers.MEASUREMENTCODE.code} v${headers.MEASUREMENTCODE.major}.${headers.MEASUREMENTCODE.minor}.${headers.MEASUREMENTCODE.patch}`
          : headers.MEASUREMENTCODE.code;
      })()
    : undefined;

  return {
    filename,
    fileType,
    projectId: headers.PROJECTID,
    projectName: headers.PROJECTNAME,
    testId: headers.TESTID,
    company,
    startDate: headers.STARTDATE ? formatGefDate(headers.STARTDATE) : undefined,
    startTime: headers.STARTTIME ? formatGefTime(headers.STARTTIME) : undefined,
    location,
    elevation,
    // File metadata
    gefVersion,
    reportCode,
    measurementCode,
    fileDate: headers.FILEDATE ? formatGefDate(headers.FILEDATE) : undefined,
    fileOwner: headers.FILEOWNER,
    operatingSystem: headers.OS,
    comments: headers.COMMENT ?? [],
  };
}

/**
 * Build a map of semantic column keys from columnInfo and quantity spec.
 * Keys are camelCase derived from the quantity name (e.g. "penetrationLength").
 * Skips columns with quantityNumber 0 (unknown) and category "reserved".
 */
export function buildColumnMap(
  columnInfo: Array<ColumnInfo>,
  quantitySpec: Record<
    number,
    {
      name: string;
      nameNl: string;
      unit: string | null;
      description: string;
      descriptionNl: string;
      category: string;
    }
  >,
): Record<string, ProcessedColumn> {
  const columns: Record<string, ProcessedColumn> = {};

  for (const col of columnInfo) {
    if (col.quantityNumber === 0) {
      continue;
    }

    const spec = quantitySpec[col.quantityNumber];
    if (!spec || spec.category === "reserved") {
      continue;
    }

    const key = descriptionToKey(spec.name);

    columns[key] = {
      columnName: col.name,
      unit: col.unit,
      quantityNumber: col.quantityNumber,
      description: spec.description,
      descriptionNl: spec.descriptionNl,
    };
  }

  return columns;
}

interface MeasurementVar {
  id: number;
  value: number | undefined;
  unit: string;
}

/**
 * Get a measurement variable object by ID from parsed headers
 */
function getMeasurementVar(measurementVars: Array<MeasurementVar>, id: number) {
  return measurementVars.find((v) => v.id === id);
}

/**
 * Get a measurement variable numeric value by ID from parsed headers
 */
export function getMeasurementVarValue(
  measurementVars: Array<MeasurementVar>,
  id: number,
): number | undefined {
  const mv = getMeasurementVar(measurementVars, id);
  return mv?.value;
}

/** The file type a report code names, or null when it names none we know */
function parseReportType(reportCode: string): GefFileType | null {
  const lowercaseReportCode = reportCode.toLowerCase().trim();

  // Check for unsupported file types
  if (lowercaseReportCode.includes("siev")) {
    throw new Error("sieveTestNotSupported");
  }

  // Companions of a GEF-BORE-Report (lab parameters, standpipes). Their
  // columns and variables have other meanings than those of a borehole.
  if (lowercaseReportCode === "gef-bore-child") {
    throw new Error("boreChildReportNotSupported");
  }
  if (lowercaseReportCode === "gef-borehole-report") {
    throw new Error("boreholeReportNotSupported");
  }

  if (lowercaseReportCode.includes("diss")) {
    return "DISS";
  }
  if (lowercaseReportCode.includes("bore")) {
    return "BORE";
  }
  if (lowercaseReportCode.includes("cpt")) {
    return "CPT";
  }
  return null;
}

/**
 * #REPORTCODE wins over #PROCEDURECODE, which GEF-CPT-Report 1.0.0 used for the
 * same purpose. Files that name no known report type are read as CPT.
 */
function detectFileType(headersMap: GEFHeadersMap): GefFileType {
  for (const header of ["REPORTCODE", "PROCEDURECODE"]) {
    const fileType = parseReportType(headersMap.get(header)?.[0]?.[0] ?? "");
    if (fileType) {
      return fileType;
    }
  }
  return "CPT";
}

// Generate warnings common to all file types
function generateCommonWarnings(
  filename: string,
  fileType: GefFileType,
  headers: GefCptHeaders | GefBoreHeaders | GefDissHeaders,
  headersMap: GEFHeadersMap,
  recordCount: number,
): Array<GefWarning> {
  const warnings = checkRequiredItems(filename, fileType, headers);

  if (/^binary/i.test(headers.DATAFORMAT ?? "")) {
    warnings.push({ type: "binaryDataNotSupported", filename });
  } else if (
    headers.LASTSCAN !== undefined &&
    headers.LASTSCAN !== recordCount
  ) {
    warnings.push({
      type: "scanCountMismatch",
      filename,
      declared: headers.LASTSCAN,
      actual: recordCount,
    });
  }

  for (const child of headersMap.get("CHILD") ?? []) {
    if (!isValidChild(child)) {
      warnings.push({
        type: "invalidChild",
        filename,
        value: child.join(", "),
      });
    }
  }

  // Check for missing or invalid ZID
  const rawZid = headersMap.get("ZID")?.[0];

  if (!rawZid || rawZid.length === 0) {
    warnings.push({ type: "missingHeader", header: "ZID", filename });
  } else {
    const heightCode = normalizeSystemCode(rawZid[0]);
    if (heightCode && !(heightCode in HEIGHT_SYSTEMS)) {
      warnings.push({ type: "unknownHeightSystem", filename, heightCode });
    }
    if (headers.ZID?.height === undefined) {
      warnings.push({ type: "zidWithoutHeight", filename });
    }
  }

  const rawXyid = headersMap.get("XYID")?.[0];
  const coordinateCode = normalizeSystemCode(rawXyid?.[0]);
  if (
    headers.XYID &&
    coordinateCode &&
    !(coordinateCode in COORDINATE_SYSTEMS)
  ) {
    warnings.push({
      type: "unknownCoordinateSystem",
      filename,
      coordinateCode,
    });
  }

  // Check for missing XYID (location)
  if (!headers.XYID) {
    warnings.push({ type: "missingHeader", header: "XYID", filename });
  }

  // Check for COLUMNINFO missing quantityNumber (4th element per spec)
  const rawColumnInfo = headersMap.get("COLUMNINFO");
  if (rawColumnInfo) {
    const missingQuantityNumbers = rawColumnInfo.filter(
      (col) => col.length < 4,
    );
    if (missingQuantityNumbers.length > 0) {
      const count = missingQuantityNumbers.length;
      warnings.push({ type: "missingColumnInfoQuantity", filename, count });
    }

    const declared = new Set(rawColumnInfo.map(([colNum]) => Number(colNum)));
    const namesInFile = new Set(rawColumnInfo.map((col) => col[2]?.trim()));
    for (const { colNum, name } of headers.COLUMNINFO ?? []) {
      if (declared.has(colNum) && !namesInFile.has(name)) {
        warnings.push({
          type: "duplicateColumnName",
          filename,
          columnNumber: colNum,
          columnName: name,
        });
      }
      if (!declared.has(colNum)) {
        warnings.push({
          type: "missingColumnInfo",
          filename,
          columnNumber: colNum,
        });
      }
    }
  }

  return warnings;
}

// Cache WASM initialization to prevent memory leaks
let wasmInitialized = false;
async function ensureWasmInitialized() {
  if (!wasmInitialized) {
    await initGefFileToMap();
    wasmInitialized = true;
  }
}

// The GEF spec escapes characters with a special meaning as "\,", "\#", "\="
// and "\\". The WASM tokenizer splits on them regardless, so they pass through it
// as private-use characters.
const PRIVATE_USE_START = 0xe000;

function protectEscapes(header: string): string {
  return header.replace(/\\([\\,#=])/g, (_, char: string) =>
    String.fromCharCode(PRIVATE_USE_START + char.charCodeAt(0)),
  );
}

function restoreEscapes(value: string): string {
  return value.replace(/[\ue000-\ue07f]/g, (char) =>
    String.fromCharCode(char.charCodeAt(0) - PRIVATE_USE_START),
  );
}

function tokenize(gefContent: string): {
  data: string;
  /** Line of the file that the data block starts on */
  firstLine: number;
  headersMap: GEFHeadersMap;
} {
  // Strip BOM (byte order mark) — the WASM parser cannot handle it
  const content = gefContent.replace(/^\uFEFF/, "");

  const gefToMapSchema = z.object({
    data: z.string(),
    headers: z.object({
      headers: z.map(z.string(), z.array(z.array(z.string()))),
    }),
  });
  const [header = ""] = content.split(/#\s*EOH\s*=/i, 1);
  // Binary data can't be read as text
  const rest = /#\s*DATAFORMAT\s*=\s*BINARY/i.test(header)
    ? "#EOH=\n"
    : content.slice(header.length);
  const { data, headers } = gefToMapSchema.parse(
    parse_gef_wasm(protectEscapes(header) + rest),
  );

  const headersMap: GEFHeadersMap = new Map();
  for (const [name, entries] of headers.headers) {
    // Names may be in any case: "#ColumnInfo"
    const key = name.toUpperCase();
    headersMap.set(key, [
      ...(headersMap.get(key) ?? []),
      ...entries.map((entry) => entry.map(restoreEscapes)),
    ]);
  }

  // The data block is the last part of the file, as it is in the file
  const firstLine = content.split("\n").length - data.split("\n").length + 1;

  return { data, firstLine, headersMap };
}

export async function parseGefFile(
  gefContent: string,
  filename: string,
): Promise<GefData> {
  await ensureWasmInitialized();

  const { data: dataString, firstLine, headersMap } = tokenize(gefContent);
  const fileType = detectFileType(headersMap);

  switch (fileType) {
    case "CPT": {
      const {
        data,
        columnInfo,
        headers,
        warnings: parseWarnings,
      } = parseGefCptData(dataString, headersMap, firstLine);

      const warnings = [
        ...parseWarnings,
        ...generateCommonWarnings(
          filename,
          fileType,
          headers,
          headersMap,
          data.length,
        ),
        ...generateCptWarnings(filename, headers, data),
      ];
      const processed = processCptMetadata(filename, headers, columnInfo);

      return {
        fileType,
        data,
        headers,
        columnInfo,
        warnings,
        processed,
      };
    }
    case "BORE": {
      const {
        layers,
        recordCount,
        headers,
        warnings: parseWarnings,
      } = parseGefBoreData(dataString, headersMap, firstLine);
      const warnings = [
        ...parseWarnings,
        ...generateCommonWarnings(
          filename,
          fileType,
          headers,
          headersMap,
          recordCount,
        ),
      ];
      const processed = processBoreMetadata(filename, headers);
      warnings.push(...checkSpecimenDepths(filename, processed.specimens));

      return {
        fileType,
        layers,
        headers,
        warnings,
        processed,
      };
    }
    case "DISS": {
      const {
        data,
        columnInfo,
        headers,
        warnings: parseWarnings,
      } = parseGefDissData(dataString, headersMap, firstLine);
      const warnings = [
        ...parseWarnings,
        ...generateCommonWarnings(
          filename,
          fileType,
          headers,
          headersMap,
          data.length,
        ),
        ...generateDissWarnings(filename, headers, data),
      ];
      const processed = processDissMetadata(filename, headers, columnInfo);

      return {
        fileType,
        data,
        headers,
        columnInfo,
        warnings,
        processed,
      };
    }
    default: {
      throw new Error("unsupportedGefFileType");
    }
  }
}
