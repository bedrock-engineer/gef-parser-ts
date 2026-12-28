# Warnings

The parser reads what it can, and lists what is wrong in `warnings`. Each warning has a `type`, a `message` in English, and details such as the line, the column or the value in the file.

```typescript
for (const warning of gef.warnings) {
  if (warning.type === "invalidNumber") {
    console.log(`Line ${warning.line}: "${warning.value}" is not a number`);
  }
}
```

New versions can add types, so handle unknown ones too. `line` is the line of the file and `column` is the number of the column. Both start at 1.

A mistake that is in many rows gives one warning per column, or one for the file. Its `line` and values are those of the first row that has it, and `count` is the number of rows.

## Header lines that can't be read

`invalidHeader` means that a line was left out, for example because it has no `#`, or a text where a number should be. The rest of the file is read as usual. The warning has the `header`, the `value` and the `reason`.

What it means for the data depends on the line:

- **`#COLUMNVOID`**: the most important one. Without it the parser doesn't know which value stands for "not measured", so values such as -999 **look like real measurements**.
- **`#COLUMNINFO`**: the column is named after its number, and has no known quantity.
- **`#ZID`** and **`#XYID`**: there is no `elevation` or `location`. This is also the case if the height or a coordinate is missing.
- Other lines only cost their own value.

To refuse such files, use `parseGefFile(file, { strict: true })`. It throws a `GefError` with the code `"invalidHeader"` instead.

## Values that are missing or left out

Check these before you use the data.

| Type                      | Files     | What is wrong                                                                      | What the parser does                                           |
| ------------------------- | --------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `missingEndOfHeader`      | all       | There is no `#EOH`; the file may be cut off                                        | Reads only the header; there are no rows or layers             |
| `binaryDataNotSupported`  | all       | The data block is binary                                                           | Reads only the header; there are no rows or layers             |
| `separatorNotFound`       | all       | The data block doesn't have the separator that the header declares                 | Uses it anyway, so most of the data ends up in the wrong place |
| `invalidNumber`           | all       | A value in the data block is not a number                                          | The value is `null`                                            |
| `missingValues`           | all       | A record has fewer values than there are columns                                   | The missing values are `null`                                  |
| `extraValues`             | CPT, DISS | A row has more values than columns, and `#COLUMNTEXT` announces none               | They are left out of the rows; `raw.records` has them          |
| `missingColumnInfo`       | all       | A column has no `#COLUMNINFO` line, also when only `#COLUMN` says that it is there | The column is named after its number: `column3`                |
| `duplicateColumnInfo`     | all       | A column has more than one `#COLUMNINFO` line                                      | The first one counts                                           |
| `invalidLayer`            | BORE      | A layer has no readable top or bottom, or its bottom is above its top              | The layer is left out                                          |
| `missingSpecimenDepth`    | BORE      | A sample has no top or bottom depth                                                | The depth is `undefined`                                       |
| `negativeLength`          | CPT       | The penetration length or depth is negative                                        | It is made positive                                            |
| `unknownHeightSystem`     | all       | The height system in `#ZID` is not in the spec                                     | `elevation.system` is `undefined`; the height is kept          |
| `unknownCoordinateSystem` | all       | The coordinate system in `#XYID` is not in the spec                                | `location.system` is `undefined`; the coordinates are kept     |

## Missing from the file

| Type                    | Files | What is wrong                                                                                                                              |
| ----------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `missingRequiredItem`   | all   | A header line that the spec makes compulsory is missing. For `#MEASUREMENTTEXT` and `#MEASUREMENTVAR`, `id` says which one                 |
| `missingRequiredColumn` | all   | A column that the spec makes compulsory is missing, such as cone resistance. Without the depths of a BORE file all its layers are left out |
| `missingQuantity`       | all   | A `#COLUMNINFO` line has no quantity number, so the parser can't tell what is in the column                                                |

## Contradictions

The data is not changed.

| Type                   | Files | What is wrong                                                                                              |
| ---------------------- | ----- | ---------------------------------------------------------------------------------------------------------- |
| `scanCountMismatch`    | all   | `#LASTSCAN` is not the number of records in the data block; the file may be incomplete                     |
| `columnMinMaxExceeded` | all   | Values are outside the range in `#COLUMNMINMAX`                                                            |
| `duplicateQuantity`    | all   | Several columns have the same quantity number. The first one gets its name, the others are named `column7` |

## Errors

Some files can't be loaded. `parseGefFile` then throws a `GefError`, with one of these codes:

| `code`                  | What is wrong                                                                                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `notGef`                | The text has no GEF header lines                                                                                                                                                  |
| `unsupportedReportType` | The file has no report type, or another one than CPT, DISS or BORE, such as GEF-SIEVE, GEF-BORE-CHILD (lab results) or GEF-BOREHOLE-Report (standpipes). The `message` says which |
| `invalidHeader`         | Only with `strict`: a header line can't be read. `line` says which one                                                                                                            |
