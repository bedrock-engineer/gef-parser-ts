import type { GefType } from "./types.js";

export interface Separators {
  columns: string;
  records: string;
}

/** What to use when a file doesn't declare its separators */
export const DEFAULT_SEPARATORS: Record<GefType, Separators> = {
  CPT: { columns: " ", records: "\r\n" },
  DISS: { columns: " ", records: "\r\n" },
  // Compulsory in GEF-BORE-Report, with these values
  BORE: { columns: ";", records: "!" },
};
