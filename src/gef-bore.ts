import { z } from "zod";
import { BORE_LAYER_QUANTITY, type SoilCode } from "./gef-bore-codes.js";
import { decodeBoreLayer, type BoreLayerDetails } from "./gef-bore-decode.js";
import {
  boreMeasurementTextVariables,
  boreMeasurementVariables,
  SPECIMEN_CODES,
  type SpecimenCode,
} from "./gef-bore-spec.js";
import type {
  ProcessedBoreMetadata,
  ProcessedMeasurement,
  ProcessedText,
} from "./gef-common.js";
import {
  getTextValue,
  selectTexts,
  processCommonFields,
  type GEFHeadersMap,
} from "./gef-common.js";
import {
  getMeasurementTextKey,
  getMeasurementVarKey,
} from "./gef-measurement-mappings.js";
import { parseGefBoreHeaders } from "./gef-schemas.js";
import type {
  MeasurementText,
  MeasurementVar,
  GefBoreHeaders,
  SpecimenText,
  SpecimenVar,
} from "./gef-schemas.js";
import type { GefWarning } from "./gef-warnings.js";

export interface GefBoreData {
  fileType: "BORE";
  layers: Array<BoreLayer>;
  headers: GefBoreHeaders;
  warnings: Array<GefWarning>;
  processed: ProcessedBoreMetadata;
}

export interface StandardizedCode {
  description: string;
  descriptionNl: string;
  code: string;
}

export function findBoreMeasurementVariable(id: number) {
  return boreMeasurementVariables[id];
}

function findBoreMeasurementTextVariable(id: number) {
  return boreMeasurementTextVariables[id];
}

/**
 * Decode a standardized code for a BORE measurement text variable
 */
function decodeBoreMeasurementText(
  text: MeasurementText,
): Pick<ProcessedText, "value" | "decoded"> {
  const codes = findBoreMeasurementTextVariable(text.id)?.standardizedCodes;
  const value = getTextValue(text, codes);
  const code = codes?.find((c) => c.code.toLowerCase() === value.toLowerCase());
  return {
    value,
    decoded: code ? `${code.description} (${code.code})` : undefined,
  };
}

// =============================================================================
// BORE Metadata Processing
// =============================================================================

/**
 * Process BORE-specific metadata (MEASUREMENTVAR, MEASUREMENTTEXT)
 * BORE files use different ID schemes than CPT files
 */
export function processBoreMetadata(
  filename: string,
  headers: GefBoreHeaders,
): ProcessedBoreMetadata {
  const common = processCommonFields(filename, "BORE", headers);

  return {
    ...common,
    fileType: "BORE",
    specimens: parseGefBoreSpecimens(headers),
    children: headers.CHILD ?? [],
    measurements: processBoreMeasurementVar(headers.MEASUREMENTVAR),
    texts: processBoreMeasurementText(headers.MEASUREMENTTEXT),
    userDefined: selectTexts(
      headers.MEASUREMENTTEXT,
      (id) => !(id in boreMeasurementTextVariables),
    ),
  };
}

function processBoreMeasurementVar(
  MEASUREMENTVAR: Array<MeasurementVar> | undefined,
) {
  const measurements: Record<string, ProcessedMeasurement> = {};

  if (MEASUREMENTVAR) {
    for (const mv of MEASUREMENTVAR) {
      const varInfo = boreMeasurementVariables[mv.id];
      if (!varInfo) {
        continue;
      }

      // Skip if value is undefined (missing value indicated by "-" in GEF file)
      if (mv.value === undefined) {
        continue;
      }

      const measurementVarKey = getMeasurementVarKey(
        mv.id,
        boreMeasurementVariables,
      );

      if (measurementVarKey) {
        measurements[measurementVarKey] = {
          value: mv.value,
          unit: mv.unit,
          metadata: {
            id: mv.id,
            category: varInfo.category,
            description: varInfo.description,
          },
        };
      }
    }
  }
  return measurements;
}

