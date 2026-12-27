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
} from "./gef-cpt-spec.js";
import {
  getMeasurementTextKey,
  getMeasurementVarKey,
} from "./gef-measurement-mappings.js";
import { parseGefCptHeaders } from "./gef-schemas.js";
import type {
  SpecimenVar,
  ColumnInfo,
  GefCptHeaders,
  MeasurementText,
} from "./gef-schemas.js";
import type { GefWarning } from "./gef-warnings.js";
import { parseSoilDescription, type SoilCode } from "./gef-bore-codes.js";
import { describeSoilCode } from "./gef-bore-decode.js";

export type GefExtension = "standard" | "bro" | "belgian" | "klasse1" | "votb";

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

  // Detect if this is a Belgian (DOV) or Dutch (BRO/VOTB) extension
  const extension = detectGefExtension(
    headers.MEASUREMENTTEXT?.map((mt) => mt.id),
    headers.MEASUREMENTVAR?.map((mv) => mv.id),
  );

  const measurementVarMetadata =
    getCptMeasurementVariablesForExtension(extension);

  // Process all MEASUREMENTVAR values into human-readable format with metadata
  const measurements: Record<string, ProcessedMeasurement> = {};
  if (headers.MEASUREMENTVAR) {
    for (const mv of headers.MEASUREMENTVAR) {
      const varInfo =
        measurementVarMetadata[mv.id as keyof typeof measurementVarMetadata];

      // `as` assertion gives false security here
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      if (!varInfo) {
        continue;
      }

      // Skip if value is undefined (missing value indicated by "-" in GEF file)
      if (mv.value === undefined) {
        continue;
      }

      const key = getMeasurementVarKey(mv.id, measurementVarMetadata);

      if (key) {
        measurements[key] = {
          value: mv.value,
          unit: mv.unit,
          metadata: {
            id: mv.id,
            category: varInfo.category,
            description: varInfo.description,
            descriptionNl:
              "descriptionNl" in varInfo
                ? (varInfo as { descriptionNl?: string }).descriptionNl
                : undefined,
            required:
              "required" in varInfo
                ? (varInfo as { required?: boolean }).required
                : undefined,
          },
        };
      }
    }
  }

  return {
    ...common,
    fileType: "CPT",
    extension,
    columns: buildColumnMap(columnInfo, cptColumnQuantities),
    preExcavationLayers: parsePreExcavationLayers(headers),
    children: headers.CHILD ?? [],
    measurements,
    ...processCptTexts(headers.MEASUREMENTTEXT, extension),
  };
}

const REMARK_IDS = [22, 23];
const COLUMN_FORMULA_IDS = [30, 31, 32, 33, 34, 35];

const SPEC_TEXT_TABLES = [
  cptMeasurementTextVariables,
  broMeasurementTextVariables,
  votbMeasurementTextVariables,
  klasse1MeasurementTextVariables,
  belgianMeasurementTextVariables,
];

