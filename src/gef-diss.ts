import {
  buildColumnMap,
  checkColumnMinMax,
  checkDuplicateQuantities,
  hasColumnText,
  parseGefRecords,
  processCommonFields,
  type GEFHeadersMap,
  type ProcessedMeasurement,
  type ProcessedDissMetadata,
  type ProcessedText,
} from "./gef-common.js";
import {
  getMeasurementTextKey,
  getMeasurementVarKey,
} from "./gef-measurement-mappings.js";
import {
  parseGefDissHeaders,
  type ColumnInfo,
  type GefDissHeaders,
} from "./gef-schemas.js";
import {
  cptMeasurementVariables,
  cptMeasurementTextVariables,
  dissColumnQuantities,
} from "./gef-cpt-spec.js";
import { decodeMeasurementText } from "./gef-cpt.js";
import type { GefWarning } from "./gef-warnings.js";

export type DissRow = Record<string, number | string | null>;

export interface GefDissData {
  fileType: "DISS";
  data: Array<DissRow>;
  headers: GefDissHeaders;
  columnInfo: Array<ColumnInfo>;
  warnings: Array<GefWarning>;
  processed: ProcessedDissMetadata;
}

export function parseGefDissData(
  dataString: string,
  headersMap: GEFHeadersMap,
) {
  const headers = parseGefDissHeaders(headersMap);

  const columnSeparator = headers.COLUMNSEPARATOR ?? /\s+/;
  const recordSeparator = headers.RECORDSEPARATOR ?? /\r?\n/;
  const columnInfo = headers.COLUMNINFO ?? [];

  const voidValuesMap = new Map(
    headers.COLUMNVOID?.map(({ columnNumber, voidValue }) => [
      columnNumber,
      voidValue,
    ]) ?? [],
  );

  const { rows, warnings } = parseGefRecords(dataString, {
    columnSeparator,
    recordSeparator,
    columnInfo,
    voidValues: voidValuesMap,
    hasTextColumn: hasColumnText(headers.COLUMNTEXT),
  });
  const data = rows as Array<DissRow>;

  return {
    data,
    headers,
    columnInfo,
    warnings,
  };
}

export function processDissMetadata(
  filename: string,
  headers: GefDissHeaders,
  columnInfo: Array<ColumnInfo>,
): ProcessedDissMetadata {
  const common = processCommonFields(filename, "DISS", headers);

  const measurements: Record<string, ProcessedMeasurement> = {};
  if (headers.MEASUREMENTVAR) {
    for (const mv of headers.MEASUREMENTVAR) {
      const varInfo =
        cptMeasurementVariables[mv.id as keyof typeof cptMeasurementVariables];
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      if (!varInfo || mv.value === undefined) {
        continue;
      }
      const key = getMeasurementVarKey(mv.id, cptMeasurementVariables);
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

  const texts: Record<string, ProcessedText> = {};

  if (headers.MEASUREMENTTEXT) {
    for (const mt of headers.MEASUREMENTTEXT) {
      const textInfo =
        cptMeasurementTextVariables[
          mt.id as keyof typeof cptMeasurementTextVariables
        ];
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      if (!textInfo) {
        continue;
      }
      const measurementTextKey = getMeasurementTextKey(
        mt.id,
        cptMeasurementTextVariables,
      );
      if (measurementTextKey) {
        const decoded = decodeMeasurementText(mt.id, mt.value);
        texts[measurementTextKey] = {
          value: mt.value,
          decoded: decoded !== mt.value ? decoded : undefined,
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
  }

  return {
    ...common,
    fileType: "DISS",
    columns: buildColumnMap(columnInfo, dissColumnQuantities),
    parent: headers.PARENT,
    measurements,
    texts,
  };
}

// Columns a dissipation test must have. Any quantity of a group will do: files
// from the BRO give the time as 12 instead of 21, and one of the three pore
// pressures is enough.
const REQUIRED_COLUMNS = [
  { quantityNumbers: [21, 12], name: "Time since start of dissipation test" },
  { quantityNumbers: [2], name: "Cone resistance" },
  { quantityNumbers: [6, 5, 7], name: "Pore pressure (u1, u2 or u3)" },
];

export function generateDissWarnings(
  filename: string,
  headers: GefDissHeaders,
  data?: Array<DissRow>,
): Array<GefWarning> {
  const warnings: Array<GefWarning> = [];

  if (!headers.COLUMNINFO) {
    return warnings;
  }

  const columnInfo = headers.COLUMNINFO;

  warnings.push(
    ...checkDuplicateQuantities(filename, columnInfo, dissColumnQuantities),
  );

  for (const { quantityNumbers, name } of REQUIRED_COLUMNS) {
    const hasColumn = columnInfo.some((col) =>
      quantityNumbers.includes(col.quantityNumber),
    );
    if (!hasColumn) {
      warnings.push({
        type: "missingRequiredColumn",
        filename,
        quantityNumber: quantityNumbers[0] ?? 0,
        quantityName: name,
      });
    }
  }

  warnings.push(
    ...checkColumnMinMax(headers.COLUMNMINMAX, data, columnInfo, filename),
  );

  return warnings;
}