function processBoreMeasurementText(
  MEASUREMENTTEXT: Array<MeasurementText> | undefined,
) {
  // Process all MEASUREMENTTEXT values using BORE-specific metadata
  const texts: Record<string, ProcessedText> = {};

  if (MEASUREMENTTEXT) {
    for (const mt of MEASUREMENTTEXT) {
      const textInfo = boreMeasurementTextVariables[mt.id];
      if (!textInfo) {
        continue;
      }

      const measurementVarKey = getMeasurementTextKey(
        mt.id,
        boreMeasurementTextVariables,
      );

      if (measurementVarKey) {
        const { value, decoded } = decodeBoreMeasurementText(mt);
        texts[measurementVarKey] = {
          value,
          decoded,
          metadata: {
            id: mt.id,
            category: textInfo.category,
            description: textInfo.description,
            required: textInfo.required,
          },
        };
      }
    }
  }

  return texts;
}

// Bore layer data structure
export interface BoreLayer {
  depthTop: number;
  depthBottom: number;
  soilCode: string;
  additionalCodes: Array<string>;
  /** Structured NEN 5104 decomposition of `soilCode` (main soil + graded admixtures). */
  soil: SoilCode;
  /**
   * Decoded Dutch description of the whole layer: `soilCode` plus the coded
   * `additionalCodes` (colours, layering, qualifiers). Excludes the free-text
   * driller's remark, which stays in `description`.
   */
  soilText: string;
  /** The codes of the layer by the characteristic they describe */
  details: BoreLayerDetails;
  description?: string;
  // Numeric properties (may be null/void)
  /**
   * As in the file. #COLUMNINFO says mm, but files are known to give µm: 270
   * can only be µm, as sand is 0.063-2 mm.
   */
  sandMedian?: number | null;
  gravelMedian?: number | null;
  clayPercent?: number | null;
  siltPercent?: number | null;
  sandPercent?: number | null;
  gravelPercent?: number | null;
  organicPercent?: number | null;
  /** Columns that are not in the spec, which a file may add */
  userDefined: Array<UserDefinedValue>;
}

export interface UserDefinedValue {
  name: string;
  unit: string;
  quantityNumber: number;
  value: number | null;
}

/**
 * Format a specimen code by looking it up in the provided code list
 * Returns the description in the specified language if found, the original code if not in list, or undefined if code is undefined
 */
export function formatSpecimenCode(
  code: string | undefined,
  codeList: ReadonlyArray<SpecimenCode>,
  language: "nl" | "en" = "nl",
): string | undefined {
  if (!code) {
    return undefined;
  }
  const found = codeList.find((c) => c.code === code);
  return found ? found[language] : code;
}

// Specimen data structure for bore files
export interface BoreSpecimen {
  specimenNumber: number; // k (1-200)
  /** null when the file does not give it */
  depthTop: number | null;
  depthBottom: number | null;
  // Numerical properties from SPECIMENVAR
  diameterMonster?: number | null;
  diameterMonstersteekapparaat?: number | null;
  // Text properties from SPECIMENTEXT
  monstercode?: string;
  monsterdatum?: string;
  monstertijd?: string;
  geroerdOngeroerd?: string;
  monstersteekapparaat?: string;
  dikDunwandig?: string;
  monstermethode?: string;
  // Remarks (SPECIMENTEXT 1-5)
  remarks?: Array<string>;
}

// N + Offsets for SPECIMENVAR IDs
const specimenVarOffsets = {
  depthTop: 4,
  depthBottom: 5,
  diameterMonster: 6,
  diameterMonstersteekapparaat: 7,
} as const;

const propertiesPerSpecimen = 7;

function getSpecimenVarId(
  k: number,
  property: keyof typeof specimenVarOffsets,
): number {
  return specimenVarOffsets[property] + propertiesPerSpecimen * k;
}