/** Process the #MEASUREMENTTEXT values of a CPT or dissipation test */
export function processCptTexts(
  measurementTexts: Array<MeasurementText> = [],
  extension: GefExtension = "standard",
): ProcessedCptTexts {
  const measurementTextMetadata =
    getCptMeasurementTextVariablesForExtension(extension);

  // Process all MEASUREMENTTEXT values into human-readable format with metadata
  const listIds = new Set([...REMARK_IDS, ...COLUMN_FORMULA_IDS]);
  const texts: Record<string, ProcessedText> = {};
  for (const mt of measurementTexts) {
    const textInfo =
      measurementTextMetadata[mt.id as keyof typeof measurementTextMetadata];

    // `as` assertion gives false security here
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    if (!textInfo || listIds.has(mt.id)) {
      continue;
    }

    const measurementTextKey = getMeasurementTextKey(
      mt.id,
      measurementTextMetadata,
    );
    if (measurementTextKey) {
      const { value, decoded } = decodeMeasurementText(mt, extension);

      texts[measurementTextKey] = {
        value,
        decoded,
        metadata: {
          id: mt.id,
          category: textInfo.category,
          description: textInfo.description,
          descriptionNl:
            "descriptionNl" in textInfo
              ? (textInfo as { descriptionNl?: string }).descriptionNl
              : undefined,
          required:
            "required" in textInfo
              ? (textInfo as { required?: boolean }).required
              : undefined,
        },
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
    userDefined: selectTexts(
      measurementTexts,
      (id) => !SPEC_TEXT_TABLES.some((table) => id in table),
    ),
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

/**
 * Detect which GEF extension is used based on file headers.
 *
 * Goes by the ids in the file, not the declared version: BRO fields belong to
 * GEF-CPT-Report 1.1.3, but plenty of files with BRO fields declare 1.1.2.
 *
 * A file has Dutch (BRO, VOTB) or Belgian (DOV) fields, never both. So although
 * #MEASUREMENTVAR 130 is in the tables of both, any other Dutch field settles
 * that it is the Dutch one.
 */
export function detectGefExtension(
  measurementTextIds: Array<number> = [],
  measurementVarIds: Array<number> = [],
): GefExtension {
  const isBro =
    measurementTextIds.some((id) => id in broMeasurementTextVariables) ||
    measurementVarIds.some((id) => id in broMeasurementVariables && id !== 130);
  const isVotb = [...measurementTextIds, ...measurementVarIds].some(
    (id) => id >= 1100,
  );
  if (isBro || isVotb) {
    return "bro";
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
 * Get CPT measurement text variables for a given extension
 */
function getCptMeasurementTextVariablesForExtension(extension: GefExtension) {
  if (extension === "bro") {
    return { ...cptMeasurementTextVariables, ...broMeasurementTextVariables };
  }
  if (extension === "klasse1") {
    return {
      ...cptMeasurementTextVariables,
      ...klasse1MeasurementTextVariables,
    };
  }
  if (extension === "votb") {
    return { ...cptMeasurementTextVariables, ...votbMeasurementTextVariables };
  }
  if (extension === "belgian") {
    return {
      ...cptMeasurementTextVariables,
      ...belgianMeasurementTextVariables,
    };
  }

  return cptMeasurementTextVariables;
}

/**
 * Get CPT measurement variables for a given extension
 */
function getCptMeasurementVariablesForExtension(extension: GefExtension) {
  if (extension === "bro") {
    return { ...cptMeasurementVariables, ...broMeasurementVariables };
  }
  if (extension === "klasse1") {
    return { ...cptMeasurementVariables, ...klasse1MeasurementVariables };
  }
  if (extension === "votb") {
    return { ...cptMeasurementVariables, ...votbMeasurementVariables };
  }
  if (extension === "belgian") {
    return { ...cptMeasurementVariables, ...belgianMeasurementVariables };
  }

  return cptMeasurementVariables;
}

/**
 * Find a CPT measurement text variable by ID, considering the extension
 */
function findCptMeasurementTextVariable(id: number, extension: GefExtension) {
  const variables = getCptMeasurementTextVariablesForExtension(extension);
  return variables[id as keyof typeof variables];
}

/**
 * Find a CPT measurement variable by ID, considering the extension
 */
export function findCptMeasurementVariable(
  id: number,
  extension: GefExtension,
) {
  const variables = getCptMeasurementVariablesForExtension(extension);
  // Indexing by an arbitrary id can miss; the lookup is genuinely optional.
  return variables[id as keyof typeof variables] as
    (typeof variables)[keyof typeof variables] | undefined;
}

/**
 * Decode a standardized code for a CPT measurement text variable
 * Returns formatted string like "Measured, surveying (MMET)" or the original text if no match
 */
function decodeMeasurementText(
  text: MeasurementText,
  extension: GefExtension = "standard",
): Pick<ProcessedText, "value" | "decoded"> {
  const variable = findCptMeasurementTextVariable(text.id, extension);
  // as assertion gives false security here
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (!variable || !("standardizedCodes" in variable)) {
    return { value: text.value };
  }

  const value = getTextValue(text, variable.standardizedCodes);
  const code = variable.standardizedCodes.find(
    (c: { code: string; description: string }) =>
      c.code === value.toUpperCase(),
  );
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
