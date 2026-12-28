/** Names and codes are those of the EPSG register, where it has the system */
export interface CoordinateSystem {
  /** Code in #XYID */
  code: string;
  name: string;
  epsg: string | undefined;
}

export interface HeightSystem {
  /** Code in #ZID */
  code: string;
  name: string;
  /** Short name such as "NAP"; undefined for the file's own system */
  abbreviation: string | undefined;
  epsg: string | undefined;
}

/** Systems of #XYID */
export const COORDINATE_SYSTEMS: ReadonlyArray<CoordinateSystem> = [
  { code: "00000", name: "Local coordinate system", epsg: undefined },
  { code: "00001", name: "WGS 84", epsg: "EPSG:4326" },
  // Has many zones, and GEF doesn't say which
  { code: "01000", name: "State Plane Coordinate System", epsg: undefined },
  { code: "31000", name: "Amersfoort / RD New", epsg: "EPSG:28992" },
  // Not in the spec: the BRO writes the EPSG code of RD on purpose
  { code: "28992", name: "Amersfoort / RD New", epsg: "EPSG:28992" },
  // The spec's "UTM-3N" and "UTM-9N": that is the central meridian, not the zone
  { code: "31001", name: "ED50 / UTM zone 31N", epsg: "EPSG:23031" },
  { code: "31002", name: "ED50 / UTM zone 32N", epsg: "EPSG:23032" },
  { code: "32000", name: "BD72 / Belgian Lambert 72", epsg: "EPSG:31370" },
  {
    code: "49000",
    name: "DHDN / 3-degree Gauss-Kruger zone 3",
    epsg: "EPSG:31467",
  },
];

/** Systems of #ZID */
export const HEIGHT_SYSTEMS: ReadonlyArray<HeightSystem> = [
  {
    code: "00000",
    name: "Local height system",
    abbreviation: undefined,
    epsg: undefined,
  },
  {
    code: "00001",
    name: "Low Low Water Spring",
    abbreviation: "LLWS",
    epsg: undefined,
  },
  {
    code: "31000",
    name: "NAP height",
    abbreviation: "NAP",
    epsg: "EPSG:5709",
  },
  // Both Belgian codes: 0 m is mean low water at Ostend
  {
    code: "32000",
    name: "Ostend height",
    abbreviation: "TAW",
    epsg: "EPSG:5710",
  },
  {
    code: "32001",
    name: "Ostend height",
    abbreviation: "TAW",
    epsg: "EPSG:5710",
  },
  // Normalnull, the German height system before 1993
  {
    code: "49000",
    name: "DHHN12 height",
    abbreviation: "NN",
    epsg: "EPSG:7699",
  },
];