// The spec has ids for this many
const MAX_SPECIMENS = 200;

/** The specimen that a SPECIMENVAR or SPECIMENTEXT id is about; 0 if none */
function getSpecimenNumber(id: number): number {
  return Math.max(0, Math.floor((id - 4) / propertiesPerSpecimen));
}

// N + Offsets for SPECIMENTEXT IDs
const specimentTextOffsets = {
  monstercode: 4,
  monsterdatum: 5,
  monstertijd: 6,
  geroerdOngeroerd: 7,
  monstersteekapparaat: 8,
  dikDunwandig: 9,
  monstermethode: 10,
} as const;

const nrOfSpecimenTextProperties = 7;

function getSpecimenTextId(
  k: number,
  property: keyof typeof specimentTextOffsets,
): number {
  return specimentTextOffsets[property] + nrOfSpecimenTextProperties * k;
}

export function parseGefBoreData(
  dataString: string,
  headersMap: GEFHeadersMap,
): {
  layers: Array<BoreLayer>;
  /** Records in the data block, including any left out of `layers` */
  recordCount: number;
  headers: GefBoreHeaders;
  warnings: Array<GefWarning>;
} {
  const headers = parseGefBoreHeaders(headersMap);
  const columnSeparator = headers.COLUMNSEPARATOR ?? ";";
  const columnInfo = headers.COLUMNINFO ?? [];
  const warnings: Array<GefWarning> = [];

  // Per GEF spec: default record separator is CR/LF
  // Handle both \r\n (CR/LF) and \n (LF) for cross-platform compatibility
  const recordSeparator = headers.RECORDSEPARATOR ?? /\r?\n/;
  const records = dataString
    .split(recordSeparator)
    .map((r) => r.trim())
    .filter((r) => r.length > 0);

  // Track line numbers for better error messages
  const recordLineNumbers: Array<number> = [];
  let currentLine = 1;
  for (const record of records) {
    recordLineNumbers.push(currentLine);
    // Count newlines in this record to track line progression
    currentLine += (record.match(/\n/g) ?? []).length + 1;
  }

  const voidValuesMap = new Map(
    headers.COLUMNVOID?.map(({ columnNumber, voidValue }) => [
      columnNumber,
      voidValue,
    ]) ?? [],
  );

  const layers: Array<BoreLayer> = records.map((record, recordIndex) => {
    const lineNumber = recordLineNumbers[recordIndex] ?? 0;
    const parts = record.split(columnSeparator).map((p) => p.trim());

    // Parse numeric columns (first N columns based on COLUMNINFO) with Zod validation
    const columnValues = parts.slice(0, columnInfo.length).map((val, index) => {
      // An empty field is a missing value
      if (val === "") {
        return null;
      }

      // Try to parse as number using Zod
      const result = z.coerce.number().safeParse(val);

      if (!result.success) {
        // Collect warning for invalid value
        const colName = columnInfo[index]?.name ?? `column ${index + 1}`;
        warnings.push({
          type: "invalidNumber",
          line: lineNumber,
          record: recordIndex + 1,
          column: colName,
          rawValue: val,
        });
        return null;
      }

      // Check if this is a void value
      const voidValue = voidValuesMap.get(index + 1);
      if (result.data === voidValue) {
        return null;
      }

      return result.data;
    });

    // Parse text columns (remaining parts, strip quotes)
    const textParts = parts
      .slice(columnInfo.length)
      .filter((t) => t !== "")
      .map((t) => t.replace(/^'|'$/g, "").trim());

    // Helper to find column value by quantity number
    const getValueByQuantity = (quantityNumber: number): number | null => {
      const idx = columnInfo.findIndex(
        (c) => c.quantityNumber === quantityNumber,
      );
      return idx >= 0 ? (columnValues[idx] ?? null) : null;
    };

    // Find required depth columns by quantity number
    const depthTopIdx = columnInfo.findIndex(
      (c) =>
        c.quantityNumber === BORE_LAYER_QUANTITY.DEPTH_TOP ||
        c.name.toLowerCase().includes("bovenkant"),
    );
    const depthBottomIdx = columnInfo.findIndex(
      (c) =>
        c.quantityNumber === BORE_LAYER_QUANTITY.DEPTH_BOTTOM ||
        c.name.toLowerCase().includes("onderkant"),
    );

    // Default to columns 0 and 1 if not found. A layer without a depth is left
    // out below, with a warning.
    const topIndex = depthTopIdx >= 0 ? depthTopIdx : 0;
    const bottomIndex = depthBottomIdx >= 0 ? depthBottomIdx : 1;
    const depthTop = columnValues[topIndex] ?? Number.NaN;
    const depthBottom = columnValues[bottomIndex] ?? Number.NaN;

    const specQuantities = new Set<number>(Object.values(BORE_LAYER_QUANTITY));
    const userDefined = columnInfo
      .map(({ name, unit, quantityNumber }, index) => ({
        name,
        unit,
        quantityNumber,
        value: columnValues[index] ?? null,
      }))
      .filter(
        ({ quantityNumber }, index) =>
          !specQuantities.has(quantityNumber) &&
          index !== topIndex &&
          index !== bottomIndex,
      );

    const { soilCode, additionalCodes, soil, soilText, details, remark } =
      decodeBoreLayer(textParts);

    return {
      depthTop,
      depthBottom,
      soilCode,
      additionalCodes,
      soil,
      soilText,
      details,
      description: remark,
      // Optional layer characteristics - use quantity numbers from Table 2.18
      clayPercent: getValueByQuantity(BORE_LAYER_QUANTITY.CLAY_PERCENT),
      siltPercent: getValueByQuantity(BORE_LAYER_QUANTITY.SILT_PERCENT),
      sandPercent: getValueByQuantity(BORE_LAYER_QUANTITY.SAND_PERCENT),
      gravelPercent: getValueByQuantity(BORE_LAYER_QUANTITY.GRAVEL_PERCENT),
      organicPercent: getValueByQuantity(BORE_LAYER_QUANTITY.ORGANIC_PERCENT),
      sandMedian: getValueByQuantity(BORE_LAYER_QUANTITY.SAND_MEDIAN),
      gravelMedian: getValueByQuantity(BORE_LAYER_QUANTITY.GRAVEL_MEDIAN),
      userDefined,
    };
  });

  const validLayers = layers.filter((layer, index) => {
    const lineNumber = recordLineNumbers[index] ?? 0;

    // Check for missing or unreadable depths
    if (Number.isNaN(layer.depthTop) || Number.isNaN(layer.depthBottom)) {
      warnings.push({
        type: "invalidDepth",
        line: lineNumber,
        record: index + 1,
        depthTop: layer.depthTop,
        depthBottom: layer.depthBottom,
      });
      return false;
    }

    // Check for inverted depth values
    if (layer.depthBottom < layer.depthTop) {
      warnings.push({
        type: "invertedDepth",
        line: lineNumber,
        record: index + 1,
        depthTop: layer.depthTop,
        depthBottom: layer.depthBottom,
      });
      return false;
    }

    return true;
  });

  return {
    layers: validLayers,
    recordCount: records.length,
    headers,
    warnings,
  };
}

