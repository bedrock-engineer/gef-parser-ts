import {
  ADDITIONAL_SOIL_CODES,
  ANTHROPOGENIC_ADMIXTURES,
  CALCIUM_CONTENT,
  COLOR_INTENSITIES,
  CONSISTENCY,
  GEOLOGICAL_INTERPRETATION,
  GLAUCONITE_CONTENT,
  GRAIN_SHAPE,
  GRAVEL_FRACTIONS,
  GRAVEL_MEDIAN_CLASSES,
  LAYERING,
  MAIN_COLORS,
  NEN5104_ADMIXTURES,
  NEN5104_GRADES,
  NEN5104_MAIN_SOILS,
  NEN5104_SOIL_CODES,
  NON_STANDARD_SOIL_CODES,
  PEAT_AMORPHOSITY,
  PEAT_TYPES,
  ROCK_HARDNESS,
  SAND_COMPACTION,
  SAND_MEDIAN_CLASSES,
  SAND_SPREAD,
  SECONDARY_COLORS,
  SHELL_CONTENT,
  STRATIGRAPHIC_UNITS,
  parseSoilCode,
  type SoilAdmixture,
  type SoilCode,
} from "./gef-bore-codes.js";

// Decoding of GEF-BORE layer codes, in steps:
//   1. look each code up once, which gives its kind and text (findBoreCode)
//   2. combine codes that belong together: colours (combineColors)
//   3. from that, write the sentence and group the codes by meaning

// =============================================================================
// Step 1: codes
// =============================================================================

export type BoreCodeKind =
  | "soil"
  | "colorIntensity"
  | "secondaryColor"
  | "mainColor"
  | "munsellColor"
  | "sandMedian"
  | "sandSpread"
  | "grainShape"
  | "gravelMedian"
  | "gravelFraction"
  | "peatAmorphosity"
  | "peatType"
  | "consistency"
  | "sandCompaction"
  | "rockHardness"
  | "shellContent"
  | "calciumContent"
  | "glauconiteContent"
  | "anthropogenicAdmixture"
  | "layering"
  | "geologicalInterpretation"
  | "formation";

export interface BoreCode {
  code: string;
  kind: BoreCodeKind;
  /** Dutch text, e.g. "met kleilagen" */
  text: string;
  /** Other meanings of the same code, which lost to this one */
  alternatives?: Array<{ kind: BoreCodeKind; text: string }>;
}

/**
 * Every code table with the kind of its codes. When a code is in more than one
 * table the first wins, so the spec's own tables precede our additions.
 */
const CODE_TABLES: ReadonlyArray<
  readonly [BoreCodeKind, Readonly<Record<string, string>>]
> = [
  ["soil", NEN5104_SOIL_CODES],
  ["soil", NON_STANDARD_SOIL_CODES],
  ["soil", ADDITIONAL_SOIL_CODES],
  ["colorIntensity", COLOR_INTENSITIES],
  ["secondaryColor", SECONDARY_COLORS],
  ["mainColor", MAIN_COLORS],
  ["sandMedian", SAND_MEDIAN_CLASSES],
  ["sandSpread", SAND_SPREAD],
  ["grainShape", GRAIN_SHAPE],
  ["gravelMedian", GRAVEL_MEDIAN_CLASSES],
  ["gravelFraction", GRAVEL_FRACTIONS],
  ["peatAmorphosity", PEAT_AMORPHOSITY],
  ["peatType", PEAT_TYPES],
  ["consistency", CONSISTENCY],
  ["sandCompaction", SAND_COMPACTION],
  ["rockHardness", ROCK_HARDNESS],
  ["shellContent", SHELL_CONTENT],
  ["calciumContent", CALCIUM_CONTENT],
  ["glauconiteContent", GLAUCONITE_CONTENT],
  ["anthropogenicAdmixture", ANTHROPOGENIC_ADMIXTURES],
  ["layering", LAYERING],
  ["geologicalInterpretation", GEOLOGICAL_INTERPRETATION],
  ["formation", STRATIGRAPHIC_UNITS],
];

const CODE_INDEX = new Map<string, BoreCode>();
for (const [kind, table] of CODE_TABLES) {
  for (const [code, text] of Object.entries(table)) {
    const winner = CODE_INDEX.get(code);
    if (!winner) {
      CODE_INDEX.set(code, { code, kind, text });
    } else if (winner.text !== text) {
      winner.alternatives = [...(winner.alternatives ?? []), { kind, text }];
    }
  }
}

// Munsell colour, e.g. "10YR5/6"
const MUNSELL_PATTERN = /^\d+(\.\d+)?[A-Z]{1,2}\d+(\.\d+)?\/\d+(\.\d+)?$/;

