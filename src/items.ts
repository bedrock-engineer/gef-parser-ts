import type { MeasurementText, MeasurementVar } from "./header.js";
import type { CodeSpec, ItemSpec } from "./spec/types.js";

// Layer 3: from numbers such as 13 in "#MEASUREMENTVAR= 13" to names

/** A value that may be a code; `text` is then what the code means */
export interface Coded<Value = string> {
  value: Value;
  text: string | undefined;
}

export interface Measurement<
  Key extends string = string,
> extends Coded<number> {
  /** Its name in `measurements` */
  key: Key;
  /** Its #MEASUREMENTVAR number */
  id: number;
  unit: string;
  description: string;
  category: string;
}

export interface TextItem<Key extends string = string> extends Coded {
  /** Its name in `texts` */
  key: Key;
  /** Its #MEASUREMENTTEXT number */
  id: number;
  description: string;
  category: string;
}

/** A #MEASUREMENTTEXT that needs its comment to be understood */
export interface CommentedText {
  id: number;
  value: string;
  /** What the file itself says it is, e.g. "Depth scan step" */
  comment: string | undefined;
}

/**
 * A text that may be one of `codes`. After a code all is comment, even if that
 * has commas itself: "MMET, hoogte, bepaling".
 */
export function readCoded(
  { value, fields }: MeasurementText,
  codes: ReadonlyArray<CodeSpec> = [],
): Coded {
  const code = fields[0]?.toUpperCase();
  const found = codes.find((item) => item.code === code);
  return found
    ? { value: String(found.code), text: found.text }
    : { value, text: undefined };
}

/** Texts that a file doesn't fill in can be empty or "-" */
const hasValue = ({ value }: { value: string }) =>
  value !== "" && value !== "-";

/** The variables that have a value, by id. Of the same id the last one counts. */
export const variablesById = (variables: Array<MeasurementVar>) =>
  new Map(
    variables.flatMap(({ id, value, unit }) =>
      value === undefined ? [] : [[id, { value, unit }] as const],
    ),
  );

/** The texts that have a value, by id. Of the same id the last one counts. */
export const textsById = (texts: Array<MeasurementText>) =>
  new Map(texts.filter(hasValue).map((text) => [text.id, text]));

/** The #MEASUREMENTVAR lines that have a value and are in `specs`, by name */
export function nameMeasurements<Spec extends ItemSpec>(
  variables: Array<MeasurementVar>,
  specs: ReadonlyArray<Spec>,
): Partial<Record<Spec["key"], Measurement<Spec["key"]>>> {
  const byId = variablesById(variables);
  const result: Partial<Record<Spec["key"], Measurement<Spec["key"]>>> = {};
  for (const { id, key, description, category, codes } of specs) {
    const variable = byId.get(id);
    if (variable) {
      const name: Spec["key"] = key;
      result[name] = {
        key: name,
        id,
        ...variable,
        text: codes?.find(({ code }) => code === variable.value)?.text,
        description,
        category,
      };
    }
  }
  return result;
}

/** The #MEASUREMENTTEXT lines that have a value and are in `specs`, by name */
export function nameTexts<Spec extends ItemSpec>(
  texts: Array<MeasurementText>,
  specs: ReadonlyArray<Spec>,
): Partial<Record<Spec["key"], TextItem<Spec["key"]>>> {
  const byId = textsById(texts);
  const result: Partial<Record<Spec["key"], TextItem<Spec["key"]>>> = {};
  for (const { id, key, description, category, codes } of specs) {
    const text = byId.get(id);
    if (text) {
      const name: Spec["key"] = key;
      result[name] = {
        key: name,
        id,
        ...readCoded(text, codes),
        description,
        category,
      };
    }
  }
  return result;
}

/** The texts that have a value and an id that `matches`, by id */
export function selectTexts(
  texts: Array<MeasurementText>,
  matches: (id: number) => boolean,
): Array<CommentedText> {
  return texts
    .filter((text) => matches(text.id) && hasValue(text))
    .sort((a, b) => a.id - b.id)
    .map(({ id, value, comment }) => ({ id, value, comment }));
}
