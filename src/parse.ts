import { parseBore, type GefBore } from "./bore.js";
import { getReport } from "./common.js";
import { parseCpt, type GefCpt } from "./cpt.js";
import { checkColumns, checkRequiredItems } from "./checks.js";
import { orderColumns, readRecords } from "./data.js";
import { parseDiss, type GefDiss } from "./diss.js";
import { GefError } from "./errors.js";
import { readHeader, type GefHeader } from "./header.js";
import type { GefType } from "./spec/types.js";
import { decodeText, tokenize } from "./tokenize.js";
import { toWarning, type WarningDetails } from "./warnings.js";

export type Gef = GefCpt | GefBore | GefDiss;

export interface ParseOptions {
  /**
   * Throw a GefError at the first header line that can't be read, instead of
   * leaving it out with a warning
   */
  strict?: boolean;
}

/** What a report code has in it, however the rest is written */
const REPORT_TYPES: ReadonlyArray<[code: RegExp, type: GefType]> = [
  [/cpt/i, "CPT"],
  [/diss/i, "DISS"],
  // Not GEF-BORE-CHILD (lab results) and GEF-BOREHOLE-Report (standpipes), whose
  // columns and variables have other meanings
  [/bore(?!-child|hole)/i, "BORE"],
];

function detectType(header: GefHeader): GefType {
  const report = getReport(header);
  if (!report) {
    throw new GefError(
      "unsupportedReportType",
      "The file has no #REPORTCODE or #PROCEDURECODE",
    );
  }
  const found = REPORT_TYPES.find(([code]) => code.test(report.code));
  if (!found) {
    throw new GefError(
      "unsupportedReportType",
      `Files with report type "${report.code}" are not supported`,
    );
  }
  return found[1];
}

const PARSERS = { CPT: parseCpt, BORE: parseBore, DISS: parseDiss };

/**
 * Parse a GEF file: a CPT, borehole or dissipation test.
 *
 * Takes the text of the file or its bytes; with bytes it finds out the encoding.
 * Throws a GefError when the file is not GEF, or of a type that is not
 * supported. Anything else that is wrong is in `warnings`.
 */
export function parseGefFile(
  input: string | ArrayBuffer | Uint8Array,
  { strict = false }: ParseOptions = {},
): Gef {
  const warnings: Array<WarningDetails> = [];
  const counted = new Map<string, Extract<WarningDetails, { count: number }>>();
  const warn = (details: WarningDetails) => {
    if (strict && details.type === "invalidHeader") {
      const { message } = toWarning(details);
      throw new GefError("invalidHeader", message, details.line);
    }
    // One mistake can be in every row, so these are counted
    if ("count" in details) {
      const key = `${details.type} ${"column" in details ? details.column : ""}`;
      const first = counted.get(key);
      if (first) {
        first.count++;
        return;
      }
      counted.set(key, details);
    }
    warnings.push(details);
  };

  const { lines, data, dataLine } = tokenize(decodeText(input), warn);
  const header = readHeader(lines, warn);
  const type = detectType(header);

  const columns = orderColumns(header, warn);
  const isBinary = /^binary/i.test(header.DATAFORMAT ?? "");
  const records =
    data === undefined || isBinary
      ? []
      : readRecords(type, data, dataLine, columns, header, warn);
  const raw = { lines, header, columns, records };

  const { LASTSCAN } = header;
  if (isBinary) {
    warn({ type: "binaryDataNotSupported" });
  } else if (
    data !== undefined &&
    LASTSCAN !== undefined &&
    LASTSCAN !== records.length
  ) {
    warn({
      type: "scanCountMismatch",
      declared: LASTSCAN,
      actual: records.length,
    });
  }

  const source = { raw, warn };
  checkRequiredItems(type, source);
  checkColumns(type, source);
  const result = PARSERS[type](source);
  return { ...result, warnings: warnings.map(toWarning), raw };
}
