# Warnings

The parser reads what it can, and lists what is wrong in `warnings`. Each warning has a `type` and details such as the line, the column or the value in the file.

```typescript
for (const warning of gefData.warnings) {
  if (warning.type === "invalidNumber") {
    console.log(`Line ${warning.line}: "${warning.rawValue}" is not a number`);
  }
}
```

New versions can add types, so handle unknown ones too. `line` is the line of the file. `record` is the number of the record within the data block. Both start at 1.

## Values that are missing or left out

Check these before you use the data.

| Type                      | Files     | What is wrong                                                  | What the parser does                                                |
| ------------------------- | --------- | -------------------------------------------------------------- | ------------------------------------------------------------------- |
| `binaryDataNotSupported`  | all       | The data block is binary                                       | Reads only the header; there are no rows or layers                  |
| `invalidNumber`           | all       | A value in the data block is not a number                      | The value is `null`                                                 |
| `missingColumns`          | CPT, DISS | A row has fewer values than there are columns                  | The missing values are `null`                                       |
| `extraColumns`            | CPT, DISS | A row has more values than there are columns                   | The extra values are ignored; they are in the warning               |
| `missingColumnTextHeader` | CPT, DISS | A row ends with a text, but `#COLUMNTEXT` doesn't announce one | The text is ignored; it is in the warning                           |
| `missingColumnInfo`       | all       | A column has no `#COLUMNINFO` line                             | The column is named after its number: "column 3"                    |
| `duplicateColumnName`     | all       | Several columns have the same name                             | The later ones get their number added: "qc (3)"                     |
| `invalidDepth`            | BORE      | A layer has no readable top or bottom depth                    | The layer is left out                                               |
| `invertedDepth`           | BORE      | The bottom of a layer is above its top                         | The layer is left out                                               |
| `missingSpecimenDepth`    | BORE      | A sample has no top or bottom depth                            | The depth is `null`                                                 |
| `zidWithoutHeight`        | all       | `#ZID` has no readable height                                  | `surfaceElevation` is `undefined`, and CPT rows have no `elevation` |
| `unknownHeightSystem`     | all       | The height system in `#ZID` is not in the spec                 | `heightSystem` is `null`; the height is kept                        |
| `unknownCoordinateSystem` | all       | The coordinate system in `#XYID` is not in the spec            | `wgs84` is `null`; the coordinates are kept                         |
| `invalidChild`            | CPT, BORE | A `#CHILD` line can't be read                                  | The line is left out of `children`                                  |

## Missing from the file

| Type                        | Files     | What is wrong                                                                                                              |
| --------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------- |
| `missingHeader`             | all       | There is no `#ZID`, or no `#XYID` with coordinates                                                                         |
| `missingRequiredItem`       | all       | A header line that the spec makes compulsory is missing. For `#MEASUREMENTTEXT` and `#MEASUREMENTVAR`, `id` says which one |
| `missingRequiredColumn`     | CPT, DISS | A column that the spec makes compulsory is missing, such as cone resistance                                                |
| `missingColumnInfoQuantity` | all       | `#COLUMNINFO` lines have no quantity number, so the parser can't tell what is in the column                                |

## Contradictions

The data is not changed.

| Type                   | Files     | What is wrong                                                                           |
| ---------------------- | --------- | --------------------------------------------------------------------------------------- |
| `scanCountMismatch`    | all       | `#LASTSCAN` is not the number of rows in the data block; the file may be incomplete     |
| `columnMinMaxExceeded` | CPT, DISS | Values are outside the range in `#COLUMNMINMAX`                                         |
| `duplicateQuantity`    | CPT, DISS | Several columns have the same quantity number. `trueDepth` is calculated from the first |

## Errors

Some files are rejected instead of loaded with a warning:

- Report types that are not supported, such as GEF-SIEVE, `GEF-BORE-CHILD` and `GEF-BOREHOLE-Report`.
- A header line that can't be read, such as a `#FILEDATE` with only a year. The reason is not always an `Error` object, so don't rely on its `message`.
