import { z } from "zod";
import type { $ZodIssue } from "zod/v4/core";
import type { GEFHeadersMap } from "./gef-common.js";

const stringArray = z.array(z.string().trim());

const coordinateSystemCodes = [
  "00000",
  "00001",
  "01000",
  "31000",
  "31001",
  "31002",
  "32000",
  "49000",
] as const;

export const COORDINATE_SYSTEMS = {
  "00000": {
    epsg: null,
    name: "Lokaal coördinatensysteem",
    nameEn: "Local coordinate system (self-defined)",
    country: "N/A",
  },
  "00001": {
    epsg: "EPSG:4326",
    name: "Geografisch coördinatensysteem",
    nameEn: "Geographic coordinate system (WGS 84)",
    country: "International",
  },
  "01000": {
    epsg: null, // SPCS has many zones, would need specific zone
    name: "State Plane Coordinate System",
    nameEn: "State Plane Coordinate System",
    country: "USA",
  },
  "31000": {
    epsg: "EPSG:28992",
    proj4def:
      "+proj=sterea +lat_0=52.15616055555555 +lon_0=5.38763888888889 +k=0.9999079 +x_0=155000 +y_0=463000 +ellps=bessel +towgs84=565.417,50.3319,465.552,-0.398957,0.343988,-1.8774,4.0725 +units=m +no_defs",
    name: "Rijksdriehoekscoördinaten",
    nameEn: "Dutch National Grid",
    country: "Netherlands",
  },
  "31001": {
    // The GEF spec's "UTM-3N": ED50, central meridian 3°E. Datum shift is
    // EPSG:1311, the common one for the North Sea.
    epsg: "EPSG:23031",
    proj4def:
      "+proj=utm +zone=31 +ellps=intl +towgs84=-89.5,-93.8,-123.1,0,0,-0.156,1.2 +units=m +no_defs",
    name: "ED50 / UTM zone 31N",
    nameEn: "ED50 / UTM zone 31N",
    country: "International",
  },
  "31002": {
    // The GEF spec's "UTM-9N": the 9 is the central meridian (9°E), not the zone
    epsg: "EPSG:23032",
    proj4def:
      "+proj=utm +zone=32 +ellps=intl +towgs84=-89.5,-93.8,-123.1,0,0,-0.156,1.2 +units=m +no_defs",
    name: "ED50 / UTM zone 32N",
    nameEn: "ED50 / UTM zone 32N",
    country: "International",
  },
  "32000": {
    epsg: "EPSG:31370",
    proj4def:
      "+proj=lcc +lat_0=90 +lon_0=4.36748666666667 +lat_1=51.1666672333333 +lat_2=49.8333339 +x_0=150000.013 +y_0=5400088.438 +ellps=intl +towgs84=-106.8686,52.2978,-103.7239,0.3366,-0.457,1.8422,-1.2747 +units=m +no_defs",
    name: "Belge 1972 / Belgian Lambert 72",
    nameEn: "Belgian Lambert 72",
    country: "Belgium",
  },
  "49000": {
    epsg: "EPSG:31467",
    name: "DHDN / Gauss-Krüger zone 3",
    nameEn: "German Gauss-Krüger zone 3",
    country: "Germany",
  },
} as const;

const coordinateSystemCodeSchema = z.enum(coordinateSystemCodes);

export type CoordinateSystemCode = z.infer<typeof coordinateSystemCodeSchema>;

const heightSystemCodes = [
  "00000",
  "00001",
  "31000",
  "32000",
  "32001",
  "49000",
] as const;

export const HEIGHT_SYSTEMS = {
  "00000": {
    abbreviation: null,
    name: "Lokaal referentiesysteem",
    nameEn: "Local reference system (self-defined)",
    epsg: null,
    country: "N/A",
  },
  "00001": {
    abbreviation: "LLWS",
    name: "Low Low Water Spring",
    nameEn: "Low Low Water Spring",
    epsg: null,
    country: "International",
  },
  "31000": {
    abbreviation: "NAP",
    name: "Normaal Amsterdams Peil",
    nameEn: "Amsterdam Ordnance Datum",
    epsg: "EPSG:7415", // ETRS89 + NAP height
    country: "Netherlands",
  },
  "32000": {
    // Same datum as 32001 (EPSG:5710): 0 m is mean low water at Ostend
    abbreviation: "TAW",
    name: "Ostend Level",
    nameEn: "Ostend Height",
    epsg: "EPSG:5710",
    country: "Belgium",
  },
  "32001": {
    abbreviation: "TAW",
    name: "Tweede Algemene Waterpassing",
    nameEn: "Second General Levelling",
    epsg: "EPSG:5710", // TAW
    country: "Belgium",
  },
  "49000": {
    abbreviation: "NN",
    name: "Normalnull",
    nameEn: "Normal Null (German standard height)",
    epsg: "EPSG:5783", // DHHN92 height
    country: "Germany",
  },
} as const;

