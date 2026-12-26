import type { GefFileType, GEFHeadersMap } from "./gef-common.js";
import type { GefWarning, RequiredHeader } from "./gef-warnings.js";

interface RequiredItems {
  headers: ReadonlyArray<RequiredHeader>;
  /** #MEASUREMENTTEXT ids and what they hold */
  texts: Readonly<Record<number, string>>;
  /** #MEASUREMENTVAR ids and what they hold */
  variables: Readonly<Record<number, string>>;
}

// ZID and XYID are left out: they have checks of their own, for every file type.
const COMMON_HEADERS = [
  "GEFID",
  "COLUMN",
  "COLUMNINFO",
  "COMPANYID",
  "FILEDATE",
  "FILEOWNER",
  "LASTSCAN",
  "PROJECTID",
  "REPORTCODE",
  "TESTID",
] as const;

/** Compulsory items per report type (the bold items in the GEF specs) */
const REQUIRED: Record<GefFileType, RequiredItems> = {
  // GEF-CPT-Report 1.0.0, section 3.1
  CPT: { headers: COMMON_HEADERS, texts: {}, variables: {} },
  // GEF-DISS-Report 1.0.0, section 3.1
  DISS: {
    headers: [...COMMON_HEADERS, "PARENT"],
    texts: {
      4: "Cone type and serial number",
      5: "Mass and geometry of probe apparatus, including anchoring",
      6: "Applied standard, including class",
      9: "Fixed horizontal level",
    },
    variables: {
      1: "Nominal surface area of cone tip",
      3: "Net surface area quotient of cone tip",
      12: "Type of cone penetration test",
      13: "Pre-excavated depth",
    },
  },
  // GEF-BORE-Report 1.0.0, Tabel 2.1
  BORE: {
    headers: [
      ...COMMON_HEADERS,
      "COLUMNTEXT",
      "COLUMNSEPARATOR",
      "RECORDSEPARATOR",
      "MEASUREMENTCODE",
    ],
    texts: { 9: "Fixed horizontal level" },
    variables: {},
  },
};

/** GEF-CPT-Report 1.1.0 made the fixed horizontal level compulsory */
const CPT_1_1_TEXTS = { 9: "Fixed horizontal level" };

/** GEF-BORE-Report 1.0.0, Tabel 2.3: also compulsory under NEN 5104 */
const BORE_NEN5104_TEXTS = {
  3: "Place name",
  5: "Date of borehole description",
  6: "Person who described the layers",
  13: "Drilling company",
  16: "Date of drilling",
  31: "Drilling method",
};

function getRequiredTexts(
  fileType: GefFileType,
  headersMap: GEFHeadersMap,
): Readonly<Record<number, string>> {
  const { texts } = REQUIRED[fileType];

  if (fileType === "CPT") {
    const [, major, minor] =
      headersMap.get("REPORTCODE")?.[0] ??
      headersMap.get("PROCEDURECODE")?.[0] ??
      [];
    const isAtLeast11 =
      Number(major) > 1 || (Number(major) === 1 && Number(minor) >= 1);
    return isAtLeast11 ? CPT_1_1_TEXTS : texts;
  }

  if (fileType === "BORE") {
    const measurementCode = headersMap.get("MEASUREMENTCODE")?.[0]?.[0] ?? "";
    return /NEN\s*5104/i.test(measurementCode)
      ? { ...texts, ...BORE_NEN5104_TEXTS }
      : texts;
  }

  return texts;
}

function hasHeader(headersMap: GEFHeadersMap, header: string): boolean {
  // "#COLUMNSEPARATOR= ," arrives as two empty values, so an entry with
  // several values counts as filled in
  return (
    headersMap
      .get(header)
      ?.some((entry) => entry.length > 1 || (entry[0] ?? "").trim() !== "") ??
    false
  );
}

function getIds(headersMap: GEFHeadersMap, header: string): Set<number> {
  return new Set(headersMap.get(header)?.map((entry) => Number(entry[0])));
}

/** Warn about each compulsory item of the file's report type that is missing */
export function checkRequiredItems(
  filename: string,
  fileType: GefFileType,
  headersMap: GEFHeadersMap,
): Array<GefWarning> {
  const warnings: Array<GefWarning> = [];

  for (const header of REQUIRED[fileType].headers) {
    // Files from before GEF-CPT-Report 1.1.0 name their report type in
    // #PROCEDURECODE
    const isPresent =
      hasHeader(headersMap, header) ||
      (header === "REPORTCODE" && hasHeader(headersMap, "PROCEDURECODE"));
    if (!isPresent) {
      warnings.push({ type: "missingHeader", header, filename });
    }
  }

  const textIds = getIds(headersMap, "MEASUREMENTTEXT");
  const texts = getRequiredTexts(fileType, headersMap);
  for (const [id, description] of Object.entries(texts)) {
    if (!textIds.has(Number(id))) {
      warnings.push({
        type: "missingMeasurementText",
        filename,
        id: Number(id),
        description,
      });
    }
  }

  const variableIds = getIds(headersMap, "MEASUREMENTVAR");
  const { variables } = REQUIRED[fileType];
  for (const [id, description] of Object.entries(variables)) {
    if (!variableIds.has(Number(id))) {
      warnings.push({
        type: "missingMeasurementVar",
        filename,
        id: Number(id),
        description,
      });
    }
  }

  return warnings;
}
