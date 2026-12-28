import { GefError } from "./errors.js";
import type { WarningDetails } from "./warnings.js";

// Layer 1: from text to header lines and a data block, without any meaning

export interface HeaderLine {
  /** In capitals, e.g. "TESTID" */
  name: string;
  /** What is after the "=", split at the commas */
  fields: Array<string>;
  /** Line of the file, from 1 */
  line: number;
}

interface GefTokens {
  lines: Array<HeaderLine>;
  /** The data block, as it is in the file; undefined without #EOH */
  data: string | undefined;
  /** Line of the file that the data block starts on */
  dataLine: number;
}

/**
 * Text of a file. Most files are UTF-8, but older software writes Windows-1252,
 * which is hardly ever valid UTF-8.
 */
export function decodeText(input: string | ArrayBuffer | Uint8Array): string {
  if (typeof input === "string") {
    return input;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(input);
  } catch {
    return new TextDecoder("windows-1252").decode(input);
  }
}

/** Split at commas. "\,", "\#", "\=" and "\\" are the characters themselves. */
function splitFields(value: string): Array<string> {
  const fields: Array<string> = [];
  let field = "";
  for (let i = 0; i < value.length; i++) {
    const char = value.charAt(i);
    // A backslash escapes only these four characters. Before any other it is
    // kept, as in a Windows path such as "C:\data".
    if (char === "\\" && /[\\,#=]/.test(value.charAt(i + 1))) {
      i++;
      field += value.charAt(i);
    } else if (char === ",") {
      fields.push(field.trim());
      field = "";
    } else {
      field += char;
    }
  }
  fields.push(field.trim());
  return fields;
}

export function tokenize(
  input: string,
  warn: (warning: WarningDetails) => void,
): GefTokens {
  // Files from very old systems have only CR
  const text = input.includes("\n") ? input : input.replaceAll("\r", "\n");

  const lines: Array<HeaderLine> = [];
  const unreadable: Array<{ value: string; line: number }> = [];
  let start = text.startsWith("\uFEFF") ? 1 : 0;
  let line = 0;
  let isEnded = false;
  let lastHeaderLine = 0;

  while (start < text.length && !isEnded) {
    const newline = text.indexOf("\n", start);
    const end = newline === -1 ? text.length : newline;
    const content = text.slice(start, end).trim();
    line++;
    start = end + 1;

    // The end of the header: "#EOH=", also with spaces ("#EOH = "), in any
    // case, and without the "=" or the "#". Missing it would lose the whole
    // data block, so this is more lenient than the other header lines.
    if (/^#?\s*EOH\s*(=|$)/i.test(content)) {
      isEnded = true;
      lastHeaderLine = line;
      continue;
    }
    // A header line: "#NAME= value". Spaces may surround the name ("# Zid =
    // ..."), and its case is evened out below. The value is all after the first
    // "=", so "#COMMENT= x = y" keeps "x = y". A line without the "#" or the
    // "=" is not a header line.
    const match = /^#\s*([^\s=]+)\s*=(.*)$/.exec(content);
    if (match) {
      const [, name = "", value = ""] = match;
      lines.push({
        name: name.toUpperCase(),
        fields: splitFields(value),
        line,
      });
      lastHeaderLine = line;
    } else if (content !== "") {
      unreadable.push({ value: content, line });
    }
  }

  if (lines.length === 0) {
    throw new GefError("notGef", "The text has no GEF header lines");
  }
  if (!isEnded) {
    warn({ type: "missingEndOfHeader" });
  }
  // Without #EOH, what follows the last header line may be data
  for (const { value, line } of unreadable) {
    if (line < lastHeaderLine) {
      // The name of the header line it seems to be, for the warning:
      // "MEASUREMENTTEXT" in "MEASUREMENTTEXT= 6, onbek". None for a line
      // without "=", such as text that is no header line at all.
      const [, header] = /^#?\s*([A-Z]+)\s*=/i.exec(value) ?? [];
      const reason = value.startsWith("#")
        ? 'there is no "=" after the name'
        : 'it does not start with "#"';
      warn({
        type: "invalidHeader",
        header: header?.toUpperCase(),
        line,
        value,
        reason,
      });
    }
  }

  return {
    lines,
    data: isEnded ? text.slice(start) : undefined,
    dataLine: line + 1,
  };
}
