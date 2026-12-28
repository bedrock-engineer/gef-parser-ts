import type { CodeSpec } from "./types.js";

// How the position and height of a test were determined, from the GEF-CPT spec
// (in English) and the GEF-BORE spec (in Dutch)

export const POSITION_DETERMINATION_CODES: ReadonlyArray<CodeSpec> = [
  { code: "LMET", text: "Measured, surveying" },
  { code: "LGPS", text: "Measured, GPS" },
  { code: "LDGM", text: "Measured, diff. GPS, > 5 m" },
  { code: "LDGN", text: "Measured, diff. GPS, between 1 and 5 m" },
  { code: "LDGZ", text: "Measured, diff. GPS, < 1m" },
  { code: "LGOV", text: "Measured, other methods" },
  { code: "LT10", text: "Estimated, Topographic map 1:10.000" },
  { code: "LT25", text: "Estimated, Topographic map 1:25.000" },
  { code: "LT50", text: "Estimated, Topographic map 1:50.000" },
  { code: "LD01", text: "Estimated, detailed map 1:100" },
  { code: "LD02", text: "Estimated, detailed map 1:200" },
  { code: "LD05", text: "Estimated, detailed map 1:500" },
  { code: "LD10", text: "Estimated, detailed map 1:1000" },
  { code: "LD25", text: "Estimated, detailed map 1:2500" },
  { code: "LSOV", text: "Estimated, other methods" },
  { code: "LONB", text: "Estimated, method unknown" },
];

export const HEIGHT_DETERMINATION_CODES: ReadonlyArray<CodeSpec> = [
  { code: "MMET", text: "Measured, surveying" },
  { code: "MDGP", text: "Measured, differential GPS" },
  { code: "MGOV", text: "Measured, other methods" },
  { code: "MH10", text: "Estimated, contour map 1:10.000" },
  { code: "MT25", text: "Estimated, Topographic map 1:25.000" },
  { code: "MT50", text: "Estimated, Topographic map 1:50.000" },
  { code: "MAHN", text: "Estimated, Actueel Hoogtebestand Nederland" },
  { code: "MSOV", text: "Estimated, other methods" },
  { code: "MONB", text: "Estimated, unknown method" },
  { code: "MFIC", text: "Fictive value" },
];

export const POSITION_DETERMINATION_CODES_NL: ReadonlyArray<CodeSpec> = [
  { code: "LMET", text: "Gemeten, landmeting" },
  { code: "LGPS", text: "Gemeten, GPS" },
  { code: "LDGM", text: "Gemeten, diff. GPS, > 5 m" },
  { code: "LDGN", text: "Gemeten, diff. GPS, 1 - < 5 m" },
  { code: "LDGZ", text: "Gemeten, diff. GPS, < 1m" },
  { code: "LGOV", text: "Gemeten, overige methoden" },
  { code: "LT10", text: "Geschat, Topografische Kaart 1:10.000" },
  { code: "LT25", text: "Geschat, Topografische Kaart 1:25.000" },
  { code: "LT50", text: "Geschat, Topografische Kaart 1:50.000" },
  { code: "LD01", text: "Geschat, detailkaart 1:100" },
  { code: "LD02", text: "Geschat, detailkaart 1:200" },
  { code: "LD05", text: "Geschat, detailkaart 1:500" },
  { code: "LD10", text: "Geschat, detailkaart 1:1000" },
  { code: "LD25", text: "Geschat, detailkaart 1:2500" },
  { code: "LSOV", text: "Geschat, overige methoden" },
  { code: "LONB", text: "Geschat, methode onbekend" },
];

export const HEIGHT_DETERMINATION_CODES_NL: ReadonlyArray<CodeSpec> = [
  { code: "MMET", text: "Gemeten, landmeting" },
  { code: "MDGP", text: "Gemeten, differentieel GPS" },
  { code: "MGOV", text: "Gemeten, overige methoden" },
  { code: "MH10", text: "Geschat, Hoogtekaart 1:10.000" },
  { code: "MT25", text: "Geschat, Topografische Kaart 1:25.000" },
  { code: "MT50", text: "Geschat, Topografische Kaart 1:50.000" },
  { code: "MAHN", text: "Geschat, Actueel Hoogtebestand Nederland" },
  { code: "MSOV", text: "Geschat, overige bepalingsmethoden" },
  { code: "MONB", text: "Geschat, methode onbekend" },
  { code: "MFIC", text: "Fictieve waarde" },
];
