import {
  HEIGHT_DETERMINATION_CODES_NL,
  POSITION_DETERMINATION_CODES_NL,
} from "./location-codes.js";
import type { CodeSpec, ItemSpec } from "./types.js";

// The numbers of #MEASUREMENTVAR, #MEASUREMENTTEXT, #SPECIMENVAR and
// #SPECIMENTEXT in GEF-BORE-Report 1.0.0, which is in Dutch

/** #MEASUREMENTVAR, without those of the drilling sections */
export const BORE_MEASUREMENTS = [
  {
    id: 13,
    key: "preExcavatedDepth",
    unit: "m",
    description: "Voorgegraven diepte",
    category: "borehole_geometry",
  },
  {
    id: 14,
    key: "meanHighestGroundwaterLevel",
    unit: "m",
    description: "GHG (gemiddeld hoogste grondwaterstand)",
    category: "groundwater",
  },
  {
    id: 15,
    key: "meanLowestGroundwaterLevel",
    unit: "m",
    description: "GLG (gemiddeld laagste grondwaterstand)",
    category: "groundwater",
  },
  {
    id: 16,
    key: "finalDepth",
    unit: "m",
    description: "Einddiepte",
    category: "borehole_geometry",
  },
  {
    id: 17,
    key: "drillingFluidConsumption",
    unit: "l",
    description: "Verbruik boor- en steunvloeistof",
    category: "drilling_equipment",
  },
  {
    id: 18,
    key: "groundwaterLevelDuringDrilling",
    unit: "m",
    description: "Grondwaterstand tijdens boren",
    category: "groundwater",
  },
  {
    id: 19,
    key: "standpipeCount",
    unit: "-",
    description: "Aantal peilbuizen",
    category: "monitoring_wells",
  },
] as const satisfies ReadonlyArray<ItemSpec>;

/** #MEASUREMENTTEXT, without those of the drilling sections */
export const BORE_TEXTS = [
  {
    id: 1,
    key: "client",
    description: "Opdrachtgever",
    category: "project_info",
  },
  {
    id: 2,
    key: "investigationPurpose",
    description: "Doel onderzoek",
    category: "project_info",
  },
  {
    id: 3,
    key: "locationName",
    description: "Plaats uitvoering",
    category: "location",
  },
  {
    id: 4,
    key: "drilledAccordingToNen5119",
    description: "Boring volgens NEN5119 uitgevoerd",
    category: "project_info",
  },
  {
    id: 5,
    key: "descriptionDate",
    description: "Datum boorbeschrijving",
    category: "project_info",
  },
  {
    id: 6,
    key: "describedBy",
    description: "Beschrijver lagen",
    category: "personnel",
  },
  {
    id: 7,
    key: "ownCoordinateSystem",
    description: "Locaal coördinatensysteem",
    category: "reference_system",
  },
  {
    id: 8,
    key: "ownReferenceLevel",
    description: "Locaal referentiesysteem",
    category: "reference_system",
  },
  {
    id: 9,
    key: "fixedHorizontalLevel",
    description: "Vast horizontaal niveau",
    category: "reference_system",
  },
  {
    id: 11,
    key: "heightDeterminationMethod",
    description: "Methode maaiveldhoogtebepaling",
    category: "elevation_determination",
    codes: HEIGHT_DETERMINATION_CODES_NL,
  },
  {
    id: 12,
    key: "positionDeterminationMethod",
    description: "Methode plaatsbepaling",
    category: "position_determination",
    codes: POSITION_DETERMINATION_CODES_NL,
  },
  {
    id: 13,
    key: "drillingCompany",
    description: "Boorfirma",
    category: "personnel",
  },
  {
    id: 14,
    key: "confidentiality",
    description: "Vertrouwelijkheid boorbeschrijving",
    category: "data_management",
    codes: [
      { code: "Ja", text: "vertrouwelijk" },
      { code: "Nee", text: "openbaar" },
    ],
  },
  {
    id: 15,
    key: "confidentialUntil",
    description: "Einddatum geheimhouding",
    category: "data_management",
  },
  {
    id: 16,
    key: "drillingDate",
    description: "Datum boring",
    category: "project_info",
  },
  {
    id: 17,
    key: "soilMoisture",
    description: "Vochtigheidstoestand beschreven grond",
    category: "sample_condition",
    codes: [
      { code: "droog", text: "droge grond" },
      { code: "nat", text: "veldvochtige grond" },
    ],
  },
  {
    id: 18,
    key: "standpipePresent",
    description: "Aanwezigheid peilbuis",
    category: "monitoring_wells",
    codes: [
      { code: "Ja", text: "peilbuis aanwezig" },
      { code: "Nee", text: "peilbuis afwezig" },
    ],
  },
  {
    id: 19,
    key: "drillingEndDate",
    description: "Einddatum boring",
    category: "project_info",
  },
  {
    id: 20,
    key: "relatedCpt",
    description: "Koppeling met sondering",
    category: "related_investigations",
  },
  {
    id: 21,
    key: "drillingFluidUsed",
    description: "Gebruik boor- en steunvloeistof",
    category: "drilling_methods",
  },
  {
    id: 22,
    key: "drillingFluid",
    description: "Omschrijving boor- en steunvloeistof",
    category: "drilling_methods",
  },
  {
    id: 23,
    key: "drillMaster",
    description: "Boormeester",
    category: "personnel",
  },
] as const satisfies ReadonlyArray<ItemSpec>;

