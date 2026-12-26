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
import * as dino from "./gef-bore-dino-codes.js";

// Decoding of GEF-BORE layer codes, in steps:
//   1. look each code up once, which gives its kind and text (findBoreCode)
//   2. from that, write the sentence and group the codes by meaning, taking
//      successive colour codes together (decodeCodes)

// =============================================================================
// Step 1: codes
// =============================================================================

/** Codes that together form one colour, see BoreColor */
type ColorKind =
  "colorIntensity" | "secondaryColor" | "mainColor" | "munsellColor";

/**
 * What a code describes: one per characteristic of par. 2.3.2 of the spec, and
 * further ones for DINO codes. Named as in the BRO where that has the same.
 */
type Characteristic =
  | "soil"
  | "sandMedianClass"
  | "sandSpread"
  | "grainShape"
  | "gravelMedianClass"
  | "gravelFraction"
  | "peatAmorphosity"
  | "peatType"
  | "consistency"
  | "sandCompaction"
  | "rockHardness"
  | "shellContent"
  | "carbonateContentClass"
  | "glauconiteContent"
  | "anthropogenicAdmixture"
  | "layering"
  | "geologicalInterpretation"
  | "coarseAdmixture"
  | "sublayer"
  | "sublayerThickness"
  | "mottles"
  | "sandVariegation"
  | "gravelShape"
  | "gravelKind"
  | "plantRemains"
  | "shells"
  | "mineralContent"
  | "neoformation"
  | "admixture"
  | "layerBoundary"
  | "trend"
  | "pedology"
  | "formations";

type BoreCodeKind = ColorKind | Characteristic;

export interface BoreCode {
  code: string;
  /** Dutch text, e.g. "met kleilagen" */
  text: string;
}

interface KnownCode extends BoreCode {
  kind: BoreCodeKind;
}

type CodeTables = ReadonlyArray<
  readonly [BoreCodeKind, Readonly<Record<string, string>>]
>;

/** One index of all tables; a code in more than one keeps its first meaning */
function indexCodes(tables: CodeTables): Map<string, KnownCode> {
  const index = new Map<string, KnownCode>();
  for (const [kind, table] of tables) {
    for (const [code, text] of Object.entries(table)) {
      if (!index.has(code)) {
        index.set(code, { code, kind, text });
      }
    }
  }
  return index;
}

/** The codes of GEF-BORE-Report, with our additions */
const GEF_CODES = indexCodes([
  ["soil", NEN5104_SOIL_CODES],
  ["soil", NON_STANDARD_SOIL_CODES],
  ["soil", ADDITIONAL_SOIL_CODES],
  ["colorIntensity", COLOR_INTENSITIES],
  ["secondaryColor", SECONDARY_COLORS],
  ["mainColor", MAIN_COLORS],
  ["sandMedianClass", SAND_MEDIAN_CLASSES],
  ["sandSpread", SAND_SPREAD],
  ["grainShape", GRAIN_SHAPE],
  ["gravelMedianClass", GRAVEL_MEDIAN_CLASSES],
  ["gravelFraction", GRAVEL_FRACTIONS],
  ["peatAmorphosity", PEAT_AMORPHOSITY],
  ["peatType", PEAT_TYPES],
  ["consistency", CONSISTENCY],
  ["sandCompaction", SAND_COMPACTION],
  ["rockHardness", ROCK_HARDNESS],
  ["shellContent", SHELL_CONTENT],
  ["carbonateContentClass", CALCIUM_CONTENT],
  ["glauconiteContent", GLAUCONITE_CONTENT],
  ["anthropogenicAdmixture", ANTHROPOGENIC_ADMIXTURES],
  ["layering", LAYERING],
  ["geologicalInterpretation", GEOLOGICAL_INTERPRETATION],
  ["formations", STRATIGRAPHIC_UNITS],
]);

const DINO_CODES = indexCodes([
  ["soil", dino.DINO_SOILS],
  ["coarseAdmixture", dino.DINO_COARSE_ADMIXTURES],
  ["sublayer", dino.DINO_SUBLAYERS],
  ["sublayerThickness", dino.DINO_SUBLAYER_THICKNESS],
  ["mainColor", dino.DINO_MAIN_COLORS],
  ["mottles", dino.DINO_MOTTLES],
  ["sandMedianClass", dino.DINO_SAND_MEDIANS],
  ["sandSpread", dino.DINO_SAND_SPREAD],
  ["sandVariegation", dino.DINO_SAND_VARIEGATION],
  ["gravelMedianClass", dino.DINO_GRAVEL_MEDIANS],
  ["gravelFraction", dino.DINO_GRAVEL_FRACTIONS],
  ["gravelShape", dino.DINO_GRAVEL_SHAPES],
  ["gravelKind", dino.DINO_GRAVEL_KINDS],
  ["peatAmorphosity", dino.DINO_PEAT_AMORPHOSITY],
  ["sandCompaction", dino.DINO_SAND_COMPACTION],
  ["plantRemains", dino.DINO_PLANT_REMAINS],
  ["shells", dino.DINO_SHELLS],
  ["mineralContent", dino.DINO_MINERALS],
  ["neoformation", dino.DINO_NEOFORMATIONS],
  ["admixture", dino.DINO_ADMIXTURES],
  ["anthropogenicAdmixture", dino.DINO_ANTHROPOGENIC_ADMIXTURES],
  ["layering", dino.DINO_LAYERING],
  ["layerBoundary", dino.DINO_LAYER_BOUNDARIES],
  ["trend", dino.DINO_TRENDS],
  ["pedology", dino.DINO_PEDOLOGY],
  ["geologicalInterpretation", dino.DINO_GEOLOGICAL_INTERPRETATIONS],
  ["formations", dino.DINO_STRATIGRAPHIC_UNITS],
]);

