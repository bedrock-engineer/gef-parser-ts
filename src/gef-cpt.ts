import { addComputedDepthColumns, type CptRow } from "./depth-correction.js";
import {
  buildColumnMap,
  checkColumnMinMax,
  checkDuplicateQuantities,
  getTextValue,
  selectTexts,
  hasColumnText,
  parseGefRecords,
  processCommonFields,
} from "./gef-common.js";
import type {
  ProcessedItemMetadata,
  ProcessedMeasurement,
  ProcessedText,
  GEFHeadersMap,
  ProcessedCptMetadata,
  ProcessedCptTexts,
} from "./gef-common.js";
import {
  cptColumnQuantities,
  cptMeasurementTextVariables,
  cptMeasurementVariables,
  broMeasurementTextVariables,
  broMeasurementVariables,
  belgianMeasurementTextVariables,
  belgianMeasurementVariables,
  klasse1MeasurementTextVariables,
  klasse1MeasurementVariables,
  votbMeasurementTextVariables,
  votbMeasurementVariables,
  type CptItemSpec,
} from "./gef-cpt-spec.js";
import { descriptionToKey } from "./gef-measurement-mappings.js";
import { parseGefCptHeaders } from "./gef-schemas.js";
import type {
  SpecimenVar,
  ColumnInfo,
  GefCptHeaders,
  MeasurementText,
  MeasurementVar,
} from "./gef-schemas.js";
import type { GefWarning } from "./gef-warnings.js";
import { parseSoilDescription, type SoilCode } from "./gef-bore-codes.js";
import { describeSoilCode } from "./gef-bore-decode.js";

/** "dutch" is BRO, VOTB and klasse 1, which can be in one file */
export type GefExtension = "standard" | "dutch" | "belgian";

// Pre-excavation layer for CPT files
// Describes soil that was removed before cone penetration testing
export interface PreExcavationLayer {
  depthTop: number; // Top of layer (m)
  depthBottom: number; // Bottom of layer (m) - from SPECIMENVAR value
  description: string; // Soil description
  unit: string; // Soil description
  /**
   * NEN 5104-style soil code derived from `description` (e.g. "Ks1" for
   * "klei zwak siltig"), "NBE" when no soil is recognised. Lets consumers
   * treat pre-excavation layers like coded borehole layers.
   */
  soilCode: string;
  /** Structured decomposition of `soilCode`, same shape as `BoreLayer.soil`. */
  soil: SoilCode;
  /**
   * Normalised Dutch reading of `soilCode` ("Klei, zwak siltig"), same shape
   * as `BoreLayer.soilText`. The verbatim driller text stays in `description`.
   */
  soilText: string;
}

export interface GefCptData {
  fileType: "CPT";
  data: Array<CptRow>;
  headers: GefCptHeaders;
  columnInfo: Array<ColumnInfo>;
  warnings: Array<GefWarning>;
  processed: ProcessedCptMetadata;
}

export function processCptMetadata(
  filename: string,
  headers: GefCptHeaders,
  columnInfo: Array<ColumnInfo>,
): ProcessedCptMetadata {
  const common = processCommonFields(filename, "CPT", headers);

  const extension = detectGefExtension(
    headers.MEASUREMENTTEXT?.map((mt) => mt.id),
    headers.MEASUREMENTVAR?.map((mv) => mv.id),
  );

  return {
    ...common,
    fileType: "CPT",
    extension,
    columns: buildColumnMap(columnInfo, cptColumnQuantities),
    preExcavationLayers: parsePreExcavationLayers(headers),
    children: headers.CHILD ?? [],
    measurements: processCptMeasurements(headers.MEASUREMENTVAR, extension),
    ...processCptTexts(headers.MEASUREMENTTEXT, extension),
  };
}

const REMARK_IDS = [22, 23];
const COLUMN_FORMULA_IDS = [30, 31, 32, 33, 34, 35];

/** Everything the spec tables tell about an item, for `metadata` */
function toItemMetadata(id: number, spec: CptItemSpec): ProcessedItemMetadata {
  return {
    id,
    category: spec.category,
    description: spec.description,
    descriptionNl: spec.descriptionNl,
    required: spec.required,
  };
}

/** Process the #MEASUREMENTVAR values of a CPT or dissipation test */
export function processCptMeasurements(
  measurementVars: Array<MeasurementVar> = [],
  extension: GefExtension = "standard",
): Record<string, ProcessedMeasurement> {
  const measurements: Record<string, ProcessedMeasurement> = {};
  for (const { id, value, unit } of measurementVars) {
    const spec = VARIABLES[extension][id];
    // A missing value ("-" in the file) is undefined
    if (spec && value !== undefined) {
      measurements[descriptionToKey(spec.description)] = {
        value,
        unit,
        metadata: toItemMetadata(id, spec),
      };
    }
  }
  return measurements;
}

