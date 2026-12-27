import type { GefColumn, GefRecord } from "./data.js";
import type { Company, GefHeader, VersionedCode } from "./header.js";
import type { CommentedText } from "./items.js";
import {
  COORDINATE_SYSTEMS,
  HEIGHT_SYSTEMS,
  type CoordinateSystem,
  type HeightSystem,
} from "./spec/systems.js";
import type { HeaderLine } from "./tokenize.js";
import type { GefWarning, WarningDetails } from "./warnings.js";

/** The file as it is, for what the rest of the result doesn't have */
export interface RawGef {
  /** Every header line, split into its fields */
  lines: Array<HeaderLine>;
  /** The header lines of the GEF standard, with their values */
  header: GefHeader;
  columns: Array<GefColumn>;
  records: Array<GefRecord>;
}

export interface Location {
  x: number;
  y: number;
  xUncertainty: number | undefined;
  yUncertainty: number | undefined;
  /** Undefined when the file gives a code that is not in the spec */
  system: CoordinateSystem | undefined;
}

export interface Elevation {
  /** Height of the level that depths are measured from, usually the surface */
  height: number | undefined;
  uncertainty: number | undefined;
  /** Undefined when the file gives a code that is not in the spec */
  system: HeightSystem | undefined;
}

export interface NamedVersion {
  code: string;
  /** e.g. "1.1.2" */
  version: string | undefined;
}

/** What every report type has. What a file doesn't give is undefined. */
export interface GefBase {
  testId: string | undefined;
  projectId: string | undefined;
  /** #PROJECTNAME; some files give the name in `texts` instead */
  projectName: string | undefined;
  company: Company | undefined;
  /** "2024-01-05" */
  startDate: string | undefined;
  /** "14:05:00" */
  startTime: string | undefined;
  location: Location | undefined;
  elevation: Elevation | undefined;
  comments: Array<string>;
  /** Texts with a number that the spec gives no meaning */
  userDefined: Array<CommentedText>;
  file: {
    date: string | undefined;
    owner: string | undefined;
    operatingSystem: string | undefined;
    gefVersion: string | undefined;
    report: NamedVersion | undefined;
    measurement: NamedVersion | undefined;
  };
  warnings: Array<GefWarning>;
  raw: RawGef;
}

/** What the parsers of the report types get */
export interface GefSource {
  raw: RawGef;
  warn: (warning: WarningDetails) => void;
}

/**
 * The report type and version the file follows. Older files give it in
 * #PROCEDURECODE, which can also name something else, such as "NEN5140".
 */
export function getReport({
  REPORTCODE,
  PROCEDURECODE,
}: GefHeader): VersionedCode | undefined {
  const isReport = /(cpt|diss|bore)-?report/i.test(PROCEDURECODE?.code ?? "");
  return REPORTCODE ?? (isReport ? PROCEDURECODE : undefined);
}

const formatVersion = (version: VersionedCode["version"]) =>
  version && `${version.major}.${version.minor}.${version.patch}`;

const formatCode = (item: VersionedCode | undefined) =>
  item && { code: item.code, version: formatVersion(item.version) };

function readLocation({ raw, warn }: GefSource): Location | undefined {
  const { XYID } = raw.header;
  if (!XYID) {
    return undefined;
  }
  const { code, ...position } = XYID;
  const system = COORDINATE_SYSTEMS.find((item) => item.code === code);
  if (!system) {
    warn({ type: "unknownCoordinateSystem", code });
  }
  return { ...position, system };
}

function readElevation({ raw, warn }: GefSource): Elevation | undefined {
  const { ZID } = raw.header;
  if (!ZID) {
    return undefined;
  }
  const { code, height, uncertainty } = ZID;
  const system = HEIGHT_SYSTEMS.find((item) => item.code === code);
  if (!system) {
    warn({ type: "unknownHeightSystem", code });
  }
  if (height === undefined) {
    warn({ type: "zidWithoutHeight" });
  }
  return { height, uncertainty, system };
}

export function readBase(
  source: GefSource,
): Omit<GefBase, "warnings" | "raw" | "userDefined"> {
  const { header } = source.raw;
  return {
    testId: header.TESTID,
    projectId: header.PROJECTID,
    projectName: header.PROJECTNAME,
    company: header.COMPANYID,
    startDate: header.STARTDATE,
    startTime: header.STARTTIME,
    location: readLocation(source),
    elevation: readElevation(source),
    comments: header.COMMENT,
    file: {
      date: header.FILEDATE,
      owner: header.FILEOWNER,
      operatingSystem: header.OS,
      gefVersion: formatVersion(header.GEFID),
      report: formatCode(getReport(header)),
      measurement: formatCode(header.MEASUREMENTCODE),
    },
  };
}
