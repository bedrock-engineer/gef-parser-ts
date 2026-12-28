# How the parser follows the GEF specs

## Specs

| Files                       | Spec                                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------------------- |
| CPT                         | GEF-CPT-Report 1.0.0, 1.1.0 and 1.1.2                                                                         |
| CPT with Dutch additions    | GEF-CPT-Report 1.1.3 (BRO and VOTB), klasse 1                                                                 |
| CPT with Belgian additions  | [DOV](https://www.milieuinfo.be/confluence/x/5PQlC)                                                           |
| Dissipation tests           | GEF-DISS-Report 1.0.0                                                                                         |
| Boreholes                   | GEF-BORE-Report 1.0.0, with soil names from NEN 5104                                                          |
| Borehole codes used by DINO | Alterra report 1817, the SIKB borehole standard, TNO's Stratigrafische Nomenclator, and Deltares' boorplotter |

When a borehole code has several meanings, the one in GEF-BORE-Report is used. Codes that are in none of these are listed in `details.unknown` of the layer.

## Dutch and Belgian CPT files

The Dutch and Belgian additions use numbers that the spec leaves free. They never occur in the same file. The parser looks at which numbers a file uses, not at its version, as files with version 1.1.2 can have additions too:

1. Any BRO (101-130), klasse 1 (1000-1020) or VOTB (1100-1110) number: `dialect` is `"dutch"`. A file can have all three.
2. Otherwise, any DOV number in a file in Belgium: `"belgian"`. The file is in Belgium if `#XYID` is Belgian Lambert 72 (32000) or `#ZID` is Ostend height (32000 or 32001). Dutch files also use DOV numbers for their own texts, such as 130 for the cone area.
3. Otherwise `"standard"`.

`#MEASUREMENTVAR` 130 is both a BRO and a DOV number. It is only read as Dutch if the file has another Dutch number, and only as Belgian in a file in Belgium.

## Depth

`depth` of a CPT row comes from the first of these that the file has:

1. The corrected depth (quantity 11).
2. The penetration length (quantity 1), corrected for inclination: the sum over the rows of the step in length × cos(inclination). The inclination is the resultant (8), or is calculated from the N-S and E-W (9, 10) or X and Y components (21, 22). A missing inclination counts as 0.
3. The penetration length as it is.

The first row starts at its own length, so inclination above it is not corrected for.

`elevation` is the height in `#ZID` minus the depth. Lengths and depths that a file gives as negative numbers are made positive, with a warning.

## Report type

`#REPORTCODE` says what type of file it is. `#PROCEDURECODE` counts only when there is no `#REPORTCODE`, as GEF-CPT-Report 1.1.2 says in par. 2.1.4. Without a known type the file can't be read: the same number has another meaning per type.

## Separators

The parser uses the separators in `#COLUMNSEPARATOR` and `#RECORDSEPARATOR`. It doesn't guess: if a file declares one that its data doesn't have, there is only a warning. Without these lines it uses those of the spec:

| Files     | Columns                                                              | Records                 |
| --------- | -------------------------------------------------------------------- | ----------------------- |
| CPT, DISS | Space. Several in a row count as one, as files line up their columns | CR/LF, or only LF or CR |
| BORE      | `;`                                                                  | `!`                     |

In BORE files both lines are compulsory, with these values.

## Where the parser is more lenient

- A header line that can't be read costs only that line.

- Header names can be in any case.
- `#COLUMNINFO` lines can be in any order, also with one missing. They are matched by column number.
- Texts with commas that are not escaped keep their whole value. The last part is taken as the comment.
- System codes can lack their leading zeros: `0` is `00000`.
- `#XYID` can have `28992` for RD instead of `31000`. Files from the BRO Loket have it, and the BRO chose this on purpose ([Geoforum](https://geoforum.nl/t/fout-in-locatieaanduiding-in-gef-bestanden-van-het-bro-loket/9361)).
- Samples are listed even if the file declares fewer.
- A borehole without `#MEASUREMENTTEXT` 9 gives no warning, although it is compulsory: files from DINO don't have it.

## Known limits

- `sandMedian` of a borehole layer is passed on as it is in the file. The spec says mm, but files are known to give µm.
- `BR`, `DO`, `BE` and `GE` are both spec codes and codes of formations. The file can't tell which is meant, so they always get the meaning in the spec.
- If the comment of a text has an unescaped comma, its first part ends up in the value.
- Binary data is not supported.
