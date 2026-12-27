import { readFileSync } from "node:fs";
import { parseGefFile } from "../dist/index.js";

export const readText = (name) =>
  readFileSync(new URL(name, import.meta.url), "utf-8");

export const parseFixture = (name) =>
  parseGefFile(readFileSync(new URL(name, import.meta.url)));

/** A fixture with extra lines at the end of its header */
export const withLines = (name, ...lines) =>
  parseGefFile(
    readText(name).replace("#EOH", () => [...lines, "#EOH"].join("\n")),
  );

const parseReport = (report, header, data = []) =>
  parseGefFile(
    [
      "#GEFID= 1,1,0",
      `#REPORTCODE= ${report}`,
      ...header,
      "#EOH=",
      ...data,
      "",
    ].join("\n"),
  );

export const parseCpt = (header, data) =>
  parseReport("GEF-CPT-Report,1,1,2", header, data);
export const parseDiss = (header, data) =>
  parseReport("GEF-DISS-Report,1,0,0", header, data);
export const parseBore = (header, data) =>
  parseReport("GEF-BORE-Report,1,0,0", header, data);

export const LENGTH = "#COLUMNINFO= 1, m, lengte, 1";
export const CONE = "#COLUMNINFO= 2, MPa, qc, 2";

export const ofType = ({ warnings }, type) =>
  warnings.filter((warning) => warning.type === type);

/** The ids of the texts, or other items, that are missing */
export const missingIds = (file, header = "MEASUREMENTTEXT") =>
  ofType(file, "missingRequiredItem")
    .filter((warning) => warning.header === header)
    .map(({ id }) => id);
