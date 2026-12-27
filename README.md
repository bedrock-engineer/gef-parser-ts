# @bedrock-engineer/gef-parser

[![npm version](https://badge.fury.io/js/@bedrock-engineer%2Fgef-parser.svg)](https://www.npmjs.com/package/@bedrock-engineer/gef-parser)

A TypeScript library for parsing GEF (Geotechnical Exchange Format) files. GEF is the standard file format for exchanging geotechnical data in the Netherlands and Belgium, including Cone Penetration Test (CPT) measurements and borehole logs.

**[Try the live demo](https://gef.bedrock.engineer)** | **[View example usage](https://github.com/bedrock-engineer/gef-app)**

## About

<a href="https://bedrock.engineer">
<img src="https://bedrock.engineer/Bedrock_TextRight.png" width="300px" alt="Bedrock Logo" />
</a>

This parser handles the GEF format specification, coordinate transformations, and provides typed data structures for analysis and visualization. It uses the WebAssembly build of [gef-file-to-map](https://github.com/cemsbv/gef-file-to-map) for initial tokenization, with value parsing, header validation, and domain logic implemented in TypeScript using [zod](https://zod.dev/).

## Features

- Parse GEF-CPT (Cone Penetration Test) files
- Parse GEF-DISS (Dissipation Test) files
- Parse GEF-BORE (Borehole) files with soil layers and specimens
- Automatic GEF type detection
- Support for Dutch (BRO and VOTB from GEF-CPT-Report 1.1.3, and klasse 1) and [Belgian (DOV) extensions](https://www.milieuinfo.be/confluence/x/5PQlC)
- The coordinate and height system of a file, with their EPSG codes
- Depth correction for inclinometer data
- TypeScript support with type definitions

GEF-SIEVE files are not supported.

## Installation

```bash
npm install @bedrock-engineer/gef-parser
```

## Usage

### Basic Parsing

`parseGefFile` takes the **file contents as a string** and a filename (used in warnings). It detects the GEF type and returns a union that you narrow on **`fileType`**:

```typescript
import { parseGefFile } from "@bedrock-engineer/gef-parser";

const gefData = await parseGefFile(content, "file.gef");

switch (gefData.fileType) {
  case "CPT": {
    // Rows are keyed by the column names in the file, which differ per file
    // ("conusweerstand", "qc"). processed.columns gives them by quantity.
    const qc = gefData.processed.columns.measuredConeResistance?.columnName;
    for (const row of gefData.data) {
      console.log(row.trueDepth, row.elevation, qc && row[qc]);
    }
    break;
  }
  case "BORE": {
    for (const layer of gefData.layers) {
      console.log(layer.depthTop, layer.depthBottom, layer.soilText);
    }
    console.log(gefData.processed.specimens);
    break;
  }
  case "DISS": {
    console.log(gefData.data, gefData.processed.parent);
    break;
  }
}

console.log(gefData.warnings);
```

The promise is rejected when a file can't be read at all, or is of a type that isn't supported.

### Reading the file

Not every GEF file is UTF-8: some are Windows-1252. Read as UTF-8, their accented letters turn into `�`. Try UTF-8 first, and fall back:

```typescript
function decodeGef(bytes: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

// Browser, with a File from an <input type="file">
const content = decodeGef(await file.arrayBuffer());

// Node.js
import { readFile } from "node:fs/promises";
const content = decodeGef(await readFile("path/to/file.gef"));
```

### Warnings

GEF files are often sloppy, so the parser reads what it can and lists what is wrong in `warnings`. Each has a `type` to switch on. [docs/warnings.md](docs/warnings.md) says what each one means for the data.

## API

### Main Functions

- `parseGefFile(gefContent: string, filename: string): Promise<GefData>` — parse any GEF file (CPT/BORE/DISS), auto-detecting the type
- `formatGefDate()` / `formatGefTime()` — format the dates and times in `headers`

### Result shape

`GefData` is a union discriminated on `fileType`:

| `fileType` | Type          | Measurement data      | Notes                                                          |
| ---------- | ------------- | --------------------- | -------------------------------------------------------------- |
| `"CPT"`    | `GefCptData`  | `data: CptRow[]`      | also `columnInfo`; `trueDepth`/`elevation` added automatically |
| `"BORE"`   | `GefBoreData` | `layers: BoreLayer[]` | specimens at `processed.specimens`                             |
| `"DISS"`   | `GefDissData` | `data: DissRow[]`     | also `columnInfo`                                              |

A `BoreLayer` has its codes decoded to a Dutch sentence (`soilText`) and grouped by the characteristic they describe (`details`):

```typescript
// 'Zs1 GCZ';'STKL TBR GR KR'
layer.soilText; // "Zand, zwak siltig, glauconietzand, met kleilagen, bruin-grijs, Formatie van Kreftenheye"
layer.details.colors; // [{ secondary: "TBR", main: "GR", text: "bruin-grijs" }]
layer.details.formations; // [{ code: "KR", text: "Formatie van Kreftenheye" }]
layer.details.layering; // [{ code: "STKL", text: "met kleilagen" }]
layer.details.sandMedianClass; // undefined: the layer has no code for it
layer.details.unknown; // codes known from neither the GEF-BORE spec nor DINO
layer.description; // the driller's free-text remark
```

Every variant additionally has:

- `headers`: the header lines, parsed but not interpreted
- `warnings`: see [Warnings](#warnings)
- `processed`: the header with its meaning, see below

#### CPT rows

Besides the columns of the file, each row has:

| Field       | Meaning                                                                         |
| ----------- | ------------------------------------------------------------------------------- |
| `trueDepth` | Depth in m below the fixed horizontal level (`#ZID`), corrected for inclination |
| `elevation` | Height in m in the height system of `#ZID`: its height minus `trueDepth`        |
| `comment`   | Text at the end of the row, if any                                              |

A void or unreadable value is `null`. A row without a length or depth has no `trueDepth` and `elevation`. [docs/spec.md](docs/spec.md#depth) says how the depth is calculated.

If the top was excavated before the test, `processed.measurements.preExcavatedDepth` has the depth in m. The rows above it have no meaningful measurements.

#### Coordinates

The parser doesn't convert coordinates. With a library such as [proj4](https://github.com/proj4js/proj4js), use `location.coordinateSystem.epsg`:

```typescript
const { location } = gefData.processed;
const epsg = location?.coordinateSystem?.epsg; // "EPSG:28992"
if (location && epsg) {
  // Define the system first with proj4.defs(), see https://epsg.io
  const [lon, lat] = proj4(epsg, "EPSG:4326", [
    location.originalX,
    location.originalY,
  ]);
}
```

#### `processed`

| Field                                | Files     | Meaning                                                                                         |
| ------------------------------------ | --------- | ----------------------------------------------------------------------------------------------- |
| `testId`, `projectId`, `projectName` | all       | `projectId` is the whole `#PROJECTID`: "CPT, 3350433"                                           |
| `company`                            | all       | `name`, `number` (such as a VAT number) and `countryCode` (a phone code: 31), or `null`         |
| `startDate`, `startTime`, `fileDate` | all       | Text: "2024-01-15" and "14:30:00"                                                               |
| `location`                           | all       | `originalX`, `originalY` and `coordinateSystem`, with its `epsg` code                           |
| `elevation`                          | all       | `surfaceElevation` in m, and its `heightSystem`                                                 |
| `measurements`                       | all       | `#MEASUREMENTVAR` by name, each with `value`, `unit` and `metadata`                             |
| `texts`                              | all       | `#MEASUREMENTTEXT` by name, each with `value`, `metadata`, and `decoded` if the value is a code |
| `userDefined`                        | all       | `#MEASUREMENTTEXT` with a number the spec gives no meaning                                      |
| `comments`                           | all       | `#COMMENT` lines                                                                                |
| `columns`                            | CPT, DISS | The columns by quantity, each with its `columnName` in the rows and its `unit`                  |
| `remarks`, `columnFormulas`          | CPT, DISS | Remarks, and how columns were calculated                                                        |
| `extension`                          | CPT       | `"dutch"`, `"belgian"` or `"standard"`                                                          |
| `preExcavationLayers`                | CPT       | Soil layers of the excavated part                                                               |
| `specimens`                          | BORE      | Samples; a depth that the file doesn't give is `null`                                           |
| `children`                           | CPT, BORE | Files of tests that belong to this one                                                          |
| `parent`                             | DISS      | The CPT that the test belongs to                                                                |

What the file doesn't give is `undefined`, unless the table says otherwise. Names in `measurements` and `texts` are English for CPT and DISS, and Dutch for BORE, like the specs: `measurements.endDepthOfPenetrationTest`, `texts.boorfirma`.

The spec leaves numbers of `#MEASUREMENTTEXT` free for other uses. Those lines are in `userDefined`, with the comment that says what they are:

```typescript
// #MEASUREMENTTEXT= 24, V3.54-01, CPTest version used
processed.userDefined; // [{ id: 24, value: "V3.54-01", comment: "CPTest version used" }]
processed.remarks; // ["Sondering gestaakt op puin"]
processed.columnFormulas; // same shape as userDefined
```

Columns that a borehole file adds to those of the spec are in `userDefined` of each layer: `[{ name: "Benzinegetal", unit: "-", quantityNumber: 1000, value: 3 }]`.

Binary data (`#DATAFORMAT= BINARY`) is not supported: only the header is read, with a `binaryDataNotSupported` warning.

### Types

Types are exported from the main entry point:

```typescript
import type {
  GefData,
  GefFileType,
  GefCptData,
  GefBoreData,
  GefDissData,
  BoreLayer,
  BoreSpecimen,
  PreExcavationLayer,
  DissRow,
  GefCptHeaders,
  GefBoreHeaders,
  GefDissHeaders,
  ColumnInfo,
  GefWarning,
} from "@bedrock-engineer/gef-parser";
```

Subpath exports have the tables of the spec and helpers for them: `@bedrock-engineer/gef-parser/cpt`,
`/bore`, `/bore-codes`, `/diss`, and `/coordinates`.

## More documentation

- [docs/warnings.md](docs/warnings.md): all warnings, and what they mean for the data
- [docs/spec.md](docs/spec.md): which specs the parser follows, and where it is more lenient
- [CHANGELOG.md](CHANGELOG.md): what changed, and what to change in your code

## License

Apache-2.0

[Bedrock.engineer](https://bedrock.engineer)
