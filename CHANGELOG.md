# Changelog

Releases before 0.6.0 are on [GitHub](https://github.com/bedrock-engineer/gef-parser-ts/releases).

## 0.6.0 (unreleased)

The parser was checked against the GEF-CPT, GEF-DISS and GEF-BORE specs ([#4](https://github.com/bedrock-engineer/gef-parser-ts/pull/4)), and then rewritten. The result has a new shape, so there is something to change wherever you use it.

### Change in your code

All files:

| Before                                                         | Now                                                                  |
| -------------------------------------------------------------- | -------------------------------------------------------------------- |
| `await parseGefFile(text, filename)`                           | `parseGefFile(textOrBytes)`, without `await` and file name           |
| Rejected with a text, or an error with a code in its message   | Throws a `GefError` with a `code`                                    |
| `fileType`                                                     | `type`                                                               |
| `processed.testId`, `processed.texts`, …                       | `testId`, `texts`, …: there is no `processed`                        |
| `processed.location.originalX`, `originalY`                    | `location.x`, `y`                                                    |
| `location.coordinateSystem`, `elevation.heightSystem`          | `location.system`, `elevation.system`; `undefined` if unknown        |
| `elevation.surfaceElevation`                                   | `elevation.height`                                                   |
| `elevation.localReference`                                     | `texts.ownReferenceLevel?.value`                                     |
| `location.wgs84`, `wgs84Error` and `convertToWGS84()`          | Convert with your own library; see below                             |
| `company.address`                                              | `company.number`; it is often a VAT number                           |
| `projectId` was only the first part: "CPT"                     | The whole text: "CPT, 3350433"                                       |
| `processed.fileDate`, `reportCode`, …                          | `file.date`, `file.report`: `{ code, version }`                      |
| `headers`                                                      | `raw.header`                                                         |
| `metadata.id`, `metadata.description` of a measurement or text | `id`, `description`                                                  |
| `metadata.descriptionNl`, `nameNl`                             | Gone; translate by key in your app                                   |
| `decoded` of a text: "Name (CODE)"                             | `value` is the code, `text` its name. Measurements have a `text` too |
| Long names: `measurements.endDepthOfPenetrationTest`           | Short names: `measurements.finalDepth`; see the tables in `/spec`    |
| Texts that a file fills in as "-"                              | Left out                                                             |
| `/cpt`, `/bore`, `/bore-codes`, `/diss` and `/coordinates`     | `/spec`                                                              |

CPT and DISS:

| Before                                                     | Now                                                                                     |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `data`                                                     | `rows`                                                                                  |
| `row[processed.columns.measuredConeResistance.columnName]` | `row.coneResistance`: rows have the same keys in every file                             |
| `columnInfo`, `processed.columns`                          | `columns`, a list with the `key`, `name`, `unit`, `quantity` and `range` of each column |
| `row.trueDepth`                                            | `row.depth`. It was 0 for a row without a length or depth, and is now `null`            |
| `row.preExcavatedDepth`, on every row                      | `measurements.preExcavatedDepth?.value`                                                 |
| `row.isVoid`                                               | Compare the depth with the pre-excavated depth                                          |
| `processed.extension`: `"bro"`                             | `dialect`: `"dutch"`, which is BRO, VOTB and klasse 1 together                          |
| `texts.remarks`                                            | `remarks`, a list of texts                                                              |
| `texts.calculationFormulaOrReferenceForColumnNumber`       | `columnFormulas`, a list                                                                |
| `texts.reservedForFutureUse`                               | `userDefined`, a list with the comment of each text                                     |

BORE:

| Before                                                               | Now                                                              |
| -------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Dutch names: `texts.boorfirma`, `measurements.einddiepte`            | English ones: `texts.drillingCompany`, `measurements.finalDepth` |
| `texts.boormethodeBoortraject1`, `measurements.boorbuisdiameter…`, … | `drilling`, a list of `{ depthBottom, diameter, method }`        |
| `layer.description`                                                  | `layer.remark`                                                   |
| `getSoilCodeFromDescription(text)`                                   | `parseSoilDescription(text).lithology`                           |
| `layer.additionalCodes`                                              | `layer.codes`, one code each; `layer.details` has their meaning  |
| `specimenNumber`, `monstercode`, `geroerdOngeroerd`, …               | `number`, `code`, `disturbance`, …                               |
| Depths of a specimen were 0 if missing                               | They are `undefined`                                             |
| `specimen.remarks`, the same on each specimen                        | `specimenRemarks` of the file                                    |

[docs/warnings.md](docs/warnings.md) has the new list of warnings. `filename` and `record` are gone, and `message` is new. A mistake that is in many rows is one warning with a `count`.

The parser no longer depends on proj4. It gives the coordinates with their EPSG code. If you use proj4 yourself, note that the parser used to register these definitions in it, so add those you need:

```typescript
proj4.defs(
  "EPSG:28992",
  "+proj=sterea +lat_0=52.15616055555555 +lon_0=5.38763888888889 +k=0.9999079 +x_0=155000 +y_0=463000 +ellps=bessel +towgs84=565.417,50.3319,465.552,-0.398957,0.343988,-1.8774,4.0725 +units=m +no_defs",
);
proj4.defs(
  "EPSG:23031",
  "+proj=utm +zone=31 +ellps=intl +towgs84=-89.5,-93.8,-123.1,0,0,-0.156,1.2 +units=m +no_defs",
);
proj4.defs(
  "EPSG:23032",
  "+proj=utm +zone=32 +ellps=intl +towgs84=-89.5,-93.8,-123.1,0,0,-0.156,1.2 +units=m +no_defs",
);
proj4.defs(
  "EPSG:31370",
  "+proj=lcc +lat_0=90 +lon_0=4.36748666666667 +lat_1=51.1666672333333 +lat_2=49.8333339 +x_0=150000.013 +y_0=5400088.438 +ellps=intl +towgs84=-106.8686,52.2978,-103.7239,0.3366,-0.457,1.8422,-1.2747 +units=m +no_defs",
);
```

It also overwrote your own definition of `EPSG:28992`.

`GEF-BORE-CHILD` and `GEF-BOREHOLE-Report` files are now refused. They were read as boreholes. Files without a report type, or with one that is not known, are refused too. They were read as CPTs.

### Added

- Files can be given as bytes. The parser recognises UTF-8 and Windows-1252.
- It works in Node.js without extra steps, and has no dependencies. The WebAssembly tokenizer and zod are gone.
- `strict`, to refuse files with header lines that can't be read.
- `raw`, with the header lines and records as they are in the file.
- `/spec`, with the tables of the spec.
- BORE: `details` of a layer has its codes by the characteristic they describe, such as `colors` and `sandMedianClass`.
- BORE: codes that DINO uses beyond the spec are decoded.
- BORE: `userDefined` of a layer has the columns that a file adds to those of the spec.
- BORE: `children` lists the `#CHILD` files.
- BORE: `line` of a layer is the line of the file, so a layer can be found in `raw.records` and in warnings.
- `projectName`, from `#PROJECTNAME`.
- `key` of each measurement and text, and for a CPT its `dialect`.
- `userDefined`, with texts that have a number the spec gives no meaning.
- Warnings about missing compulsory items and columns, and about a wrong number of rows.
- Documentation of the [warnings](docs/warnings.md) and of [how the specs are followed](docs/spec.md).

### Fixed

All files:

- One header line that couldn't be read, such as a `#FILEDATE` with only a year, rejected the whole file. It is now left out, with a warning.
- NAP is `EPSG:5709` and the German NN is `EPSG:7699`. They had the codes of RD New + NAP and of DHHN92.
- `#XYID` with `28992`, as in files from the BRO Loket, is read as RD.
- Coordinate systems 31001 and 31002 are UTM zones 31N and 32N in ED50. They were read as WGS 84 zones 31N and 9N, so 31002 ended up in the wrong part of the world.
- Without the last `#COLUMNINFO` line, the values of that column were read as text; in a BORE file even as the soil code.
- `#COLUMNINFO` lines in another order swapped the columns, and a missing line shifted them.
- Columns with the same name overwrote each other.
- `line` of a warning is the line of the file. It counted the records of the data block.
- An empty field shifted the values after it into the wrong column.
- Header texts were cut off at a comma: "Wilde, W.de" became "Wilde".
- Header names that were not in capitals were ignored.
- `#FILEOWNER` and `#TESTID` lost what came after a comma.
- Escaped characters such as `\,` and short system codes such as `0` for `00000` are read.
- Binary data was read as text. It now gives a warning and no rows.

CPT and DISS:

- After a row without a length, all later rows of a file with inclination were too deep.
- Depth is also corrected when a file has only two inclination components.
- VOTB and klasse 1 fields were left out, and BRO measurements had no `category`.
- Dutch or Belgian fields are recognised by the numbers in the file, not by its version. Belgian ones only in a file with Belgian coordinates or heights.
- Files that give their report type only in `#PROCEDURECODE` are recognised.
- DISS: column quantity 21 is time, not inclination.

BORE:

- A colour of several codes is read as one: "donker bruin-grijs".
- Remarks are recognised by their content, not only in the last field.
- A word in the place of the soil code is no longer read as one: "Verweerd" became "Veen".
- `BE` is "beton", as in the spec, instead of "Formatie van Beegden".
- A layer without a readable depth got depth 0. It is now left out, with a warning.
- Samples beyond the declared number were dropped.