/** Warn about each specimen without a top or bottom depth */
export function checkSpecimenDepths(
  filename: string,
  specimens: Array<BoreSpecimen>,
): Array<GefWarning> {
  return specimens.flatMap((specimen) => {
    const missing = (["depthTop", "depthBottom"] as const).filter(
      (key) => specimen[key] === null,
    );
    return missing.length > 0
      ? [
          {
            type: "missingSpecimenDepth" as const,
            filename,
            specimenNumber: specimen.specimenNumber,
            missing,
          },
        ]
      : [];
  });
}

export function parseGefBoreSpecimens(
  headers: GefBoreHeaders,
): Array<BoreSpecimen> {
  const specimenVars = headers.SPECIMENVAR ?? [];
  const specimenTexts = headers.SPECIMENTEXT ?? [];

  // SPECIMENVAR id 1 declares the number of specimens, but it can be missing or
  // too low, so those with a value of their own are listed as well
  const declared = specimenVars.find((v) => v.id === 1)?.value ?? 0;
  const withValue = new Set(
    [...specimenVars, ...specimenTexts]
      .filter(
        ({ value }) => value !== undefined && !["", "-"].includes(`${value}`),
      )
      .map(({ id }) => getSpecimenNumber(id)),
  );
  const specimenNumbers = Array.from(
    { length: MAX_SPECIMENS },
    (_, index) => index + 1,
  ).filter((k) => k <= declared || withValue.has(k));

  const varMap = new Map<number, SpecimenVar>();
  for (const v of specimenVars) {
    varMap.set(v.id, v);
  }

  const textMap = new Map<number, SpecimenText>();
  for (const t of specimenTexts) {
    textMap.set(t.id, t);
  }

  // SPECIMENTEXT ids 1-5 are reserved for general remarks (apply to all specimens)
  const remarks = Array.from(
    { length: 5 },
    (_, i) => textMap.get(i + 1)?.value,
  ).filter((d): d is string => Boolean(d));

  const codeOf = (
    text: SpecimenText | undefined,
    codes: ReadonlyArray<SpecimenCode>,
  ) => (text ? getTextValue(text, codes) : undefined);

  const specimens: Array<BoreSpecimen> = [];

  for (const k of specimenNumbers) {
    const depthTopVar = varMap.get(getSpecimenVarId(k, "depthTop"));
    const depthBottomVar = varMap.get(getSpecimenVarId(k, "depthBottom"));
    const diameterMonsterVar = varMap.get(
      getSpecimenVarId(k, "diameterMonster"),
    );
    const diameterApparaatVar = varMap.get(
      getSpecimenVarId(k, "diameterMonstersteekapparaat"),
    );

    const monstercodeText = textMap.get(getSpecimenTextId(k, "monstercode"));
    const monsterdatumText = textMap.get(getSpecimenTextId(k, "monsterdatum"));
    const monstertijdText = textMap.get(getSpecimenTextId(k, "monstertijd"));
    const geroerdText = textMap.get(getSpecimenTextId(k, "geroerdOngeroerd"));
    const monstersteekapparaatText = textMap.get(
      getSpecimenTextId(k, "monstersteekapparaat"),
    );
    const dikDunwandigText = textMap.get(getSpecimenTextId(k, "dikDunwandig"));
    const monstermethodeText = textMap.get(
      getSpecimenTextId(k, "monstermethode"),
    );

    const specimen: BoreSpecimen = {
      specimenNumber: k,
      depthTop: depthTopVar?.value ?? null,
      depthBottom: depthBottomVar?.value ?? null,
      diameterMonster: diameterMonsterVar?.value ?? null,
      diameterMonstersteekapparaat: diameterApparaatVar?.value ?? null,
      monstercode: monstercodeText?.value,
      monsterdatum: monsterdatumText?.value,
      monstertijd: monstertijdText?.value,
      geroerdOngeroerd: codeOf(geroerdText, SPECIMEN_CODES.geroerd),
      monstersteekapparaat: codeOf(
        monstersteekapparaatText,
        SPECIMEN_CODES.monstersteekapparaat,
      ),
      dikDunwandig: codeOf(dikDunwandigText, SPECIMEN_CODES.dikDunwandig),
      monstermethode: codeOf(monstermethodeText, SPECIMEN_CODES.monstermethode),
      // General remarks (SPECIMENTEXT 1-5) included in all specimens
      remarks: remarks.length > 0 ? remarks : undefined,
    };

    specimens.push(specimen);
  }

  return specimens;
}
