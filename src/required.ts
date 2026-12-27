import { getReport, type GefSource } from "./common.js";
import { isFilledIn, toNumber, type GefHeader } from "./header.js";

export type GefType = "CPT" | "BORE" | "DISS";

interface RequiredItem {
  header: string;
  /** For #MEASUREMENTTEXT and #MEASUREMENTVAR: which one, and what it holds */
  id?: number;
  description?: string;
  /** Only required when this holds */
  when?: ((header: GefHeader) => boolean) | undefined;
}

// GEF-CPT-Report 1.1.0 made the fixed horizontal level compulsory
const isCpt11 = (header: GefHeader) => {
  const { major = 0, minor = 0 } = getReport(header)?.version ?? {};
  return major > 1 || (major === 1 && minor >= 1);
};

const isNen5104 = ({ MEASUREMENTCODE }: GefHeader) =>
  /NEN\s*5104/i.test(MEASUREMENTCODE?.code ?? "");

// Section 3.7: only with inclination in X and Y direction (quantities 21, 22)
const hasInclinationXY = ({ COLUMNINFO }: GefHeader) =>
  COLUMNINFO.some(({ quantity }) => quantity === 21 || quantity === 22);

const text = (
  id: number,
  description: string,
  when?: RequiredItem["when"],
): RequiredItem => ({ header: "MEASUREMENTTEXT", id, description, when });

const variable = (id: number, description: string): RequiredItem => ({
  header: "MEASUREMENTVAR",
  id,
  description,
});

const COMMON: ReadonlyArray<RequiredItem> = [
  { header: "GEFID" },
  { header: "COLUMN" },
  { header: "COLUMNINFO" },
  { header: "COMPANYID" },
  { header: "FILEDATE" },
  { header: "FILEOWNER" },
  { header: "LASTSCAN" },
  { header: "PROJECTID" },
  { header: "TESTID" },
  { header: "XYID" },
  { header: "ZID" },
  // The report types share the numbers of these texts
  text(7, "Own coordinate system", ({ XYID }) => XYID?.code === "00000"),
  text(8, "Own reference level", ({ ZID }) => ZID?.code === "00000"),
];

/** Compulsory items per report type (the bold items in the GEF specs) */
const REQUIRED: Record<GefType, ReadonlyArray<RequiredItem>> = {
  // GEF-CPT-Report, section 3.1
  CPT: [
    ...COMMON,
    text(9, "Fixed horizontal level", isCpt11),
    text(
      44,
      "Orientation of X axis of inclination measurement",
      hasInclinationXY,
    ),
  ],
  // GEF-DISS-Report 1.0.0, section 3.1
  DISS: [
    ...COMMON,
    { header: "PARENT" },
    text(4, "Cone type and serial number"),
    text(5, "Mass and geometry of probe apparatus, including anchoring"),
    text(6, "Applied standard, including class"),
    text(9, "Fixed horizontal level"),
    variable(1, "Nominal surface area of cone tip"),
    variable(3, "Net surface area quotient of cone tip"),
    variable(12, "Type of cone penetration test"),
    variable(13, "Pre-excavated depth"),
  ],
  // GEF-BORE-Report 1.0.0, Tabel 2.1 and (under NEN 5104) Tabel 2.3. Text 9
  // (fixed horizontal level) is left out: files from DINO don't have it.
  BORE: [
    ...COMMON,
    { header: "COLUMNTEXT" },
    { header: "COLUMNSEPARATOR" },
    { header: "RECORDSEPARATOR" },
    { header: "MEASUREMENTCODE" },
    text(3, "Place name", isNen5104),
    text(5, "Date of borehole description", isNen5104),
    text(6, "Person who described the layers", isNen5104),
    text(13, "Drilling company", isNen5104),
    text(16, "Date of drilling", isNen5104),
    text(31, "Drilling method", isNen5104),
  ],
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
  for (const { header, id, description, when } of REQUIRED[type]) {
    const name = id === undefined ? header : `${header} ${id}`;
    if (!present.has(name) && (when?.(raw.header) ?? true)) {
      warn({ type: "missingRequiredItem", header, id, description });
    }
  }
}

interface RequiredColumn {
  quantity: number;
  /** Quantities that will do as well */
  alternatives?: ReadonlyArray<number>;
  description: string;
}

const REQUIRED_COLUMNS: Record<GefType, ReadonlyArray<RequiredColumn>> = {
  CPT: [
    { quantity: 1, description: "Penetration length" },
    { quantity: 2, description: "Cone resistance" },
  ],
  DISS: [
    {
      quantity: 21,
      // In files from the BRO
      alternatives: [12],
      description: "Time since start of dissipation test",
    },
    { quantity: 2, description: "Cone resistance" },
    {
      quantity: 6,
      alternatives: [5, 7],
      description: "Pore pressure (u1, u2 or u3)",
    },
  ],
  BORE: [
    { quantity: 1, description: "Depth of the top of the layer" },
    { quantity: 2, description: "Depth of the bottom of the layer" },
  ],
};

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
