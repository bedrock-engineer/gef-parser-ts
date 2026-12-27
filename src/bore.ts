import { nameColumns, toValues, type Values } from "./columns.js";
import { readBase, type GefBase, type GefSource } from "./common.js";
import type { GefColumn } from "./data.js";
import type { FileReference, GefHeader } from "./header.js";
import {
  nameMeasurements,
  nameTexts,
  readCoded,
  selectTexts,
  textsById,
  variablesById,
  type Coded,
  type Measurement,
  type TextItem,
} from "./items.js";
import {
  BORE_MEASUREMENTS,
  BORE_TEXTS,
  DISTURBANCE_CODES,
  DRILLING_METHOD_CODES,
  DRILLING_SECTIONS,
  SAMPLER_CODES,
  SAMPLER_WALL_CODES,
  SAMPLING_METHOD_CODES,
  SPECIMENS,
} from "./spec/bore-items.js";
import { BORE_COLUMNS } from "./spec/columns.js";
import type { CodeSpec } from "./spec/types.js";
import type { SoilCode } from "./soil/codes.js";
import { decodeBoreLayer, type BoreLayerDetails } from "./soil/decode.js";

export type BoreColumnKey = (typeof BORE_COLUMNS)[number]["key"];
export type BoreMeasurementKey = (typeof BORE_MEASUREMENTS)[number]["key"];
export type BoreTextKey = (typeof BORE_TEXTS)[number]["key"];

/** A column that is not in the spec, which a file may add */
export interface UserDefinedValue {
  name: string;
  unit: string;
  quantity: number | undefined;
  value: number | null;
}

/**
 * One soil layer. The numbers are as in the file: sandMedian and gravelMedian
 * should be in mm, but files are known to give µm. 270 can only be µm, as sand
 * is 0.063-2 mm.
 */
export interface BoreLayer extends Omit<
  Values<BoreColumnKey>,
  "depthTop" | "depthBottom" | `column${number}`
> {
  depthTop: number;
  depthBottom: number;
  /** NEN 5104 code as in the file: "Ks1h3" */
  soilCode: string;
  /** The soil code in its parts: main soil and admixtures with their grade */
  soil: SoilCode;
  /** All codes of the layer in Dutch words. Leaves out `remark`. */
  soilText: string;
  /** The codes after the soil code, by the characteristic they describe */
  details: BoreLayerDetails;
  /** What the driller wrote in words */
  remark: string | undefined;
  userDefined: Array<UserDefinedValue>;
}

/** A part of the borehole with a drilling method of its own */
export interface DrillingSection {
  depthBottom: number | undefined;
  /** In mm */
  diameter: number | undefined;
  method: Coded | undefined;
}

export interface BoreSpecimen {
  /** From 1 */
  number: number;
  depthTop: number | undefined;
  depthBottom: number | undefined;
  /** In mm */
  diameter: number | undefined;
  samplerDiameter: number | undefined;
  code: string | undefined;
  date: string | undefined;
  time: string | undefined;
  /** Disturbed (G) or undisturbed (O) */
  disturbance: Coded | undefined;
  sampler: Coded | undefined;
  /** Thick-walled (DIK) or thin-walled (DUN) */
  samplerWall: Coded | undefined;
  /** Pushed (D) or hammered (H) */
  method: Coded | undefined;
}

export interface GefBore extends GefBase {
  type: "BORE";
  measurements: Partial<Record<BoreMeasurementKey, Measurement>>;
  texts: Partial<Record<BoreTextKey, TextItem>>;
  layers: Array<BoreLayer>;
  /** From the surface down */
  drilling: Array<DrillingSection>;
  specimens: Array<BoreSpecimen>;
  /** About all specimens */
  specimenRemarks: Array<string>;
  /** Files that belong to this one, such as lab results */
  children: Array<FileReference>;
}

/** Files that don't number their columns have the depths first, or name them */
function findDepthColumns(columns: Array<GefColumn>): Array<GefColumn> {
  const has = (quantity: number) =>
    columns.some((column) => column.quantity === quantity);
  const guess = (quantity: number, name: string, position: number) =>
    has(quantity)
      ? undefined
      : (columns.find((column) => column.name.toLowerCase().includes(name)) ??
        columns.find(
          (column) => column.number === position && !column.quantity,
        ));

  const top = guess(1, "bovenkant", 1);
  const bottom = guess(2, "onderkant", 2);
  return columns.map((column) => {
    if (column === top) {
      return { ...column, quantity: 1 };
    }
    return column === bottom ? { ...column, quantity: 2 } : column;
  });
}