const heightSystemCodeSchema = z.enum(heightSystemCodes);

export type HeightSystemCode = z.infer<typeof heightSystemCodeSchema>;

/**
 * Restore leading zeros of a coordinate or height system code; the GEF spec
 * itself writes both "00000" and "0".
 */
export function normalizeSystemCode(code: string | undefined): string {
  const trimmed = code?.trim() ?? "";
  return /^\d+$/.test(trimmed) ? trimmed.padStart(5, "0") : trimmed;
}

/** A finite number, or undefined for an empty or non-numeric value */
function optionalNumber(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === "") {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Like optionalNumber, but negative values (invalid uncertainties) too */
function optionalUncertainty(value: string | undefined): number | undefined {
  const parsed = optionalNumber(value);
  return parsed !== undefined && parsed >= 0 ? parsed : undefined;
}

// Coordinate System
// An unknown code stays null rather than being assumed RD. Non-numeric
// coordinates make the whole XYID unusable (undefined) instead of throwing.
const xyidSchema = z.array(z.string().trim()).transform((arr) => {
  const x = optionalNumber(arr[1]);
  const y = optionalNumber(arr[2]);
  if (x === undefined || y === undefined) {
    return undefined;
  }
  return {
    coordinateSystem: coordinateSystemCodeSchema
      .nullable()
      .catch(null)
      .parse(normalizeSystemCode(arr[0])),
    x,
    y,
    deltaX: optionalUncertainty(arr[3]),
    deltaY: optionalUncertainty(arr[4]),
  };
});

export type XYID = NonNullable<z.infer<typeof xyidSchema>>;

// Height Reference System
// Unknown codes stay null rather than being assumed NAP, and a missing or
// non-numeric height stays undefined rather than being assumed 0 m. Values
// beyond code, height and deltaZ are ignored.
const zidSchema = z.array(z.string().trim()).transform((arr) => ({
  code: heightSystemCodeSchema
    .nullable()
    .catch(null)
    .parse(normalizeSystemCode(arr[0])),
  height: optionalNumber(arr[1]),
  deltaZ: optionalUncertainty(arr[2]),
}));

export type ZID = z.infer<typeof zidSchema>;

// ============================================================================
// VERSIONING
// ============================================================================

const gefIdSchema = z
  .tuple(
    [
      z.coerce.number().int().min(0),
      z.coerce.number().int().min(0),
      z.coerce.number().int().min(0),
    ],
    {
      message: "#GEFID must have 3 values: major, minor, patch (e.g., 1, 1, 0)",
    },
  )
  .transform(([major, minor, patch]) => ({
    major,
    minor,
    patch,
  }))
  .pipe(
    z.object({
      major: z.number().int().min(0),
      minor: z.number().int().min(0),
      patch: z.number().int().min(0),
    }),
  );

export type GefId = z.infer<typeof gefIdSchema>;

const reportCodeSchema = z
  .tuple([
    z.string(),
    z.coerce.number().int().min(0),
    z.coerce.number().int().min(0),
    z.coerce.number().int().min(0),
  ])
  .rest(z.string())
  .transform(([code, major, minor, patch, ...extra]) => ({
    code,
    major,
    minor,
    patch,
    extra,
  }))
  .pipe(
    z.object({
      code: z.string(),
      major: z.number().int().min(0),
      minor: z.number().int().min(0),
      patch: z.number().int().min(0),
      extra: z.array(z.string()),
    }),
  );

export type ReportCode = z.infer<typeof reportCodeSchema>;

// ============================================================================
// DATE & TIME
// ============================================================================

const dateSchema = z
  .tuple(
    [z.coerce.number().int(), z.coerce.number().int(), z.coerce.number().int()],
    {
      message: "Date must have 3 values: year, month, day (e.g., 2024, 1, 15)",
    },
  )
  .transform(([year, month, day]) => ({
    year,
    month,
    day,
  }))
  .pipe(
    z.object({
      year: z.number().int({ message: "Year must be a whole number" }),
      month: z
        .number()
        .int()
        .min(1, { message: "Month must be between 1 and 12" })
        .max(12, { message: "Month must be between 1 and 12" }),
      day: z
        .number()
        .int()
        .min(1, { message: "Day must be between 1 and 31" })
        .max(31, { message: "Day must be between 1 and 31" }),
    }),
  );

export type GefDate = z.infer<typeof dateSchema>;

const timeSchema = z
  .tuple([z.string(), z.string(), z.string()], {
    message: "Time must have 3 values: hour, minute, second (e.g., 14, 30, 0)",
  })
  .transform(([hour, minute, second]) => {
    // Handle placeholder values like "-" which are used when time is unknown
    if (hour === "-" || minute === "-" || second === "-") {
      return null;
    }
    return {
      hour: parseInt(hour),
      minute: parseInt(minute),
      second: parseInt(second),
    };
  })
  .pipe(
    z
      .object({
        hour: z
          .number()
          .int()
          .min(0, { message: "Hour must be between 0 and 23" })
          .max(23, { message: "Hour must be between 0 and 23" }),
        minute: z
          .number()
          .int()
          .min(0, { message: "Minute must be between 0 and 59" })
          .max(59, { message: "Minute must be between 0 and 59" }),
        second: z
          .number()
          .int()
          .min(0, { message: "Second must be between 0 and 59" })
          .max(59, { message: "Second must be between 0 and 59" }),
      })
      .nullable(),
  );

export type GefTime = z.infer<typeof timeSchema>;

const companyIdSchema = z.array(z.string().trim()).transform((arr) => {
  // With more than three values the number holds unescaped commas. The spec asks
  // for e.g. a VAT number, but some files have an address here.
  const hasExtra = arr.length > 3;
  return {
    name: arr[0] ?? "",
    number: hasExtra ? arr.slice(1, -1).join(", ") : arr[1],
    countryCode: hasExtra ? arr.at(-1) : arr[2],
  };
});

export type CompanyId = z.infer<typeof companyIdSchema>;

const columnInfoSchema = z
  .tuple([
    z.coerce.number().int().positive(),
    z.string().trim(),
    z.string().trim(),
    z.coerce.number().int().optional().default(0),
  ])
  .transform(([colNum, unit, name, quantityNumber]) => ({
    colNum,
    unit,
    name,
    quantityNumber,
  }))
  .pipe(
    z.object({
      colNum: z
        .number()
        .int()
        .positive({ message: "Column number must be a positive integer" }),
      unit: z.string(),
      name: z.string(),
      quantityNumber: z.number().int().min(0),
    }),
  );

export type ColumnInfo = z.infer<typeof columnInfoSchema>;

// The most columns that GEF allows
const MAX_COLUMNS = 250;

/**
 * Put the columns in the order of the data block. Their lines may be in any
 * order, and a column without a line gets a nameless one, so that the others
 * keep their own values. Without usable numbers the order of the lines is kept.
 */
function orderColumns(columns: Array<ColumnInfo>): Array<ColumnInfo> {
  const byNumber = new Map(columns.map((col) => [col.colNum, col]));
  const count = Math.max(0, ...byNumber.keys());
  if (byNumber.size < columns.length || count > MAX_COLUMNS) {
    return columns;
  }
  return Array.from({ length: count }, (_, index) => {
    const colNum = index + 1;
    return (
      byNumber.get(colNum) ?? {
        colNum,
        unit: "",
        name: `column ${colNum}`,
        quantityNumber: 0,
      }
    );
  });
}

/**
 * Give each column a name of its own, as rows are keyed by it: a second "qc" in
 * column 3 becomes "qc (3)".
 */
function withUniqueNames(columns: Array<ColumnInfo>): Array<ColumnInfo> {
  const namesInFile = new Set(columns.map(({ name }) => name));
  const used = new Set<string>();
  return columns.map((column) => {
    let { name } = column;
    while (used.has(name) || (name !== column.name && namesInFile.has(name))) {
      name = `${name} (${column.colNum})`.trim();
    }
    used.add(name);
    return { ...column, name };
  });
}

const measurementVarSchema = z
  .array(z.string().trim())
  .min(2)
  .transform((arr) => {
    const idStr = arr[0];
    const valueStr = arr[1];
    const unit = arr[2];
    // Join all remaining elements as description (handles commas in descriptions)
    const description = arr.slice(3).join(", ");

    const id = z.coerce.number().int().min(1).max(1500).parse(idStr);

    // Handle missing values
    // "-" is the standard way to indicate missing/unavailable data in GEF files
    // Empty strings should also be treated as missing (not converted to 0)
    let value: number | undefined;
    if (valueStr === "-" || valueStr === "") {
      value = undefined;
    } else {
      value = z.coerce.number().parse(valueStr);
    }

    return {
      id,
      value,
      unit: unit ?? "-",
      description: description,
    };
  });

export type MeasurementVar = z.infer<typeof measurementVarSchema>;

/**
 * Value and comment of a #MEASUREMENTTEXT or #SPECIMENTEXT, from the fields
 * after the id.
 *
 * The last field is a comment, and what comes before it is the value, which may
 * hold commas: "Wilde,W.de, beschrijver lagen". Two kinds of value are known by
 * their form, whatever follows them: dates, and the BRO's organisations, which
 * end in a KvK number and maybe a country code ("Bronhouder, 52605825, 31").
 */
function splitTextValue(fields: Array<string>): {
  value: string;
  comment?: string | undefined;
} {
  const commentFrom = (index: number) =>
    fields.slice(index).filter(Boolean).join(", ") || undefined;

  const [first = "", second = "", third = ""] = fields;
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(first)) {
    return { value: first, comment: commentFrom(1) };
  }
  if (/^\d{4},\d{1,2},\d{1,2}$/.test([first, second, third].join(","))) {
    return {
      value: [first, second.padStart(2, "0"), third.padStart(2, "0")].join("-"),
      comment: commentFrom(3),
    };
  }
  if (/,\d{8}(,\d{1,3})?$/.test(fields.join(","))) {
    return { value: fields.join(", "), comment: undefined };
  }
  const isCommentEmpty = fields.length > 1 && fields.at(-1) === "";
  const parts =
    isCommentEmpty || fields.length === 1 ? fields : fields.slice(0, -1);
  return {
    value: parts.join(", ").replace(/[,\s]+$/, ""),
    comment: commentFrom(parts.length),
  };
}

