import { parseBore, type GefBore } from "./bore.js";
import type { GefSource } from "./common.js";
import { parseCpt, type GefCpt } from "./cpt.js";
import { orderColumns, readRecords } from "./data.js";
import { parseDiss, type GefDiss } from "./diss.js";
import { GefError } from "./errors.js";
import { readHeader, type GefHeader } from "./header.js";
import { checkRequiredItems, type GefType } from "./required.js";
import { decodeText, tokenize } from "./tokenize.js";
import { toWarning, type GefWarning, type WarningDetails } from "./warnings.js";

export type Gef = GefCpt | GefBore | GefDiss;

export interface ParseOptions {
  /**
   * Throw a GefError at the first header line that can't be read, instead of
   * leaving it out with a warning
   */
  strict?: boolean;
}

/** The type that a report code names, or undefined when it names none we know */
function parseReportType(reportCode: string): GefType | undefined {
  const code = reportCode.toLowerCase();
  if (code.includes("siev")) {
    throw new GefError("sieveNotSupported", "GEF-SIEVE is not supported");
  }
  // Companions of a GEF-BORE-Report (lab parameters, standpipes). Their columns
  // and variables have other meanings than those of a borehole.
  if (code === "gef-bore-child") {
    throw new GefError(
      "boreChildNotSupported",
      "GEF-BORE-CHILD is not supported",
    );
  }
  if (code === "gef-borehole-report") {
    throw new GefError(
      "boreholeReportNotSupported",
      "GEF-BOREHOLE-Report is not supported",
    );
  }
  if (code.includes("diss")) {
    return "DISS";
  }
  if (code.includes("bore")) {
    return "BORE";
  }
  return code.includes("cpt") ? "CPT" : undefined;
}

/**
 * #REPORTCODE wins over #PROCEDURECODE, which GEF-CPT-Report 1.0.0 used for the
 * same purpose. Files that name no known report type are read as CPT.
 */
function detectType(
  { REPORTCODE, PROCEDURECODE }: GefHeader,
  warn: GefSource["warn"],
): GefType {
  const type =
    parseReportType(REPORTCODE?.code ?? "") ??
    parseReportType(PROCEDURECODE?.code ?? "");
  if (!type) {
    warn({ type: "unknownReportType", value: REPORTCODE?.code });
  }
  return type ?? "CPT";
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
  const warnings: Array<GefWarning> = [];
  const warn = (details: WarningDetails) => {
    const warning = toWarning(details);
    if (strict && details.type === "invalidHeader") {
      throw new GefError("invalidHeader", warning.message, details.line);
    }
    warnings.push(warning);
  };

  const { lines, data, dataLine } = tokenize(decodeText(input), warn);
  const header = readHeader(lines, warn);
  const type = detectType(header, warn);

  const columns = orderColumns(header.COLUMNINFO, warn);
  const isBinary = /^binary/i.test(header.DATAFORMAT ?? "");
  const records = isBinary
    ? []
    : readRecords(type, data, dataLine, columns, header, warn);
  const raw = { lines, header, columns, records };

  if (isBinary) {
    warn({ type: "binaryDataNotSupported" });
  } else if (
    header.LASTSCAN !== undefined &&
    header.LASTSCAN !== records.length
  ) {
    warn({
      type: "scanCountMismatch",
      declared: header.LASTSCAN,
      actual: records.length,
    });
  }

  const source = { raw, warn };
  checkRequiredItems(type, source);
  return { ...PARSERS[type](source), warnings, raw };
}