// Munsell colour, e.g. "10YR5/6"
const MUNSELL_PATTERN = /^\d+(\.\d+)?[A-Z]{1,2}\d+(\.\d+)?\/\d+(\.\d+)?$/;

/**
 * Look up a single code of a borehole layer. Handles the codes of GEF-BORE-Report
 * and DINO, NEN 5104 soil codes composed from their parts ("Ks1h3") and Munsell
 * colours. Undefined when the code is none of these.
 */
function findBoreCode(code: string): KnownCode | undefined {
  const known = GEF_CODES.get(code) ?? DINO_CODES.get(code);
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

/**
 * findBoreCode for codes at a place where only codes are expected. DINO codes
 * must be in uppercase: "Lst" is a sloppy soil code, not LST "leisteen".
 */
function findBoreCodeAnyCase(code: string): KnownCode | undefined {
  return findBoreCode(code) ?? GEF_CODES.get(code.toUpperCase());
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
 * remark straight after the soil code, so this goes by content:
 *   - all codes are known, also in lowercase: "gr". Not "As", which is a word
 *     or a Belgian unit rather than AS "asfalt"
 *   - one that only looks like a code: "SLB"
 *   - at least half are known, and the others aren't words: "GR M250-800"
 */
function isCodeField(field: string): boolean {
  const codes = splitCodes(field);
  const isKnown = (code: string) =>
    code === code.toLowerCase()
      ? findBoreCodeAnyCase(code) !== undefined
      : findBoreCode(code) !== undefined;
  if (codes.every(isKnown)) {
    return true;
  }
  const looksLikeCode = (code: string) => /^[A-Z][A-Z0-9]{0,4}$/.test(code);
  if (codes.length === 1) {
    return codes.every(looksLikeCode);
  }
  const unknown = codes.filter((code) => !findBoreCode(code));
  return (
    unknown.length <= codes.length / 2 &&
    unknown.every((code) => looksLikeCode(code) || /\d/.test(code))
  );
}

// =============================================================================
// Step 2: layers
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

/**
 * The codes of a layer after its soil code, by the characteristic they
 * describe. Lists, because a layer can have several codes for one: "FN5 MG2" are
 * two gravel fractions. A characteristic the layer has no code for is left out.
 */
export interface BoreLayerDetails extends Partial<
  Record<Characteristic, Array<BoreCode>>
> {
  colors: Array<BoreColor>;
  /** Codes that are not in any table */
  unknown: Array<string>;
}

interface DecodedBoreLayer {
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

/**
 * Decode a layer's codes in order. The text and the details are built together,
 * because successive colour codes form one colour in both.
 */
function decodeCodes(codes: Array<string>): {
  text: string;
  details: BoreLayerDetails;
} {
  const details: BoreLayerDetails = { colors: [], unknown: [] };
  const texts: Array<string> = [];

  const soilText = findSoilText(codes[0] ?? "");
  if (soilText !== undefined) {
    texts.push(soilText);
  }
  const found = codes
    .slice(soilText === undefined ? 0 : 1)
    .map(
      (code) => findBoreCodeAnyCase(code) ?? { code, kind: null, text: code },
    );

  let i = 0;
  const take = (kind: ColorKind) =>
    found[i]?.kind === kind ? found[i++] : undefined;

  while (i < found.length) {
    const intensity = take("colorIntensity");
    const secondary = take("secondaryColor");
    const main = take("mainColor");
    if (intensity ?? secondary ?? main) {
      // The text of a second colour ends in a hyphen: "bruin-" + "geel"
      const hue = (secondary?.text ?? "") + (main?.text ?? "");
      const color = {
        intensity: intensity?.code,
        secondary: secondary?.code,
        main: main?.code,
        text: [intensity?.text, hue].filter(Boolean).join(" "),
      };
      details.colors.push(color);
      texts.push(color.text);
      continue;
    }

    const item = found[i++];
    if (!item) {
      break;
    }
    const { code, kind, text } = item;
    texts.push(text);
    if (kind === null) {
      details.unknown.push(code);
    } else if (kind === "munsellColor") {
      details.colors.push({ munsell: code, text });
    } else if (
      // Taken above, which the compiler can't tell
      kind !== "colorIntensity" &&
      kind !== "secondaryColor" &&
      kind !== "mainColor"
    ) {
      (details[kind] ??= []).push({ code, text });
    }
  }

  return { text: texts.join(", "), details };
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

  const { text, details } = decodeCodes(
    [soilCode, ...additionalCodes].flatMap(splitCodes),
  );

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
  return decodeCodes([soil.lithology, ...soil.qualifiers]).text;
}

/**
 * Decode a string of GEF-BORE codes to its Dutch description: single codes,
 * composite NEN 5104 codes ("Ks1h3"), and trailing qualifiers ("Zs1 GCZ" ->
 * "Zand, zwak siltig, glauconietzand"). Unknown codes are kept verbatim.
 */
export function decodeBoreCode(code: string): string {
  return describeSoilCode(parseSoilCode(code));
}