const measurementTextSchema = z
  .array(z.string().trim())
  .min(1)
  // Text values may be empty (e.g. "#MEASUREMENTTEXT= 1, , Client") or absent
  // entirely; treat them as "" rather than rejecting the whole file
  .transform((arr) => ({
    id: z.coerce.number().int().parse(arr[0]),
    text: arr[1] ?? "",
    extra: arr.slice(2),
    ...splitTextValue(arr.slice(1)),
  }))
  .pipe(
    z.object({
      id: z.number().int().min(1),
      text: z.string(),
      extra: z.array(z.string()),
      value: z.string(),
      comment: z.string().optional(),
    }),
  );

export type MeasurementText = z.infer<typeof measurementTextSchema>;

// SPECIMENVAR schema - same structure as MEASUREMENTVAR
const specimenVarSchema = z
  .array(z.string().trim())
  .min(2)
  .transform((arr) => {
    const idStr = arr[0];
    const valueStr = arr[1];
    const unit = arr[2];
    // Join all remaining elements as description (handles commas in descriptions)
    const description = arr.slice(3).join(", ");

    const id = z.coerce.number().int().min(1).max(1410).parse(idStr);

    // Handle missing values
    // "-" is the standard way to indicate missing/unavailable data in GEF files
    // Empty strings should also be treated as missing (not converted to 0)
    let value: number | undefined;
    if (valueStr === "-" || valueStr === "") {
      value = undefined;
    } else {
      value = z.coerce.number().parse(valueStr);
    }

    return {
      id,
      value,
      unit: unit ?? "-",
      description: description,
    };
  });

