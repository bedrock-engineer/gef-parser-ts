# Changelog

Releases before 0.6.0 are on [GitHub](https://github.com/bedrock-engineer/gef-parser-ts/releases).

## 0.6.0 (unreleased)

The parser was checked against the GEF-CPT, GEF-DISS and GEF-BORE specs ([#4](https://github.com/bedrock-engineer/gef-parser-ts/pull/4)).

### Change in your code

| Before                                                          | Now                                                                              |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `processed.company.address`                                     | `processed.company.number`; it is often a VAT number                             |
| `processed.projectId` was only the first part: "CPT"            | The whole text: "CPT, 3350433"                                                   |
| CPT, DISS: `texts.remarks`                                      | `processed.remarks`, a list of texts                                             |
| CPT, DISS: `texts.calculationFormulaOrReferenceForColumnNumber` | `processed.columnFormulas`, a list                                               |
| CPT, DISS: `texts.reservedForFutureUse`                         | `processed.userDefined`, a list with the comment of each text                    |
| BORE: `texts.locaalReferentiesysteem` was text 9                | Text 9 is `texts.vastHorizontaalNiveau`; `locaalReferentiesysteem` is now text 8 |
| `depthTop` and `depthBottom` of a specimen were 0 if missing    | They are `null`                                                                  |
| CPT: `trueDepth` was 0 for a row without a length or depth      | The row has no `trueDepth` and `elevation`                                       |
| CPT: `processed.extension` was `"bro"`                          | `"dutch"`: BRO, VOTB and klasse 1 together                                       |
| CPT: `descriptionEn` in `klasse1MeasurementTextVariables`       | `description`, as in the other tables                                            |

Also:

- Handle the new warnings `missingRequiredItem`, `scanCountMismatch`, `invalidChild`, `missingColumnInfo`, `duplicateColumnName`, `binaryDataNotSupported` and `missingSpecimenDepth`. See [docs/warnings.md](docs/warnings.md).
- `GEF-BORE-CHILD` and `GEF-BOREHOLE-Report` files are now refused. They were read as boreholes.
- Compare texts such as `soilText`, `reportCode` and the values in `texts` with care: many are now more complete or worded differently.

### Added

- BORE: `details` of a layer has its codes by the characteristic they describe, such as `colors` and `sandMedianClass`.
- BORE: codes that DINO uses beyond the spec are decoded.
- BORE: `userDefined` of a layer has the columns that a file adds to those of the spec.
- BORE: `processed.children` lists the `#CHILD` files.
- `processed.projectName`, from `#PROJECTNAME`.
- `processed.userDefined`, with texts that have a number the spec gives no meaning.
- Warnings about missing compulsory items and columns, and about a wrong number of rows.
- Documentation of the [warnings](docs/warnings.md) and of [how the specs are followed](docs/spec.md).

### Fixed

All files:

- Coordinate systems 31001 and 31002 are UTM zones 31N and 32N in ED50. They were read as WGS 84 zones 31N and 9N, so 31002 ended up in the wrong part of the world.
- `#COLUMNINFO` lines in another order swapped the columns, and a missing line shifted them.
- Columns with the same name overwrote each other. The later ones get their number added: "qc (3)".
- `line` of a warning is the line of the file. It counted the records of the data block.
- An empty field shifted the values after it into the wrong column.
- Header texts were cut off at a comma: "Wilde, W.de" became "Wilde".
- Header names that were not in capitals were ignored.
- Escaped characters such as `\,` and short system codes such as `0` for `00000` are read.
- Binary data was read as text. It now gives a warning and no rows.

CPT and DISS:

- After a row without a length, all later rows of a file with inclination were too deep.
- Depth is also corrected when a file has only two inclination components.
- VOTB and klasse 1 fields were left out of `processed`, and BRO measurements had no `category`.
- Dutch or Belgian fields are recognised by the numbers in the file, not by its version.
- Files that give their report type only in `#PROCEDURECODE` are recognised.
- A `#CHILD` line that can't be read no longer rejects the file.
- DISS: column quantity 21 is time, not inclination.

BORE:

- A colour of several codes is read as one: "donker bruin-grijs".
- Remarks are recognised by their content, not only in the last field.
- `BE` is "beton", as in the spec, instead of "Formatie van Beegden".
- A layer without a readable depth got depth 0. It is now left out, with a warning.
- Samples beyond the declared number were dropped.

The README showed `row.qc` for the cone resistance, but rows are keyed by the column names in the file. Use `processed.columns.measuredConeResistance.columnName`.
