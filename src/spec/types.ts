/** The report types that the parser reads */
export type GefType = "CPT" | "BORE" | "DISS";

/** Where a number comes from; "bro", "votb" and "klasse1" can be in one file */
export type ItemDialect = "standard" | "bro" | "votb" | "klasse1" | "dov";

export interface CodeSpec {
  code: string | number;
  text: string;
}

/** What a #MEASUREMENTVAR or #MEASUREMENTTEXT number means */
export interface ItemSpec {
  id: number;
  /** Name in the result */
  key: string;
  /** For #MEASUREMENTVAR: the unit the spec asks for */
  unit?: string;
  description: string;
  category: string;
  /** CPT only */
  dialect?: ItemDialect;
  /** Values with a meaning of their own */
  codes?: ReadonlyArray<CodeSpec>;
}

/** What a column quantity number means */
export interface ColumnSpec {
  quantity: number;
  /** Name in the rows */
  key: string;
  /** The unit the spec asks for */
  unit: string;
  description: string;
  category: string;
}