export type SpecimenVar = z.infer<typeof specimenVarSchema>;

// SPECIMENTEXT schema - same structure as MEASUREMENTTEXT
const specimenTextSchema = z
  .tuple([z.coerce.number().int(), z.string().trim()])
  .rest(z.string().trim())
  .transform(([id, text, ...extra]) => ({
    id,
    text,
    extra,
    ...splitTextValue([text, ...extra]),
  }))
  .pipe(
    z.object({
      id: z.number().int().min(1).max(1410),
      text: z.string(),
      extra: z.array(z.string()),
      value: z.string(),
      comment: z.string().optional(),
    }),
  );

export type SpecimenText = z.infer<typeof specimenTextSchema>;

// =============================================================================
// BASE SCHEMA - Shared fields between CPT and BORE
// =============================================================================

const gefBaseHeadersSchema = z.object({
  // Project Information
  // Type, number and sub-number of the order: "CO, 342770, 624"
  PROJECTID: z
    .array(stringArray)
    .optional()
    .transform((arr) => arr?.[0]?.filter(Boolean).join(", ")),

  PROJECTNAME: z
    .array(stringArray)
    .optional()
    .transform((arr) => arr?.[0]?.filter(Boolean).join(", ")),

  TESTID: z
    .array(stringArray)
    .optional()
    .transform((arr) => arr?.[0]?.[0]),

  COMPANYID: z
    .array(z.array(z.string()).min(1))
    .optional()
    .transform((arr) => (arr?.[0] ? companyIdSchema.parse(arr[0]) : undefined)),

  // Dates and Times
  STARTDATE: z
    .array(z.tuple([z.string(), z.string(), z.string()]))
    .optional()
    .transform((arr) => (arr?.[0] ? dateSchema.parse(arr[0]) : undefined)),

  STARTTIME: z
    .array(z.tuple([z.string(), z.string(), z.string()]))
    .optional()
    .transform((arr) => {
      if (!arr?.[0]) {
        return undefined;
      }
      const parsed = timeSchema.parse(arr[0]);
      return parsed ?? undefined;
    }),

  FILEDATE: z
    .array(z.tuple([z.string(), z.string(), z.string()]))
    .optional()
    .transform((arr) => (arr?.[0] ? dateSchema.parse(arr[0]) : undefined)),

  // Coordinates
  XYID: z
    .array(z.array(z.string()))
    .optional()
    .transform((arr) => {
      const coords = arr?.[0];
      // If array is empty or has less than 3 elements (missing coords), return undefined
      if (
        !coords ||
        coords.length < 3 ||
        coords.every((s) => s.trim() === "")
      ) {
        return undefined;
      }
      return xyidSchema.parse(coords);
    }),

  ZID: z
    .array(z.array(z.string()).min(1))
    .optional()
    .transform((arr) => (arr?.[0] ? zidSchema.parse(arr[0]) : undefined)),

  // Data Structure
  COLUMN: z
    .array(stringArray)
    .optional()
    .transform((arr) =>
      arr?.[0]?.[0] ? z.coerce.number().int().parse(arr[0][0]) : undefined,
    ),

  LASTSCAN: z
    .array(stringArray)
    .optional()
    .transform((arr) =>
      arr?.[0]?.[0] ? z.coerce.number().int().parse(arr[0][0]) : undefined,
    ),

  DATAFORMAT: z
    .array(stringArray)
    .optional()
    .transform((arr) => arr?.[0]?.[0]),

  COLUMNSEPARATOR: z
    .array(stringArray)
    .optional()
    .transform((arr) => {
      const values = arr?.[0] ?? [];
      // "#COLUMNSEPARATOR= ," is itself split at the comma
      if (values.length > 1 && values.every((v) => v === "")) {
        return ",";
      }
      // Empty means whitespace: treat as not given
      return values[0] === "" ? undefined : values[0];
    }),

  RECORDSEPARATOR: z
    .array(stringArray)
    .optional()
    .transform((arr) => (arr?.[0]?.[0] === "" ? undefined : arr?.[0]?.[0])),

  COLUMNINFO: z
    .array(z.array(z.string()).min(3))
    .optional()
    .transform((arr) =>
      arr
        ? withUniqueNames(
            orderColumns(arr.map((col) => columnInfoSchema.parse(col))),
          )
        : undefined,
    ),

  COLUMNVOID: z
    .array(z.tuple([z.coerce.number(), z.coerce.number()]))
    .optional()
    .transform((arr) =>
      arr?.map(([columnNumber, voidValue]) => ({ columnNumber, voidValue })),
    ),

  COLUMNTEXT: z
    .array(z.array(z.string()).min(1))
    .optional()
    .transform((arr) =>
      arr?.map((entry) => ({
        // Despite its name this is the on/off state: 1 = text present, 0 = none
        columnNumber: z.coerce.number().int().parse(entry[0]),
      })),
    ),

  // Measurement Data
  MEASUREMENTVAR: z
    .array(z.array(z.string()).min(2))
    .optional()
    .transform((arr) => arr?.map((mv) => measurementVarSchema.parse(mv))),

  MEASUREMENTTEXT: z
    .array(z.array(z.string()).min(1))
    .optional()
    .transform((arr) => arr?.map((mt) => measurementTextSchema.parse(mt))),

  // File Metadata
  GEFID: z
    .array(z.tuple([z.string(), z.string(), z.string()]))
    .optional()
    .transform((arr) => (arr?.[0] ? gefIdSchema.parse(arr[0]) : undefined)),

  REPORTCODE: z
    .array(z.array(z.string()).min(4))
    .optional()
    .transform((arr) =>
      arr?.[0] ? reportCodeSchema.parse(arr[0]) : undefined,
    ),

  // Names the report type in files from before GEF-CPT-Report 1.1.0, see
  // getReportCode. Other files use it freely, so any value is allowed.
  PROCEDURECODE: z
    .array(z.array(z.string()))
    .optional()
    .transform((arr) => reportCodeSchema.safeParse(arr?.[0]).data),

  MEASUREMENTCODE: z
    .array(z.array(z.string()).min(1))
    .optional()
    .transform((arr) => {
      if (!arr?.[0]) {
        return undefined;
      }
      // If it has 4+ elements, parse as structured code (like REPORTCODE)
      if (arr[0].length >= 4) {
        try {
          return reportCodeSchema.parse(arr[0]);
        } catch {
          // If parsing fails, fall through to simple string
        }
      }
      // Otherwise treat as simple string (e.g., "Onbekend", "Unknown")
      return {
        code: arr[0][0] ?? "",
        major: 0,
        minor: 0,
        patch: 0,
        extra: arr[0].slice(1),
      };
    }),

  FILEOWNER: z
    .array(stringArray)
    .optional()
    .transform((arr) => arr?.[0]?.[0]),

  OS: z
    .array(stringArray)
    .optional()
    .transform((arr) => arr?.[0]?.[0]),

  SPECIMENVAR: z
    .array(z.array(z.string()).min(2))
    .optional()
    .transform((arr) => arr?.map((sv) => specimenVarSchema.parse(sv))),

  // Unofficial but common - free-form comments
  COMMENT: z
    .array(stringArray)
    .optional()
    .transform((arr) =>
      arr?.map((c) => c.join(", ")).filter((c) => c.length > 0),
    ),
});