/**
 * Look up a single code of a borehole layer. Handles the codes of the spec's
 * tables, NEN 5104 soil codes composed from their parts ("Ks1h3") and Munsell
 * colours. Undefined when the code is none of these.
 */
export function findBoreCode(code: string): BoreCode | undefined {
  const known = CODE_INDEX.get(code);
  if (known) {
    return known;
  }
  if (MUNSELL_PATTERN.test(code)) {
    return { code, kind: "munsellColor", text: code };
  }
  const soil = parseSoilCode(code);
  if (isComposedSoilCode(soil, code)) {
    return { code, kind: "soil", text: composeSoilText(soil) };
  }
  return undefined;
}

/** findBoreCode for codes at a place where only codes are expected */
function findBoreCodeAnyCase(code: string): BoreCode | undefined {
  return findBoreCode(code) ?? CODE_INDEX.get(code.toUpperCase());
}

/** Whether the soil code grammar accounts for all of `code` */
function isComposedSoilCode(soil: SoilCode, code: string): boolean {
  const { main, admixtures } = soil;
  const parsed = admixtures.map(
    ({ letter, grade }) => `${letter}${grade ?? ""}`,
  );
  return (
    main !== "" &&
    main + parsed.join("") === code &&
    admixtures.every(({ letter }) => Object.hasOwn(NEN5104_ADMIXTURES, letter))
  );
}

/**
 * Grade adverb for an admixture. Tabel 2.15 verbalizes grade 3 as "matig"
 * inside the veen triangle (Vk3 "matig kleiig", Vz3 "matig zandig"), unlike
 * everywhere else where 3 is "sterk" (Ks3, g3, h3, ...).
 */
function admixtureGradeWord(
  main: string,
  { letter, grade }: SoilAdmixture,
): string | undefined {
  if (grade === undefined) {
    return undefined;
  }
  if (main === "V" && grade === 3 && (letter === "k" || letter === "z")) {
    return "matig";
  }
  return NEN5104_GRADES[grade];
}

/** "Ks1h3" -> "Klei, zwak siltig, sterk humeus" */
function composeSoilText({ main, admixtures }: SoilCode): string {
  const soilName = NEN5104_MAIN_SOILS[main] ?? main;
  const parts = [soilName.charAt(0).toUpperCase() + soilName.slice(1)];
  for (const admixture of admixtures) {
    const spec = NEN5104_ADMIXTURES[admixture.letter];
    if (spec === undefined) {
      continue; // unknown admixture letter — skip, keep the rest readable
    }
    const gradeWord = admixtureGradeWord(main, admixture);
    parts.push(gradeWord ? `${gradeWord} ${spec.adjective}` : spec.adjective);
  }
  return parts.join(", ");
}

/** Split a layer's code field into its codes; tolerates "DEZ, TW" */
function splitCodes(field: string): Array<string> {
  return field.split(/[\s,]+/).filter(Boolean);
}

/**
 * Whether a text field holds codes rather than a free remark. The spec gives
 * each its own position, but real files put several code fields in a row or a
 * remark straight after the soil code, so this goes by content. Codes are
 * uppercase; one we don't know still counts when it stands alone or among as
 * many known codes.
 */
function isCodeField(field: string): boolean {
  const codes = splitCodes(field);
  const unknown = codes.filter((code) => !findBoreCode(code));
  return (
    unknown.every((code) => /^[A-Z][A-Z0-9]{0,4}$/.test(code)) &&
    (codes.length === 1 || unknown.length <= codes.length / 2)
  );
}

// =============================================================================
// Step 2: colours
// =============================================================================

/**
 * One colour. The spec gives intensity, second colour and main colour as
 * separate codes: "DO TBR GE" is "donker bruin-geel" (par. 2.3.2.2-2.3.2.4).
 */
export interface BoreColor {
  /** Code for light (LI) or dark (DO) */
  intensity?: string;
  /** Code of the second colour, e.g. "TBR" (bruin-) */
  secondary?: string;
  /** Code of the main colour, e.g. "GE" (geel) */
  main?: string;
  /** Munsell notation, e.g. "10YR5/6" */
  munsell?: string;
  /** Dutch text, e.g. "donker bruin-geel" */
  text: string;
}

type LayerPart =
  | { type: "code"; text: string; code: BoreCode }
  | { type: "color"; text: string; color: BoreColor }
  | { type: "unknown"; text: string };

// The order of these within a colour
const COLOR_FIELDS = {
  colorIntensity: "intensity",
  secondaryColor: "secondary",
  mainColor: "main",
} as const;
const COLOR_ORDER = ["intensity", "secondary", "main"] as const;