function readLayers({ raw, warn }: GefSource): Array<BoreLayer> {
  const columns = nameColumns(findDepthColumns(raw.columns), BORE_COLUMNS);
  const isDefined = ({ description }: { description: string | undefined }) =>
    description !== undefined;

  return raw.records.flatMap((record, index) => {
    const { depthTop, depthBottom, ...values } = toValues(
      record,
      columns.filter(isDefined),
    );
    const userDefined = columns.flatMap((column, i) =>
      isDefined(column)
        ? []
        : [
            {
              name: column.name,
              unit: column.unit,
              quantity: column.quantity,
              value: record.values[i] ?? null,
            },
          ],
    );
    if (
      typeof depthTop !== "number" ||
      typeof depthBottom !== "number" ||
      depthBottom < depthTop
    ) {
      warn({
        type: "invalidLayer",
        line: record.line,
        record: index + 1,
        depthTop: depthTop ?? null,
        depthBottom: depthBottom ?? null,
      });
      return [];
    }
    return [
      {
        depthTop,
        depthBottom,
        ...decodeBoreLayer(record.texts),
        ...values,
        userDefined,
      },
    ];
  });
}

function readDrilling({
  MEASUREMENTVAR,
  MEASUREMENTTEXT,
}: GefHeader): Array<DrillingSection> {
  const { count, methodText, depthBottomVar, diameterVar } = DRILLING_SECTIONS;
  const variables = variablesById(MEASUREMENTVAR);
  const texts = textsById(MEASUREMENTTEXT);

  return Array.from({ length: count }, (_, i) => {
    const method = texts.get(methodText + i);
    return {
      depthBottom: variables.get(depthBottomVar + 2 * i)?.value,
      diameter: variables.get(diameterVar + 2 * i)?.value,
      method: method && readCoded(method, DRILLING_METHOD_CODES),
    };
  }).filter((section) =>
    Object.values(section).some((value) => value !== undefined),
  );
}

function readSpecimens({ raw, warn }: GefSource): Array<BoreSpecimen> {
  const { SPECIMENVAR, SPECIMENTEXT } = raw.header;
  const { max, step, variables, texts, countId } = SPECIMENS;

  const values = variablesById(SPECIMENVAR);
  const filledIn = textsById(SPECIMENTEXT);
  // The declared number can be missing or too low, so specimens with a value of
  // their own are listed as well
  const declared = values.get(countId)?.value ?? 0;

  return Array.from({ length: max }, (_, i) => i + 1).flatMap((number) => {
    const valueAt = (offset: number) =>
      values.get(offset + step * number)?.value;
    const textAt = (offset: number) => filledIn.get(offset + step * number);
    const codedAt = (offset: number, codes: ReadonlyArray<CodeSpec>) => {
      const text = textAt(offset);
      return text && readCoded(text, codes);
    };
    const properties = {
      depthTop: valueAt(variables.depthTop),
      depthBottom: valueAt(variables.depthBottom),
      diameter: valueAt(variables.diameter),
      samplerDiameter: valueAt(variables.samplerDiameter),
      code: textAt(texts.code)?.value,
      date: textAt(texts.date)?.value,
      time: textAt(texts.time)?.value,
      disturbance: codedAt(texts.disturbance, DISTURBANCE_CODES),
      sampler: codedAt(texts.sampler, SAMPLER_CODES),
      samplerWall: codedAt(texts.samplerWall, SAMPLER_WALL_CODES),
      method: codedAt(texts.method, SAMPLING_METHOD_CODES),
    };
    if (
      number > declared &&
      Object.values(properties).every((value) => value === undefined)
    ) {
      return [];
    }
    const missing = (["depthTop", "depthBottom"] as const).filter(
      (key) => properties[key] === undefined,
    );
    if (missing.length > 0) {
      warn({ type: "missingSpecimenDepth", specimen: number, missing });
    }
    return [{ number, ...properties }];
  });
}

export function parseBore(
  source: GefSource,
): Omit<GefBore, "warnings" | "raw"> {
  const { header } = source.raw;
  const { MEASUREMENTVAR, MEASUREMENTTEXT, SPECIMENTEXT, CHILD } = header;
  const known = new Set<number>(BORE_TEXTS.map(({ id }) => id));
  const { methodText, count } = DRILLING_SECTIONS;
  const isMethod = (id: number) => id >= methodText && id < methodText + count;
  const remarkIds: ReadonlyArray<number> = SPECIMENS.remarkIds;

  return {
    type: "BORE",
    ...readBase(source),
    measurements: nameMeasurements(MEASUREMENTVAR, BORE_MEASUREMENTS),
    texts: nameTexts(MEASUREMENTTEXT, BORE_TEXTS),
    userDefined: selectTexts(
      MEASUREMENTTEXT,
      (id) => !known.has(id) && !isMethod(id),
    ),
    layers: readLayers(source),
    drilling: readDrilling(header),
    specimens: readSpecimens(source),
    specimenRemarks: selectTexts(SPECIMENTEXT, (id) =>
      remarkIds.includes(id),
    ).map(({ value }) => value),
    children: CHILD,
  };
}