// #PARENT= sReference[, value, sUnit, sQuantity[, iQuantityNumber[, sExplanation]]]
// Per GEF-CPT 1.1.0 spec section 2.6.7: only sReference is mandatory
const parentSchema = z
  .array(z.string().trim())
  .min(1)
  .transform((arr) => {
    const reference = arr[0] ?? "";

    // value, unit, and quantity form an optional group
    let value: number | undefined;
    if (arr[1] !== undefined && arr[1] !== "") {
      const parsed = z.coerce.number().safeParse(arr[1]);
      value = parsed.success ? parsed.data : undefined;
    }
    const unit = arr[2] ?? undefined;
    const quantity = arr[3] ?? undefined;

    // quantityNumber and explanation are optional, nested after the value group
    let quantityNumber: number | undefined;
    if (arr[4] !== undefined && arr[4] !== "") {
      const parsed = z.coerce.number().int().safeParse(arr[4]);
      quantityNumber = parsed.success ? parsed.data : undefined;
    }
    const explanation = arr[5] ?? undefined;

    return {
      reference,
      value,
      unit,
      quantity,
      quantityNumber,
      explanation,
    };
  });

export type Parent = z.infer<typeof parentSchema>;

const gefDissHeadersSchema = gefBaseHeadersSchema.extend({
  PARENT: z
    .array(z.array(z.string()).min(1))
    .optional()
    .transform((arr) => (arr?.[0] ? parentSchema.parse(arr[0]) : undefined)),

  COLUMNMINMAX: z
    .array(z.tuple([z.coerce.number(), z.coerce.number(), z.coerce.number()]))
    .optional()
    .transform((arr) =>
      arr?.map(([columnNumber, min, max]) => ({ columnNumber, min, max })),
    ),
});

