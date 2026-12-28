# @bedrock-engineer/gef-parser

[![npm version](https://badge.fury.io/js/@bedrock-engineer%2Fgef-parser.svg)](https://www.npmjs.com/package/@bedrock-engineer/gef-parser)

A TypeScript library for parsing GEF (Geotechnical Exchange Format) files. GEF is an outdated but still common file format for exchanging geotechnical data in the Netherlands and Belgium, including Cone Penetration Test (CPT) measurements, borehole descriptions, and dissipation tests.

**[Try the GEF app](https://gef.bedrock.engineer)** | **[View example usage]([https://github.com/bedrock-engineer/gef-app](https://github.com/bedrock-engineer/bro-xml-gef-app)**

## About

<a href="https://bedrock.engineer">
<img src="https://bedrock.engineer/Bedrock_TextRight.png" width="300px" alt="Bedrock Logo" />
</a>

The parser reads GEF files into typed objects with the same names for every file, and turns the codes in them into words. It has no dependencies, and runs in browsers and Node.js.

## Features

- CPTs (GEF-CPT), dissipation tests (GEF-DISS) and boreholes (GEF-BORE), recognised automatically
- Dutch additions for CPTs (BRO and VOTB from GEF-CPT-Report 1.1.3, and klasse 1) and [Belgian ones (DOV)](https://www.milieuinfo.be/confluence/x/5PQlC)
- Depth corrected for inclination, and height in the system of the file
- Borehole codes in words, including those that DINO adds to the spec
- Reads sloppy files as far as possible, and lists what is wrong
- The tables of the spec as data

GEF-SIEVE files are not supported.

## Installation

```bash
npm install @bedrock-engineer/gef-parser
```

## Usage

```typescript
import { readFile } from "node:fs/promises";
import { parseGefFile } from "@bedrock-engineer/gef-parser";

const gef = parseGefFile(await readFile("path/to/file.gef"));
// In a browser: parseGefFile(await file.arrayBuffer())

switch (gef.type) {
  case "CPT": {
    for (const row of gef.rows) {
      console.log(row.depth, row.coneResistance, row.frictionRatio);
    }
    break;
  }
  case "DISS": {
    for (const row of gef.rows) {
      console.log(row.elapsedTime, row.porePressureU2);
    }
    break;
  }
  case "BORE": {
    for (const layer of gef.layers) {
      console.log(layer.depthTop, layer.depthBottom, layer.soilText);
    }
    break;
  }
}

console.log(gef.warnings.map((warning) => warning.message));
```

Give `parseGefFile` the bytes of the file if you can. Not every GEF file is UTF-8: some are Windows-1252, and the parser finds out which. It also takes a string.

### Errors and warnings

GEF files are often sloppy, so the parser reads what it can and lists what is wrong in `warnings`. Each has a `type` to switch on and a `message` in English. [docs/warnings.md](docs/warnings.md) says what each one means for the data.

It throws a `GefError` only when there is nothing useful to return. Its `code` is `"notGef"` for a text without GEF header lines, and `"unsupportedReportType"` for a type that is not supported, such as GEF-SIEVE.

With `parseGefFile(file, { strict: true })` it also throws at the first header line that can't be read, with the code `"invalidHeader"`.

## The result

What a file doesn't give is `undefined`. A void, empty or unreadable value in the data block is `null`.

### All files

| Field                                | Meaning                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| `type`                               | `"CPT"`, `"DISS"` or `"BORE"`                                                               |
| `testId`, `projectId`, `projectName` | `projectId` is the whole `#PROJECTID`: "CPT, 3350433"                                       |
| `company`                            | `name`, `number` (such as a VAT number) and `countryCode` (a phone code: "31")              |
| `startDate`, `startTime`             | "2024-01-15" and "14:30:00"                                                                 |
| `location`                           | `x`, `y`, their uncertainty, and the `system` with its `name` and `epsg` code               |
| `elevation`                          | `height` in m of the level that depths start from, its `uncertainty`, and the `system`      |
| `measurements`                       | `#MEASUREMENTVAR` by name, each with its `value` and `unit`                                 |
| `texts`                              | `#MEASUREMENTTEXT` by name, each with its `value`                                           |
| `userDefined`                        | `#MEASUREMENTTEXT` with a number the spec gives no meaning, with the comment that says what |
| `comments`                           | `#COMMENT` lines                                                                            |
| `file`                               | About the file itself: its `date`, `owner`, `gefVersion` and `report` type                  |
| `warnings`                           | See above                                                                                   |
| `raw`                                | See [below](#the-file-as-it-is)                                                             |

Names are English for every type of file, and your editor can complete them. If a value is a code, `text` says what it means:

```typescript
gef.measurements.finalDepth?.value; // 25.3
gef.measurements.finalDepth?.unit; // "m"
gef.texts.heightDeterminationMethod; // { key: "heightDeterminationMethod", value: "MMET", text: "…", id: 42, … }
```

Each item has what its entry in the [spec tables](#the-spec-as-data) has, such as its `key`, `description` and `category`. Those of a CPT also have the `dialect` they are from: `"standard"`, `"bro"`, `"votb"`, `"klasse1"` or `"dov"`.

`description` and `text` are in the language of the spec: English for CPT and DISS, Dutch for BORE and for the Belgian additions.

### CPT and DISS

| Field                 | Files | Meaning                                                                                                               |
| --------------------- | ----- | --------------------------------------------------------------------------------------------------------------------- |
| `rows`                | both  | One object per row, with the same keys in every file                                                                  |
| `columns`             | both  | The columns of the file: `key` in the rows, `name` in the file, `unit`, and the `range` that `#COLUMNMINMAX` declares |
| `remarks`             | both  | Texts                                                                                                                 |
| `columnFormulas`      | both  | How columns were calculated: `id`, `value` and `comment`                                                              |
| `dialect`             | CPT   | Which additions the file uses: `"standard"`, `"dutch"` or `"belgian"`                                                 |
| `preExcavationLayers` | CPT   | Soil that was removed before the test                                                                                 |
| `children`            | CPT   | Files that belong to this one                                                                                         |
| `parent`              | DISS  | The CPT that the test belongs to                                                                                      |

A row has a key for each column in the file, such as `coneResistance`, `localFriction` or `porePressureU2`. A column that holds no quantity of the spec, or the same quantity as another one, is `column7`, by its number. Look in `columns` for its name. The parser doesn't convert units.

Each row also has:

| Field       | Meaning                                                                                |
| ----------- | -------------------------------------------------------------------------------------- |
| `depth`     | CPT: depth in m, corrected for inclination ([how](docs/spec.md#depth))                 |
| `elevation` | CPT: height in m in the system of the file's `elevation`: its `height` minus the depth |
| `comment`   | Text at the end of the row                                                             |

If the top was excavated before the test, `measurements.preExcavatedDepth` has the depth. The rows above it have no meaningful measurements.

### BORE

| Field             | Meaning                                                                     |
| ----------------- | --------------------------------------------------------------------------- |
| `layers`          | See below                                                                   |
| `drilling`        | The parts of the borehole with their `depthBottom`, `diameter` and `method` |
| `specimens`       | Samples, with their depths, sampler and method                              |
| `specimenRemarks` | Remarks about all samples                                                   |
| `children`        | Files that belong to this one                                               |

A layer has its codes as a Dutch sentence, and by the characteristic they describe:

```typescript
// 'Zs1 GCZ';'STKL TBR GR KR'
layer.soilCode; // "Zs1 GCZ"
layer.soilText; // "Zand, zwak siltig, glauconietzand, met kleilagen, bruin-grijs, Formatie van Kreftenheye"
layer.soil; // { main: "Z", admixtures: [{ letter: "s", grade: 1 }], … }
layer.codes; // the codes after it, as in the file: ["STKL", "TBR", "GR", "KR"]
layer.details.colors; // [{ secondary: "TBR", main: "GR", text: "bruin-grijs" }]
layer.details.formations; // [{ code: "KR", text: "Formatie van Kreftenheye" }]
layer.details.unknown; // codes known from neither the GEF-BORE spec nor DINO
layer.remark; // what the driller wrote in words
layer.userDefined; // columns that the file adds: [{ name: "Benzinegetal", unit: "-", quantity: 1000, value: 3 }]
layer.line; // the line of the file, also of the record in raw.records
```

### The file as it is

`raw` has the steps before the result above, for what that doesn't have, such as a `#MEASUREMENTVAR` with a number that is not in the spec:

- `raw.lines`: every header line, split into its fields: `{ name: "TESTID", fields: ["B1"], line: 12 }`
- `raw.header`: the header lines of the GEF standard, with numbers and dates read
- `raw.columns` and `raw.records`: the data block

### Coordinates

The parser doesn't convert coordinates. With a library such as [proj4](https://github.com/proj4js/proj4js), use `location.system.epsg`:

```typescript
const { location } = gef;
if (location?.system?.epsg) {
  // Define the system first with proj4.defs(), see https://epsg.io
  const [lon, lat] = proj4(location.system.epsg, "EPSG:4326", [
    location.x,
    location.y,
  ]);
}
```

## The spec as data

`@bedrock-engineer/gef-parser/spec` has the tables that the parser uses, for example to make labels or a legend:

```typescript
import {
  CPT_COLUMNS,
  CPT_MEASUREMENTS,
} from "@bedrock-engineer/gef-parser/spec";

CPT_MEASUREMENTS.find(({ key }) => key === "preExcavatedDepth");
// { id: 13, key: "preExcavatedDepth", unit: "m", description: "Pre-excavated depth", dialect: "standard", … }
```

`REQUIRED_ITEMS` and `REQUIRED_COLUMNS` have what is compulsory per report type, and `DEFAULT_SEPARATORS` the separators of files that don't declare them.

It also has what you need to work with NEN 5104 soil codes, such as `parseSoilCode` and `decodeBoreCode`.

## More documentation

- [docs/warnings.md](docs/warnings.md): all warnings, and what they mean for the data
- [docs/spec.md](docs/spec.md): which specs the parser follows, and where it is more lenient
- [CHANGELOG.md](CHANGELOG.md): what changed, and what to change in your code

## License

Apache-2.0

[Bedrock.engineer](https://bedrock.engineer)
