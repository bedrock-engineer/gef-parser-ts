import type { GefType } from "./types.js";

/** When an item is compulsory, if not always */
export type RequiredCondition =
  /** #XYID has code 00000 */
  | "localCoordinateSystem"
  /** #ZID has code 00000 */
  | "localHeightSystem"
  /** GEF-CPT-Report 1.1.0 or later, which made the item compulsory */
  | "fromVersion1_1"
  /** Inclination in X or Y direction, quantities 21 and 22 (section 3.7) */
  | "inclinationXY"
  /** #MEASUREMENTCODE says that the layers are described by NEN 5104 */
  | "nen5104";

export interface RequiredItem {
  header: string;
  /** For #MEASUREMENTTEXT and #MEASUREMENTVAR: which one, and what it holds */
  id?: number;
  description?: string;
  /** Only compulsory in this case */
  when?: RequiredCondition | undefined;
}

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
  text(7, "Own coordinate system", "localCoordinateSystem"),
  text(8, "Own reference level", "localHeightSystem"),
];

/** Compulsory items per report type (the bold items in the GEF specs) */
export const REQUIRED_ITEMS: Record<GefType, ReadonlyArray<RequiredItem>> = {
  // GEF-CPT-Report, section 3.1
  CPT: [
    ...COMMON,
    text(9, "Fixed horizontal level", "fromVersion1_1"),
    text(
      44,
      "Orientation of X axis of inclination measurement",
      "inclinationXY",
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
    text(3, "Place name", "nen5104"),
    text(5, "Date of borehole description", "nen5104"),
    text(6, "Person who described the layers", "nen5104"),
    text(13, "Drilling company", "nen5104"),
    text(16, "Date of drilling", "nen5104"),
    text(31, "Drilling method", "nen5104"),
  ],
};

export interface RequiredColumn {
  quantity: number;
  /** Quantities that will do as well */
  alternatives?: ReadonlyArray<number>;
  description: string;
}

/** Compulsory columns per report type */
export const REQUIRED_COLUMNS: Record<
  GefType,
  ReadonlyArray<RequiredColumn>
> = {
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