export type GefDissHeaders = z.infer<typeof gefDissHeadersSchema>;

const childIndexSchema = z.coerce.number().int().min(1).max(1500);

// #CHILD= iIndex, sReference[, value, sUnit, sQuantity[, iQuantityNumber[, sExplanation]]]
// Per GEF-CPT 1.1.0 spec section 2.6.8: iIndex and sReference are mandatory
const childSchema = z
  .array(z.string().trim())
  .min(2)
  .transform((arr, ctx) => {
    const { data: index } = childIndexSchema.safeParse(arr[0]);
    if (index === undefined) {
      ctx.addIssue("The index must be a number from 1 to 1500");
      return z.NEVER;
    }
    const reference = arr[1] ?? "";

    // value, unit, and quantity form an optional group
    let value: number | undefined;
    if (arr[2] !== undefined && arr[2] !== "") {
      const parsed = z.coerce.number().safeParse(arr[2]);
      value = parsed.success ? parsed.data : undefined;
    }
    const unit = arr[3] ?? undefined;
    const quantity = arr[4] ?? undefined;

    // quantityNumber and explanation are optional, nested after the value group
    let quantityNumber: number | undefined;
    if (arr[5] !== undefined && arr[5] !== "") {
      const parsed = z.coerce.number().int().safeParse(arr[5]);
      quantityNumber = parsed.success ? parsed.data : undefined;
    }
    const explanation = arr[6] ?? undefined;

    return {
      index,
      reference,
      value,
      unit,
      quantity,
      quantityNumber,
      explanation,
    };
  });

