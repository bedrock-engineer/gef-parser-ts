export type GefErrorCode =
  /** No GEF header lines in the text */
  | "notGef"
  | "sieveNotSupported"
  | "boreChildNotSupported"
  | "boreholeReportNotSupported"
  /** Only with the `strict` option */
  | "invalidHeader";

/** Why a file can't be parsed at all */
export class GefError extends Error {
  readonly code: GefErrorCode;
  /** Line of the file, for "invalidHeader" */
  readonly line: number | undefined;

  constructor(code: GefErrorCode, message: string, line?: number) {
    super(message);
    this.name = "GefError";
    this.code = code;
    this.line = line;
  }
}