/** Process the #MEASUREMENTTEXT values of a CPT or dissipation test */
export function processCptTexts(
  measurementTexts: Array<MeasurementText> = [],
  extension: GefExtension = "standard",
): ProcessedCptTexts {
  const specs = TEXTS[extension];
  const listIds = new Set([...REMARK_IDS, ...COLUMN_FORMULA_IDS]);
  const texts: Record<string, ProcessedText> = {};
  for (const text of measurementTexts) {
    const spec = specs[text.id];
    if (spec && !listIds.has(text.id)) {
      texts[descriptionToKey(spec.description)] = {
        ...decodeMeasurementText(text, spec),
        metadata: toItemMetadata(text.id, spec),
      };
    }
  }

  return {
    texts,
    remarks: selectTexts(measurementTexts, (id) => REMARK_IDS.includes(id)).map(
      ({ value }) => value,
    ),
    columnFormulas: selectTexts(measurementTexts, (id) =>
      COLUMN_FORMULA_IDS.includes(id),
    ),
    userDefined: selectTexts(measurementTexts, (id) => !(id in specs)),
  };
}

// Parse pre-excavation layers from SPECIMENVAR in CPT files
// Per spec: value is bottom depth, description is soil type
// Layers are ordered by ID (1, 2, 3...) with each value being the cumulative depth
export function parsePreExcavationLayers(
  headers: GefCptHeaders,
): Array<PreExcavationLayer> {
  const specimenVars = headers.SPECIMENVAR ?? [];

  if (specimenVars.length === 0) {
    return [];
  }

  // Filter out layers with missing values and sort by ID to ensure correct order
  const sorted = [...specimenVars]
    .filter(
      (sv): sv is SpecimenVar & { value: number } => sv.value !== undefined,
    )
    .sort((a, b) => a.id - b.id);

  const layers: Array<PreExcavationLayer> = [];
  let previousDepth = 0;

  for (const layer of sorted) {
    // Type assertion safe here because we filtered out undefined values above
    const depthBottom = layer.value;
    const soil = parseSoilDescription(layer.description);
    layers.push({
      depthTop: previousDepth,
      depthBottom: depthBottom,
      description: layer.description,
      unit: layer.unit,
      soilCode: soil.lithology,
      soil,
      soilText: describeSoilCode(soil),
    });
    previousDepth = depthBottom;
  }

  return layers;
}

export type Unit =
  "m" | "MPa" | "%" | "degrees" | "kN/m³" | "S/m" | "nT" | "°C" | "s" | "-";

type SpecTable = Readonly<Record<number, CptItemSpec>>;

const DUTCH_TEXTS: SpecTable = {
  ...broMeasurementTextVariables,
  ...klasse1MeasurementTextVariables,
  ...votbMeasurementTextVariables,
};
const DUTCH_VARIABLES: SpecTable = {
  ...broMeasurementVariables,
  ...klasse1MeasurementVariables,
  ...votbMeasurementVariables,
};

const TEXTS: Record<GefExtension, SpecTable> = {
  standard: cptMeasurementTextVariables,
  dutch: { ...cptMeasurementTextVariables, ...DUTCH_TEXTS },
  belgian: {
    ...cptMeasurementTextVariables,
    ...belgianMeasurementTextVariables,
  },
};
const VARIABLES: Record<GefExtension, SpecTable> = {
  standard: cptMeasurementVariables,
  dutch: { ...cptMeasurementVariables, ...DUTCH_VARIABLES },
  belgian: { ...cptMeasurementVariables, ...belgianMeasurementVariables },
};

/**
 * Detect whether a CPT file has Dutch or Belgian fields.
 *
 * Goes by the ids in the file, not the declared version: BRO fields belong to
 * GEF-CPT-Report 1.1.3, but plenty of files with BRO fields declare 1.1.2.
 *
 * A file has Dutch (BRO, VOTB, klasse 1) or Belgian (DOV) fields, never both.
 * So although #MEASUREMENTVAR 130 is in the tables of both, any other Dutch
 * field settles that it is the Dutch one.
 */
export function detectGefExtension(
  measurementTextIds: Array<number> = [],
  measurementVarIds: Array<number> = [],
): GefExtension {
  if (
    measurementTextIds.some((id) => id in DUTCH_TEXTS) ||
    measurementVarIds.some((id) => id in DUTCH_VARIABLES && id !== 130)
  ) {
    return "dutch";
  }

  const isBelgian =
    measurementTextIds.some((id) => id in belgianMeasurementTextVariables) ||
    measurementVarIds.some((id) => id in belgianMeasurementVariables);
  return isBelgian ? "belgian" : "standard";
}

const CPT_QUANTITY = {
  LENGTH: 1,
  CONE_RESISTANCE: 2,
  CORRECTED_DEPTH: 11,
  CORRECTED_CONE_RESISTANCE: 13,
} as const;

/**
 * Find a CPT measurement variable by ID, considering the extension
 */