export type Child = z.infer<typeof childSchema>;

/** Whether a #CHILD line can be read; the others get a warning */
export function isValidChild(fields: Array<string>): boolean {
  return childSchema.safeParse(fields).success;
}

const childrenSchema = z
  .array(z.array(z.string()))
  .optional()
  .transform((arr) =>
    arr?.filter(isValidChild).map((c) => childSchema.parse(c)),
  );

const gefCptHeadersSchema = gefBaseHeadersSchema.extend({
  COLUMNMINMAX: z
    .array(z.tuple([z.coerce.number(), z.coerce.number(), z.coerce.number()]))
    .optional()
    .transform((arr) =>
      arr?.map(([columnNumber, min, max]) => ({ columnNumber, min, max })),
    ),

  CHILD: childrenSchema,
});

export type GefCptHeaders = z.infer<typeof gefCptHeadersSchema>;

const gefBoreHeadersSchema = gefBaseHeadersSchema.extend({
  CHILD: childrenSchema,

  SPECIMENTEXT: z
    .array(z.array(z.string()).min(2))
    .optional()
    .transform((arr) => arr?.map((st) => specimenTextSchema.parse(st))),
});

export type GefBoreHeaders = z.infer<typeof gefBoreHeadersSchema>;

/**
 * The report type and version the file follows. Older files give it in
 * #PROCEDURECODE, which can also name something else, such as "NEN5140".
 */
export function getReportCode({
  REPORTCODE,
  PROCEDURECODE,
}: Partial<Pick<GefCptHeaders, "REPORTCODE" | "PROCEDURECODE">>) {
  const isReport = /(cpt|diss|bore)-?report/i.test(PROCEDURECODE?.code ?? "");
  return REPORTCODE ?? (isReport ? PROCEDURECODE : undefined);
}

/** Format Zod errors into user-friendly messages */
const formatIssue = (issue: $ZodIssue) => {
  const path = issue.path.length > 0 ? `#${issue.path.join(".")}: ` : "";

  return `${path}${issue.message}`;
};

export function parseGefCptHeaders(headersMap: GEFHeadersMap): GefCptHeaders {
  const headersObj = Object.fromEntries(headersMap);
  const result = gefCptHeadersSchema.safeParse(headersObj);

  if (!result.success) {
    // Format Zod errors into user-friendly messages
    const errors = result.error.issues.map((issue) => formatIssue(issue));
    throw new Error(errors.join("\n"));
  }

  return result.data;
}

export function parseGefBoreHeaders(headersMap: GEFHeadersMap): GefBoreHeaders {
  const headersObj = Object.fromEntries(headersMap);
  const result = gefBoreHeadersSchema.safeParse(headersObj);

  if (!result.success) {
    const errors = result.error.issues.map((issue) => formatIssue(issue));
    throw new Error(errors.join("\n"));
  }

  return result.data;
}

export function parseGefDissHeaders(headersMap: GEFHeadersMap): GefDissHeaders {
  const headersObj = Object.fromEntries(headersMap);
  const result = gefDissHeadersSchema.safeParse(headersObj);

  if (!result.success) {
    const errors = result.error.issues.map((issue) => formatIssue(issue));
    throw new Error(errors.join("\n"));
  }

  return result.data;
}
