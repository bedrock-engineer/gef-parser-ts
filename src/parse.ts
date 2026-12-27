import { parseBore, type GefBore } from "./bore.js";
import { getReport, type GefSource } from "./common.js";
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

/** What a report code has in it, most specific first */
const REPORT_TYPES: ReadonlyArray<[part: string, type: GefType | undefined]> = [
  ["siev", undefined],
  // Companions of a GEF-BORE-Report (lab parameters, standpipes). Their columns
  // and variables have other meanings than those of a borehole.
  ["bore-child", undefined],
  ["borehole", undefined],
  ["bore", "BORE"],
  ["diss", "DISS"],
  ["cpt", "CPT"],
];

function detectType(header: GefHeader, warn: GefSource["warn"]): GefType {
  const code = getReport(header)?.code;
  const found = REPORT_TYPES.find(([part]) =>
    code?.toLowerCase().includes(part),
  );
  if (!found) {
    warn({ type: "unknownReportType", value: code });
    return "CPT";
  }
  const [, type] = found;
  if (!type) {
    throw new GefError(
      "unsupportedReportType",
      `${code ?? ""} files are not supported`,
    );
  }
  return type;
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
  const type = detectType(header, warn);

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