/** Look up codes in order, and join successive colour codes into one colour */
function decodeCodes(codes: Array<string>): Array<LayerPart> {
  const parts: Array<LayerPart> = [];
  let open: BoreColor | null = null; // colour that can still be extended

  for (const rawCode of codes) {
    const found = findBoreCodeAnyCase(rawCode);
    if (!found) {
      parts.push({ type: "unknown", text: rawCode });
      open = null;
      continue;
    }

    const { code, kind, text } = found;
    if (kind === "munsellColor") {
      const color = { munsell: code, text };
      parts.push({ type: "color", text, color });
      open = null;
      continue;
    }
    if (!(kind in COLOR_FIELDS)) {
      parts.push({ type: "code", text, code: found });
      open = null;
      continue;
    }

    const field = COLOR_FIELDS[kind as keyof typeof COLOR_FIELDS];
    const last = parts.at(-1);
    // A colour takes another code only if that comes later in the order
    if (
      open &&
      last &&
      COLOR_ORDER.slice(COLOR_ORDER.indexOf(field)).every((f) => !open?.[f])
    ) {
      open[field] = code;
      // The text of a second colour ends in a hyphen: "bruin-" + "geel"
      open.text += (open.text.endsWith("-") ? "" : " ") + text;
      last.text = open.text;
    } else {
      open = { [field]: code, text };
      parts.push({ type: "color", text, color: open });
    }
  }

  return parts;
}

// =============================================================================
// Step 3: layers
// =============================================================================

/** The codes of a layer after its soil code, grouped by meaning */
export interface BoreLayerDetails {
  colors: Array<BoreColor>;
  /** Stratigraphic units, e.g. "Formatie van Kreftenheye" */
  formations: Array<BoreCode>;
  /** All other codes; `kind` says what each describes */
  other: Array<BoreCode>;
  /** Codes that are not in any table */
  unknown: Array<string>;
}

export interface DecodedBoreLayer {
  soilCode: string;
  additionalCodes: Array<string>;
  soil: SoilCode;
  soilText: string;
  details: BoreLayerDetails;
  remark: string | undefined;
}

/**
 * Text of the soil code that opens a layer: the verbatim text of the spec's
 * tables if there is one, otherwise composed from its parts. Undefined when it
 * isn't a soil code.
 */
function findSoilText(lithology: string): string | undefined {
  const found = findBoreCodeAnyCase(lithology);
  if (found) {
    return found.kind === "soil" ? found.text : undefined;
  }
  const soil = parseSoilCode(lithology);
  return soil.main ? composeSoilText(soil) : undefined;
}

function decode([first = "", ...rest]: Array<string>): {
  text: string;
  parts: Array<LayerPart>;
} {
  const soilText = findSoilText(first);
  const parts = decodeCodes(
    soilText === undefined && first ? [first, ...rest] : rest,
  );
  const texts = parts.map((part) => part.text);
  return {
    text: (soilText === undefined ? texts : [soilText, ...texts]).join(", "),
    parts,
  };
}

/**
 * Decode the text fields of a layer, quotes removed: the soil code, followed by
 * any number of fields with codes or remarks.
 */
export function decodeBoreLayer(fields: Array<string>): DecodedBoreLayer {
  const [soilCode = "", ...otherFields] = fields;
  const filledIn = otherFields.filter((field) => field.trim() !== "");
  const additionalCodes = filledIn.filter((field) => isCodeField(field));
  const remarks = filledIn.filter((field) => !isCodeField(field));

  const { text, parts } = decode(
    [soilCode, ...additionalCodes].flatMap(splitCodes),
  );

  const details: BoreLayerDetails = {
    colors: [],
    formations: [],
    other: [],
    unknown: [],
  };
  for (const part of parts) {
    if (part.type === "color") {
      details.colors.push(part.color);
    } else if (part.type === "unknown") {
      details.unknown.push(part.text);
    } else if (part.code.kind === "formation") {
      details.formations.push(part.code);
    } else {
      details.other.push(part.code);
    }
  }

  return {
    soilCode,
    additionalCodes,
    soil: parseSoilCode(soilCode),
    soilText: text,
    details,
    remark: remarks.length > 0 ? remarks.join(", ") : undefined,
  };
}

/**
 * Render an already-parsed soil code to its Dutch description; the
 * structure-level counterpart of `decodeBoreCode` for callers that hold a
 * `SoilCode` (from `parseSoilCode` or `parseSoilDescription`).
 */
export function describeSoilCode(soil: SoilCode): string {
  return decode([soil.lithology, ...soil.qualifiers]).text;
}

/**
 * Decode a string of GEF-BORE codes to its Dutch description: single codes,
 * composite NEN 5104 codes ("Ks1h3"), and trailing qualifiers ("Zs1 GCZ" ->
 * "Zand, zwak siltig, glauconietzand"). Unknown codes are kept verbatim.
 */
export function decodeBoreCode(code: string): string {
  return describeSoilCode(parseSoilCode(code));
}