/**
 * A borehole has up to ten sections with a drilling method of their own. Section
 * i (from 0) has its method in #MEASUREMENTTEXT methodText + i, and its bottom
 * and diameter in #MEASUREMENTVAR depthBottomVar + 2i and diameterVar + 2i.
 */
export const DRILLING_SECTIONS = {
  count: 10,
  methodText: 31,
  depthBottomVar: 31,
  diameterVar: 32,
} as const;

export const DRILLING_METHOD_CODES: ReadonlyArray<CodeSpec> = [
  { code: "ACK", text: "Ackermann-steekboring" },
  { code: "AVE", text: "Avegaarboring" },
  { code: "AVH", text: "Holle avegaarboring" },
  { code: "AVS", text: "Avegaar-steekboring" },
  { code: "BES", text: "Begemann-steekboring" },
  { code: "BEI", text: "Beitel" },
  { code: "BSA", text: "Beeker-sampler" },
  { code: "BEV", text: "Bevriezen" },
  { code: "CFL", text: "Counter-flushboring" },
  { code: "DRC", text: "Dropcorer" },
  { code: "EDM", text: "Edelmanboring" },
  { code: "GD1", text: "Geodoff 1 boring" },
  { code: "GD2", text: "Geodoff 2 boring" },
  { code: "GD3", text: "Geodoff 3 boring" },
  { code: "GUT", text: "Guts" },
  { code: "GRA", text: "Graven" },
  { code: "HAH", text: "Hamon happer" },
  { code: "HAN", text: "Handboring" },
  { code: "HAP", text: "Hapmonster" },
  { code: "KER", text: "Kernboring" },
  { code: "LEP", text: "Lepelboring" },
  { code: "LUC", text: "Luchtliftboring" },
  { code: "LUH", text: "Luchthamer" },
  { code: "ONT", text: "Ontsluiting" },
  { code: "OSC", text: "Oscorer" },
  { code: "PIS", text: "Pistoncorer" },
  { code: "PUL", text: "Pulsboring" },
  { code: "PUH", text: "Handpuls" },
  { code: "PUK", text: "Pulsboring (lichte stelling)" },
  { code: "PUM", text: "Pulsboring (mechanisch)" },
  { code: "RAM", text: "Ramguts" },
  { code: "RFL", text: "Ro-flushboring" },
  { code: "RIV", text: "Riverside boring" },
  { code: "SFC", text: "Straight-flushboring met core sampling" },
  { code: "SFL", text: "Straight-flushboring" },
  { code: "SLB", text: "Slibsteker" },
  { code: "SPI", text: "Spiraalboring" },
  { code: "SPO", text: "Spoelboring" },
  { code: "SPS", text: "Spoelboring met steekmonsters" },
  { code: "SPU", text: "Spuitboring" },
  { code: "STE", text: "Steekboring" },
  { code: "TRF", text: "Trilflipboring" },
  { code: "TRI", text: "Trilboring" },
  { code: "VDS", text: "Van der Staay boring" },
  { code: "VVH", text: "Van Veen happer" },
  { code: "VIB", text: "Vibrocorer" },
  { code: "ZEN", text: "Zenkovitchboring" },
  { code: "ZUI", text: "Zuigboring" },
];

/**
 * Specimen k (from 1) has each property at offset + 7k of #SPECIMENVAR or
 * #SPECIMENTEXT
 */
export const SPECIMENS = {
  max: 200,
  step: 7,
  variables: { depthTop: 4, depthBottom: 5, diameter: 6, samplerDiameter: 7 },
  texts: {
    code: 4,
    date: 5,
    time: 6,
    disturbance: 7,
    sampler: 8,
    samplerWall: 9,
    method: 10,
  },
  /** #SPECIMENTEXT about all specimens */
  remarkIds: [1, 2, 3, 4, 5],
  /** #SPECIMENVAR with the number of specimens */
  countId: 1,
} as const;

export const DISTURBANCE_CODES: ReadonlyArray<CodeSpec> = [
  { code: "G", text: "Geroerd" },
  { code: "O", text: "Ongeroerd" },
];

export const SAMPLER_CODES: ReadonlyArray<CodeSpec> = [
  { code: "AMS", text: "Ackermann-apparaat" },
  { code: "BMS", text: "Begemann-continu-monstersteekapparaat" },
  { code: "DMS", text: "Druksteekapparaat" },
  { code: "ZMS", text: "Zuiger-monstersteekapparaat" },
  { code: "OMS", text: "Open monstersteekapparaat" },
  { code: "SMS", text: "Monstersteekapparaat SPT" },
];

export const SAMPLER_WALL_CODES: ReadonlyArray<CodeSpec> = [
  { code: "DIK", text: "Dikwandig" },
  { code: "DUN", text: "Dunwandig" },
];

export const SAMPLING_METHOD_CODES: ReadonlyArray<CodeSpec> = [
  { code: "D", text: "Drukken" },
  { code: "H", text: "Hameren" },
];
