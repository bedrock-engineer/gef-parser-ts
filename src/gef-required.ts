import type { GefFileType } from "./gef-common.js";
import type {
  GefBoreHeaders,
  GefCptHeaders,
  GefDissHeaders,
} from "./gef-schemas.js";
import { getReportCode } from "./gef-schemas.js";
import type { GefWarning } from "./gef-warnings.js";

type Headers = Partial<GefCptHeaders & GefBoreHeaders & GefDissHeaders>;

interface RequiredItem {
  header: keyof Headers;
  /** For #MEASUREMENTTEXT and #MEASUREMENTVAR: which one, and what it holds */
  id?: number;
  description?: string;
  /** Only required when this holds */
  when?: (headers: Headers) => boolean;
}

// GEF-CPT-Report 1.1.0 made the fixed horizontal level compulsory
const isCpt11 = (headers: Headers) => {
  const { major = 0, minor = 0 } = getReportCode(headers) ?? {};
  return major > 1 || (major === 1 && minor >= 1);
};

const isNen5104 = ({ MEASUREMENTCODE }: Headers) =>
  /NEN\s*5104/i.test(MEASUREMENTCODE?.code ?? "");

// The report types share the numbers of these texts
const LOCAL_SYSTEM: ReadonlyArray<RequiredItem> = [
  {
    header: "MEASUREMENTTEXT",
    id: 7,
    description: "Own coordinate system",
    when: ({ XYID }) => XYID?.coordinateSystem === "00000",
  },
  {
    header: "MEASUREMENTTEXT",
    id: 8,
    description: "Own reference level",
    when: ({ ZID }) => ZID?.code === "00000",
  },
];

// Section 3.7: only with inclination in X and Y direction (quantities 21, 22)
const hasInclinationXY = ({ COLUMNINFO = [] }: Headers) =>
  COLUMNINFO.some(({ quantityNumber }) => [21, 22].includes(quantityNumber));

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

// ZID and XYID are left out: they have checks of their own, for every file type.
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
  {
    header: "REPORTCODE",
    // GEF-CPT-Report 1.0.0 used #PROCEDURECODE for this
    when: (headers) => !getReportCode(headers),
  },
  ...LOCAL_SYSTEM,
];

/** Compulsory items per report type (the bold items in the GEF specs) */
const REQUIRED: Record<GefFileType, ReadonlyArray<RequiredItem>> = {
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

/** Warn about each compulsory item of the file's report type that is missing */
export function checkRequiredItems(
  filename: string,
  fileType: GefFileType,
  headers: Headers,
): Array<GefWarning> {
  const isPresent = ({ header, id }: RequiredItem) => {
    if (id === undefined) {
      return headers[header] !== undefined && headers[header] !== "";
    }
    const items =
      header === "MEASUREMENTTEXT"
        ? headers.MEASUREMENTTEXT
        : headers.MEASUREMENTVAR;
    return items?.some((item) => item.id === id) ?? false;
  };

  return REQUIRED[fileType]
    .filter((item) => (item.when?.(headers) ?? true) && !isPresent(item))
    .map(({ header, id, description }) => ({
      type: "missingRequiredItem",
      filename,
      header,
      id,
      description,
    }));
}
