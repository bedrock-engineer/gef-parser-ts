export {
  decodeBoreCode,
  decodeBoreLayer,
  describeSoilCode,
  findBoreCode,
} from "./gef-bore-decode.js";

export type {
  BoreCode,
  BoreCodeKind,
  BoreColor,
  BoreLayerDetails,
  DecodedBoreLayer,
} from "./gef-bore-decode.js";

export {
  parseSoilCode,
  parseSoilDescription,
  getSoilCodeFromDescription,
  NEN5104_MAIN_SOILS,
  NEN5104_ADMIXTURES,
  NEN5104_GRADES,
  NEN5104_SOIL_CODES,
  NON_STANDARD_SOIL_CODES,
  ADDITIONAL_SOIL_CODES,
  SECONDARY_COLORS,
  COLOR_INTENSITIES,
  MAIN_COLORS,
  SAND_MEDIAN_CLASSES,
  SAND_SPREAD,
  GRAIN_SHAPE,
  GRAVEL_MEDIAN_CLASSES,
  GRAVEL_FRACTIONS,
  PEAT_AMORPHOSITY,
  PEAT_TYPES,
  CONSISTENCY,
  SAND_COMPACTION,
  ROCK_HARDNESS,
  SHELL_CONTENT,
  CALCIUM_CONTENT,
  GLAUCONITE_CONTENT,
  ANTHROPOGENIC_ADMIXTURES,
  LAYERING,
  GEOLOGICAL_INTERPRETATION,
  STRATIGRAPHIC_UNITS,
} from "./gef-bore-codes.js";

export type {
  SoilCode,
  SoilAdmixture,
  Nen5104Admixture,
} from "./gef-bore-codes.js";
