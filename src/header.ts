import type { HeaderLine } from "./tokenize.js";
import type { WarningDetails } from "./warnings.js";

// Layer 2, the header: the values of each kind of header line. This knows how
// GEF writes numbers, dates and columns, but not what a number such as 13 in
// "#MEASUREMENTVAR= 13" stands for: that differs per report type.

// -- Values --------------------------------------------------------------------

/** Why a header line can't be read; it is then left out, with a warning */
class InvalidLine extends Error {}

const isBlank = (value: string | undefined): value is undefined | "" | "-" =>
  value === undefined || value === "" || value === "-";

/** A finite number, or undefined if it is blank or not a number */
export function toNumber(value: string | undefined): number | undefined {
  if (isBlank(value)) {
    return undefined;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function toInteger(value: string | undefined): number | undefined {
  const number = toNumber(value);
  return Number.isInteger(number) ? number : undefined;
}

function requireInteger(
  value: string | undefined,
  what: string,
  min: number,
  max: number,
): number {
  const number = toInteger(value);
  if (number === undefined || number < min || number > max) {
    throw new InvalidLine(
      `${what} must be a whole number from ${min}` +
        (max < Infinity ? ` to ${max}` : ""),
    );
  }
  return number;
}

function requireNumber(value: string | undefined, what: string): number {
  const number = toNumber(value);
  if (number === undefined) {
    throw new InvalidLine(`${what} must be a number`);
  }
  return number;
}

const orUndefined = (value: string | undefined) =>
  value === "" ? undefined : value;

const joined = (fields: Array<string>) => fields.filter(Boolean).join(", ");

// -- Lines ---------------------------------------------------------------------

export interface Version {
  major: number;
  minor: number;
  patch: number;
}

/** A name and a version, such as "GEF-CPT-Report, 1, 1, 2" */
export interface VersionedCode {
  code: string;
  version: Version | undefined;
}

function readVersion(fields: Array<string>): Version | undefined {
  const [major, minor, patch] = fields.map((field) => toInteger(field));
  if (major === undefined || minor === undefined) {
    return undefined;
  }
  return major + minor + (patch ?? 0) > 0
    ? { major, minor, patch: patch ?? 0 }
    : undefined;
}

const readCode = ([code = "", ...version]: Array<string>): VersionedCode => ({
  code,
  version: readVersion(version),
});

const twoDigits = (value: number) => String(value).padStart(2, "0");

/** "2024, 1, 5" -> "2024-01-05" */
function readDate([year, month, day]: Array<string>): string {
  const y = requireInteger(year, "The year", 1000, 9999);
  const m = requireInteger(month, "The month", 1, 12);
  const d = requireInteger(day, "The day", 1, 31);
  return `${y}-${twoDigits(m)}-${twoDigits(d)}`;
}

/** "14, 5, 7.5" -> "14:05:07" */
function readTime([hour, minute, second]: Array<string>): string {
  const h = requireInteger(hour, "The hour", 0, 23);
  const m = requireInteger(minute, "The minute", 0, 59);
  const s = isBlank(second) ? 0 : requireNumber(second, "The second");
  if (s < 0 || s >= 60) {
    throw new InvalidLine("The second must be from 0 to 59");
  }
  return [h, m, Math.floor(s)].map(twoDigits).join(":");
}

export interface Company {
  name: string;
  /** Identifies the company in its country, e.g. a VAT number */
  number: string | undefined;
  /** Telephone code of the country, e.g. "31" */
  countryCode: string | undefined;
}

function readCompany([name = "", ...rest]: Array<string>): Company {
  // With more than three values the number holds unescaped commas. The spec asks
  // for e.g. a VAT number, but some files have an address here.
  const [number, countryCode] =
    rest.length > 2 ? [rest.slice(0, -1).join(", "), rest.at(-1)] : rest;
  return {
    name,
    number: orUndefined(number),
    countryCode: orUndefined(countryCode),
  };
}

/** The spec itself writes both "00000" and "0" for the local system */
const readSystemCode = (code = "") =>
  /^\d+$/.test(code) ? code.padStart(5, "0") : code;

/** An uncertainty can't be negative */
function readUncertainty(value: string | undefined): number | undefined {
  const number = toNumber(value);
  return number !== undefined && number >= 0 ? number : undefined;
}

const readPosition = ([code, x, y, dx, dy]: Array<string>) => ({
  code: readSystemCode(code),
  x: requireNumber(x, "The x coordinate"),
  y: requireNumber(y, "The y coordinate"),
  xUncertainty: readUncertainty(dx),
  yUncertainty: readUncertainty(dy),
});

const readHeight = ([code, height, uncertainty]: Array<string>) => ({
  code: readSystemCode(code),
  /** Undefined when it is not given or not a number */
  height: toNumber(height),
  uncertainty: readUncertainty(uncertainty),
});

export interface ColumnInfo {
  number: number;
  unit: string;
  name: string;
  quantity: number | undefined;
}

// The maximum in the GEF standard
const MAX_COLUMNS = 250;

function readColumnInfo(
  [number, unit = "", name = "", quantity]: Array<string>,
  earlier: Array<ColumnInfo>,
): ColumnInfo {
  const column = {
    number: requireInteger(number, "The column number", 1, MAX_COLUMNS),
    unit,
    name,
    quantity: toInteger(quantity),
  };
  if (earlier.some((other) => other.number === column.number)) {
    throw new InvalidLine(`Column ${column.number} already has a line`);
  }
  return column;
}

export interface MeasurementVar {
  id: number;
  /** Undefined when the file gives no value: "-" */
  value: number | undefined;
  unit: string;
  comment: string | undefined;
}

const readVariable =
  (maxId: number) =>
  ([id, value, unit, ...comment]: Array<string>): MeasurementVar => ({
    id: requireInteger(id, "The number", 1, maxId),
    value: isBlank(value) ? undefined : requireNumber(value, "The value"),
    unit: orUndefined(unit) ?? "-",
    comment: orUndefined(joined(comment)),
  });

export interface MeasurementText {
  id: number;
  value: string;
  comment: string | undefined;
  /** All after the id. A code is the first of them, whatever follows. */
  fields: Array<string>;
}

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
  comment: string | undefined;
} {
  const commentFrom = (index: number) =>
    orUndefined(joined(fields.slice(index)));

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

const readText =
  (maxId: number) =>
  ([id, ...fields]: Array<string>): MeasurementText => ({
    id: requireInteger(id, "The number", 1, maxId),
    ...splitTextValue(fields),
    fields,
  });

/** A file that this one belongs to (#PARENT), or that belongs to this one */
export interface FileReference {
  /** File name or test id */
  reference: string;
  /** Where in the parent the child belongs, e.g. at 10.08 m penetration length */
  value: number | undefined;
  unit: string | undefined;
  quantity: string | undefined;
  quantityNumber: number | undefined;
  comment: string | undefined;
}

function readReference(fields: Array<string>): FileReference {
  const [reference, value, unit, quantity, number, ...comment] = fields;
  if (isBlank(reference)) {
    throw new InvalidLine("The name of the file is missing");
  }
  return {
    reference,
    value: toNumber(value),
    unit: orUndefined(unit),
    quantity: orUndefined(quantity),
    quantityNumber: toInteger(number),
    comment: orUndefined(joined(comment)),
  };
}

function readChild([index, ...fields]: Array<string>): FileReference {
  requireInteger(index, "The index", 1, 1500);
  return readReference(fields);
}

function readSeparator(fields: Array<string>): string {
  // "#COLUMNSEPARATOR= ," is itself split at the comma
  return fields.length > 1 && fields.every((field) => field === "")
    ? ","
    : (fields[0] ?? "");
}

const first = ([value = ""]: Array<string>) => value;

const MAX_ID = 1500;
const MAX_SPECIMEN_ID = 1410;

/** Lines that a file has once; of more, the first one that can be read counts */
const SINGLE = {
  GEFID: (fields: Array<string>) => {
    const version = readVersion(fields);
    if (!version) {
      throw new InvalidLine("The version must be whole numbers");
    }
    return version;
  },
  REPORTCODE: readCode,
  PROCEDURECODE: readCode,
  MEASUREMENTCODE: readCode,
  PROJECTID: joined,
  PROJECTNAME: joined,
  TESTID: joined,
  COMPANYID: readCompany,
  FILEOWNER: joined,
  FILEDATE: readDate,
  STARTDATE: readDate,
  STARTTIME: readTime,
  OS: joined,
  XYID: readPosition,
  ZID: readHeight,
  PARENT: readReference,
  COLUMN: ([count]: Array<string>) =>
    requireInteger(count, "The number of columns", 0, Infinity),
  LASTSCAN: ([count]: Array<string>) =>
    requireInteger(count, "The number of records", 0, Infinity),
  DATAFORMAT: first,
  COLUMNSEPARATOR: readSeparator,
  RECORDSEPARATOR: readSeparator,
  /** Whether the data block has texts after its columns: 1 or 0 */
  COLUMNTEXT: ([state]: Array<string>) =>
    requireInteger(state, "The first value", 0, Infinity) !== 0,
};

/** Lines that a file can have any number of */
const REPEATED = {
  COMMENT: joined,
  COLUMNINFO: readColumnInfo,
  COLUMNVOID: ([number, value]: Array<string>) => ({
    number: requireInteger(number, "The column number", 1, Infinity),
    value: requireNumber(value, "The void value"),
  }),
  COLUMNMINMAX: ([number, min, max]: Array<string>) => ({
    number: requireInteger(number, "The column number", 1, Infinity),
    min: requireNumber(min, "The minimum"),
    max: requireNumber(max, "The maximum"),
  }),
  MEASUREMENTVAR: readVariable(MAX_ID),
  MEASUREMENTTEXT: readText(MAX_ID),
  SPECIMENVAR: readVariable(MAX_SPECIMEN_ID),
  SPECIMENTEXT: readText(MAX_SPECIMEN_ID),
  CHILD: readChild,
};

type Single = typeof SINGLE;
type Repeated = typeof REPEATED;

/** The header lines by name, with their values */
export type GefHeader = {
  [Name in keyof Single]?: ReturnType<Single[Name]>;
} & {
  [Name in keyof Repeated]: Array<ReturnType<Repeated[Name]>>;
};

/** Whether the file fills in a line at all: "#STARTTIME= -, -, -" does not */
export const isFilledIn = ({ name, fields }: HeaderLine) =>
  // A separator can be "-" or, split at itself, only commas
  name.endsWith("SEPARATOR")
    ? readSeparator(fields) !== ""
    : fields.some((field) => !isBlank(field));

/**
 * Read each header line on its own, so that one that can't be read only costs
 * that line. Lines that aren't known here stay available as tokens.
 */
export function readHeader(
  lines: Array<HeaderLine>,
  warn: (warning: WarningDetails) => void,
): GefHeader {
  const single: Record<string, unknown> = {};
  const repeated: Record<string, Array<unknown>> = Object.fromEntries(
    Object.keys(REPEATED).map((name) => [name, []]),
  );

  for (const headerLine of lines) {
    const { name, fields, line } = headerLine;
    const isSingle = Object.hasOwn(SINGLE, name);
    if (!isSingle && !Object.hasOwn(REPEATED, name)) {
      continue;
    }
    if (!isFilledIn(headerLine)) {
      continue;
    }
    try {
      if (isSingle) {
        single[name] ??= SINGLE[name as keyof Single](fields);
      } else {
        const earlier = (repeated[name] ??= []);
        const read = REPEATED[name as keyof Repeated];
        earlier.push(read(fields, earlier as Array<ColumnInfo>));
      }
    } catch (error) {
      if (!(error instanceof InvalidLine)) {
        throw error;
      }
      warn({
        type: "invalidHeader",
        header: name,
        line,
        value: fields.join(", "),
        reason: error.message,
      });
    }
  }

  return { ...single, ...repeated } as GefHeader;
}