export function findCptMeasurementVariable(
  id: number,
  extension: GefExtension,
): CptItemSpec | undefined {
  return VARIABLES[extension][id];
}

/**
 * Decode a standardized code for a CPT measurement text variable
 * Returns formatted string like "Measured, surveying (MMET)" or the original text if no match
 */
function decodeMeasurementText(
  text: MeasurementText,
  { standardizedCodes }: CptItemSpec,
): Pick<ProcessedText, "value" | "decoded"> {
  const value = getTextValue(text, standardizedCodes);
  const code = standardizedCodes?.find((c) => c.code === value.toUpperCase());
  return {
    value,
    decoded: code ? `${code.description} (${code.code})` : undefined,
  };
}

export function parseGefCptData(dataString: string, headersMap: GEFHeadersMap) {
  const headers = parseGefCptHeaders(headersMap);

  const columnSeparator = headers.COLUMNSEPARATOR ?? /\s+/;
  // Per GEF spec: default record separator is CR/LF
  // Handle both \r\n (CR/LF) and \n (LF) for cross-platform compatibility
  const recordSeparator = headers.RECORDSEPARATOR ?? /\r?\n/;
  const columnInfo = headers.COLUMNINFO ?? [];

  // Check if text column is allowed in data block (per GEF spec)
  const hasTextColumn = hasColumnText(headers.COLUMNTEXT);

  // Create void values map from parsed COLUMNVOID
  const voidValuesMap = new Map(
    headers.COLUMNVOID?.map(({ columnNumber, voidValue }) => [
      columnNumber,
      voidValue,
    ]) ?? [],
  );

  // Find all depth columns (for normalization), some GEF files incorrectly use negative depths
  const depthColumnNumbers = new Set<number>();

  // Add standard depth quantity numbers
  const depthQuantities = new Set([
    CPT_QUANTITY.LENGTH, // length
    CPT_QUANTITY.CORRECTED_DEPTH,
  ]);
  for (const col of columnInfo) {
    if (depthQuantities.has(col.quantityNumber as never)) {
      depthColumnNumbers.add(col.colNum);
    }
  }

  // Fallback: also check by keywords if no quantity numbers found
  if (depthColumnNumbers.size === 0) {
    for (const col of columnInfo) {
      const nameLower = col.name.toLowerCase();
      if (
        col.unit === "m" &&
        DEPTH_KEYWORDS.some((kw) => nameLower.includes(kw))
      ) {
        depthColumnNumbers.add(col.colNum);
      }
    }
  }

  const { rows: normalizedRows, warnings } = parseGefRecords(dataString, {
    columnSeparator,
    recordSeparator,
    columnInfo,
    voidValues: voidValuesMap,
    hasTextColumn,
    absoluteValueColumns: depthColumnNumbers,
  });

  // Add computed depth columns (trueDepth, elevation)
  const dataWithComputedColumns = addComputedDepthColumns(
    normalizedRows as Array<Record<string, number>>,
    columnInfo,
    headers.ZID,
    headers.MEASUREMENTVAR,
  );

  return {
    data: dataWithComputedColumns,
    headers,
    columnInfo,
    warnings,
  };
}

export function generateCptWarnings(
  filename: string,
  headers: GefCptHeaders,
  data?: Array<CptRow>,
): Array<GefWarning> {
  const warnings: Array<GefWarning> = [];

  if (!headers.COLUMNINFO) {
    return warnings;
  }

  const columnInfo = headers.COLUMNINFO;

  warnings.push(
    ...checkDuplicateQuantities(filename, columnInfo, cptColumnQuantities),
  );

  // Check for required parameters (per GEF-CPT spec)
  const hasLength = columnInfo.some(
    (col) => col.quantityNumber === CPT_QUANTITY.LENGTH,
  );
  const hasConeResistance = columnInfo.some(
    (col) => col.quantityNumber === CPT_QUANTITY.CONE_RESISTANCE,
  );

  if (!hasLength) {
    warnings.push({
      type: "missingRequiredColumn",
      filename,
      quantityNumber: CPT_QUANTITY.LENGTH,
      quantityName: "Penetration length",
    });
  }
  if (!hasConeResistance) {
    warnings.push({
      type: "missingRequiredColumn",
      filename,
      quantityNumber: CPT_QUANTITY.CONE_RESISTANCE,
      quantityName: "Cone resistance",
    });
  }

  warnings.push(
    ...checkColumnMinMax(headers.COLUMNMINMAX, data, columnInfo, filename),
  );

  return warnings;
}

/**
 * Find column by quantity number
 */
export function findColumnByQuantity(
  columns: Array<ColumnInfo>,
  quantityNumber: number,
): ColumnInfo | undefined {
  return columns.find((col) => col.quantityNumber === quantityNumber);
}

const DEPTH_KEYWORDS = ["penetration", "sondeer", "length", "diepte", "lengte"];
