import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { GefError, parseGefFile } from "../dist/index.js";
import {
  CONE,
  LENGTH,
  missingIds,
  ofType,
  parseBore,
  parseCpt,
  parseDiss,
  parseFixture,
  readText,
  withLines,
} from "./helpers.js";

const gefError = (code) => (error) =>
  error instanceof GefError && error.code === code && error.message !== "";

describe("reading the text", () => {
  const lines = [
    "#GEFID= 1,1,0",
    "#TESTID= Één",
    LENGTH,
    CONE,
    "#REPORTCODE= GEF-CPT-Report,1,1,2",
    "#EOH=",
    "0.5 10",
    "1.0 20",
    "",
  ];

  test("bytes: UTF-8 with and without BOM, and Windows-1252", () => {
    const text = lines.join("\r\n");
    const utf8 = new TextEncoder().encode(text);
    for (const bytes of [
      utf8,
      utf8.buffer,
      Buffer.from(text, "latin1"),
      new TextEncoder().encode(`\uFEFF${text}`),
    ]) {
      assert.equal(parseGefFile(bytes).testId, "Één");
    }
    assert.equal(parseGefFile(`\uFEFF${text}`).file.gefVersion, "1.1.0");
  });

  test("all line endings give the same result", () => {
    const [lf, crlf, cr] = ["\n", "\r\n", "\r"].map((newline) => {
      const { raw, ...file } = parseGefFile(lines.join(newline));
      return file;
    });
    assert.equal(lf.rows.length, 2);
    assert.deepEqual(crlf, lf);
    assert.deepEqual(cr, lf);
  });

  test("text that is not GEF is an error", () => {
    for (const text of ["", "\n\n", "<html></html>", "a,b\n1,2"]) {
      assert.throws(() => parseGefFile(text), gefError("notGef"));
    }
  });

  test("escaped characters", () => {
    const file = parseCpt([
      "#TESTID= a\\,b \\# c\\=d \\\\e",
      "#COMMENT= x = y # z, w",
      "#MEASUREMENTTEXT= 1, Jansen\\, Piet, opdrachtgever",
    ]);
    assert.equal(file.testId, "a,b # c=d \\e");
    assert.deepEqual(file.comments, ["x = y # z, w"]);
    assert.equal(file.texts.client.value, "Jansen, Piet");
  });

  test("header names may be in any case, with spaces around them", () => {
    const { elevation, rows } = parseCpt(
      ["# Zid = 31000, 5", LENGTH.replace("COLUMNINFO", "ColumnInfo"), CONE],
      ["1 10"],
    );
    assert.equal(elevation.height, 5);
    assert.equal(rows[0].coneResistance, 10);
  });

  test("the layers below: header lines, their values and the records", () => {
    const { raw } = parseGefFile(lines.join("\n"));
    assert.deepEqual(raw.lines[1], {
      name: "TESTID",
      fields: ["Één"],
      line: 2,
    });
    assert.equal(raw.header.TESTID, "Één");
    assert.equal(raw.columns[1].name, "qc");
    assert.deepEqual(raw.records[1], { line: 8, values: [1, 20], texts: [] });
  });
});

describe("header lines that can't be read", () => {
  test("cost only that line, and give a warning", () => {
    for (const [line, header] of [
      ["#FILEDATE= 2024", "FILEDATE"],
      ["#STARTTIME= 25, 0, 0", "STARTTIME"],
      ["#MEASUREMENTVAR= 16, <3, m, einddiepte", "MEASUREMENTVAR"],
      ["#MEASUREMENTTEXT= 31 HAN, boormethode", "MEASUREMENTTEXT"],
      ["#COLUMNVOID= 4", "COLUMNVOID"],
      ["#XYID= 31000, x, y", "XYID"],
      ["#CHILD= sapro.gef, 1.25", "CHILD"],
      ["#CHILD= 1", "CHILD"],
      ["MEASUREMENTTEXT= 6, onbek", "MEASUREMENTTEXT"],
      ["#", undefined],
      ["zomaar tekst", undefined],
    ]) {
      const content = [
        "#GEFID= 1,1,0",
        line,
        "#TESTID= B1",
        LENGTH,
        CONE,
        "#REPORTCODE= GEF-CPT-Report,1,1,2",
        "#EOH=",
        "1 2",
      ].join("\n");
      const file = parseGefFile(content);
      const [warning, ...others] = ofType(file, "invalidHeader");
      assert.equal(others.length, 0, line);
      assert.deepEqual([warning.header, warning.line], [header, 2], line);
      assert.ok(
        warning.reason !== "" && warning.message.includes("line 2"),
        line,
      );
      assert.equal(file.testId, "B1");
      assert.equal(file.rows[0].coneResistance, 2);
      assert.throws(
        () => parseGefFile(content, { strict: true }),
        (error) => gefError("invalidHeader")(error) && error.line === 2,
      );
    }
  });

  test("strict changes nothing for a file whose lines can be read", () => {
    const text = readText("example_cpt.gef");
    assert.deepEqual(parseGefFile(text, { strict: true }), parseGefFile(text));
  });

  test("a line that is not filled in is missing, not wrong", () => {
    const file = parseCpt(["#STARTTIME= -, -, -", "#FILEDATE= -"]);
    assert.deepEqual(ofType(file, "invalidHeader"), []);
    assert.deepEqual([file.startTime, file.file.date], [undefined, undefined]);
    assert.ok(
      ofType(file, "missingRequiredItem").some((w) => w.header === "FILEDATE"),
    );
  });

  test("a line that can't be read is not reported as missing as well", () => {
    const file = parseCpt(["#FILEDATE= 2024"]);
    assert.ok(
      !ofType(file, "missingRequiredItem").some((w) => w.header === "FILEDATE"),
    );
  });

  test("without #EOH only the header is read", () => {
    const file = parseGefFile(
      [
        "#REPORTCODE= GEF-CPT-Report,1,1,2",
        LENGTH,
        CONE,
        "#LASTSCAN= 2",
        "#TESTID= B1",
        "1 2",
        "3 4",
      ].join("\n"),
    );
    assert.equal(file.testId, "B1");
    assert.deepEqual(file.rows, []);
    assert.equal(ofType(file, "missingEndOfHeader").length, 1);
    assert.deepEqual(ofType(file, "scanCountMismatch"), []);
    assert.deepEqual(ofType(file, "invalidHeader"), []);
  });
});

describe("report type", () => {
  const parse = (...lines) =>
    parseGefFile(["#GEFID= 1,0,0", ...lines, "#EOH=", ""].join("\n"));

  test("#PROCEDURECODE names it when there is no #REPORTCODE", () => {
    const cpt = parse("#PROCEDURECODE= GEF-CPT-Report,1,0,0");
    assert.equal(cpt.type, "CPT");
    assert.deepEqual(cpt.file.report, {
      code: "GEF-CPT-Report",
      version: "1.0.0",
    });
    // Only compulsory from 1.1.0 on
    assert.deepEqual(missingIds(cpt), []);

    const DISS = "#PROCEDURECODE= GEF-DISS-Report,1,0,0";
    assert.equal(parse(DISS).type, "DISS");
    assert.equal(parse(DISS, "#REPORTCODE= GEF-CPT-Report,1,1,0").type, "CPT");
  });

  test("with a #REPORTCODE, #PROCEDURECODE does not count", () => {
    // Example of GEF-BORE-Report, par. 2.4.1
    const bore = parse(
      "#PROCEDURECODE= A58, 1, 0, 0, brief d.d. 1999-09-09",
      "#REPORTCODE= GEF-BORE-Report, 1, 0, 0",
    );
    assert.deepEqual(
      [bore.type, bore.file.report.code],
      ["BORE", "GEF-BORE-Report"],
    );

    assert.throws(
      () =>
        parse("#REPORTCODE= eigen", "#PROCEDURECODE= GEF-BORE-Report,1,0,0"),
      gefError("unsupportedReportType"),
    );
  });

  test("other report types are an error", () => {
    for (const code of [
      "GEF-SIEVE-Report",
      "GEF-BORE-CHILD",
      "GEF-BOREHOLE-Report",
      "eigen",
    ]) {
      assert.throws(
        () => parse(`#REPORTCODE= ${code},1,0,0`),
        (error) =>
          gefError("unsupportedReportType")(error) &&
          error.message.includes(code),
      );
    }
    assert.throws(() => parse(), gefError("unsupportedReportType"));
  });
});

describe("location and elevation", () => {
  test("#XYID", () => {
    const at = (line) => parseCpt([line]).location;
    assert.deepEqual(at("#XYID= 31000, 155000.5, 463000, 0.01, -1, extra"), {
      x: 155000.5,
      y: 463000,
      xUncertainty: 0.01,
      yUncertainty: undefined,
      system: {
        code: "31000",
        name: "Amersfoort / RD New",
        epsg: "EPSG:28992",
      },
    });
    assert.equal(at("#XYID= 0, 15, 20").system.code, "00000");
    // As in files from the BRO
    assert.equal(at("#XYID= 28992, 1, 2").system.epsg, "EPSG:28992");
    // Central meridians 3°E and 9°E, not zones 3 and 9
    assert.equal(at("#XYID= 31001, 1, 2").system.epsg, "EPSG:23031");
    assert.equal(at("#XYID= 31002, 1, 2").system.epsg, "EPSG:23032");
    assert.equal(parseCpt([]).location, undefined);
  });

  test("#ZID", () => {
    const at = (line) => parseCpt([line]).elevation;
    assert.equal(at("#ZID= 31000, 2.01").system.abbreviation, "NAP");
    for (const code of ["32000", "32001"]) {
      assert.equal(at(`#ZID= ${code}, 2`).system.abbreviation, "TAW");
    }
    assert.equal(at("#ZID= 0, 0").system.code, "00000");
    assert.equal(at("#ZID= 0, 0").height, 0);
    assert.equal(parseCpt([]).elevation, undefined);
  });

  test("an unknown system is not guessed", () => {
    const file = parseCpt(["#XYID= 99999, 1, 2", "#ZID= 99999, 3"]);
    assert.deepEqual([file.location.x, file.location.system], [1, undefined]);
    assert.deepEqual(
      [file.elevation.height, file.elevation.system],
      [3, undefined],
    );
    assert.equal(ofType(file, "unknownCoordinateSystem")[0].code, "99999");
    assert.equal(ofType(file, "unknownHeightSystem")[0].code, "99999");
  });

  test("a missing height is not 0 m", () => {
    for (const line of ["#ZID= 31000", "#ZID= 31000, -", "#ZID= 31000, x"]) {
      const file = parseCpt([line, LENGTH, CONE], ["1 2"]);
      assert.equal(file.elevation, undefined);
      assert.equal(file.rows[0].elevation, null);
      assert.equal(ofType(file, "invalidHeader")[0].header, "ZID");
    }
  });

  test("a local system needs text 7 or 8", () => {
    const local = [
      "#XYID= 0, 1, 2",
      "#ZID= 00000, 5",
      "#MEASUREMENTTEXT= 9, maaiveld, niveau",
    ];
    assert.deepEqual(missingIds(parseCpt(local)), [7, 8]);
    const file = parseCpt([
      ...local,
      "#MEASUREMENTTEXT= 7, hoek, x",
      "#MEASUREMENTTEXT= 8, putdeksel, z",
    ]);
    assert.deepEqual(missingIds(file), []);
    assert.equal(file.texts.ownReferenceLevel.value, "putdeksel");
  });
});

describe("header values", () => {
  test("ids and names with commas are kept whole", () => {
    const file = parseCpt([
      "#PROJECTID= CO, 342770, 624",
      "#PROJECTNAME= Brug, fase 2",
      "#FILEOWNER= Jansen, P.",
    ]);
    assert.equal(file.projectId, "CO, 342770, 624");
    assert.equal(file.projectName, "Brug, fase 2");
    assert.equal(file.file.owner, "Jansen, P.");
  });

  test("#COMPANYID with an address that has commas", () => {
    const { company } = parseCpt([
      "#COMPANYID= Bedrijf, Straat 1, 1234 AB, Delft, 31",
    ]);
    assert.deepEqual(company, {
      name: "Bedrijf",
      number: "Straat 1, 1234 AB, Delft",
      countryCode: "31",
    });
  });

  test("dates and times", () => {
    const file = parseCpt(["#STARTDATE= 2024, 1, 5", "#STARTTIME= 9, 5, 7.6"]);
    assert.deepEqual(
      [file.startDate, file.startTime],
      ["2024-01-05", "09:05:07"],
    );
  });

  test("a text's last field is a comment, the rest is the value", () => {
    const { texts } = withLines(
      "example_bore.gef",
      "#MEASUREMENTTEXT= 23, Hoorn, W., naam boormeester",
      "#MEASUREMENTTEXT= 16, 2001, 11, 4, datum boring",
      "#MEASUREMENTTEXT= 13, Jan Smid, , ",
      "#MEASUREMENTTEXT= 6, -, niet ingevuld",
    );
    assert.equal(texts.drillMaster.value, "Hoorn, W.");
    assert.equal(texts.drillingDate.value, "2001-11-04");
    assert.equal(texts.drillingCompany.value, "Jan Smid");
  });

  test("BRO dates and organisations have no comment", () => {
    const { texts } = parseCpt([
      "#MEASUREMENTTEXT= 101, Bronhouder, 52605825, 31",
      "#MEASUREMENTTEXT= 104, Uitvoerder, 41216593",
      "#MEASUREMENTTEXT= 105, 2021, 5, 03",
      "#MEASUREMENTTEXT= 114, 2021-05-03, datum, onderzoek",
    ]);
    assert.equal(texts.dataHolder.value, "Bronhouder, 52605825, 31");
    assert.equal(texts.locationSurveyor.value, "Uitvoerder, 41216593");
    assert.equal(texts.locationDate.value, "2021-05-03");
    assert.equal(texts.investigationDate.value, "2021-05-03");
  });

  test("all after a code is comment", () => {
    for (const rest of ["hoogte, bepaling", ", ", "1"]) {
      const { texts } = parseCpt([`#MEASUREMENTTEXT= 42, mmet, ${rest}`]);
      const { value, text } = texts.heightDeterminationMethod;
      assert.equal(value, "MMET");
      assert.ok(text);
    }
    // Not a code: as it is in the file
    const { value, text } = parseCpt(["#MEASUREMENTTEXT= 42, XX, methode"])
      .texts.heightDeterminationMethod;
    assert.deepEqual([value, text], ["XX", undefined]);
  });

  test("a numeric code has a text too", () => {
    const { coneTestType } = parseCpt([
      "#MEASUREMENTVAR= 12, 0, -, type",
    ]).measurements;
    assert.deepEqual([coneTestType.value, coneTestType.unit], [0, "-"]);
    assert.ok(coneTestType.text);
  });

  test("of an item that is there twice the last one counts", () => {
    const { measurements } = parseCpt([
      "#MEASUREMENTVAR= 16, 10, m, diepte",
      "#MEASUREMENTVAR= 16, 12, m, diepte",
      "#MEASUREMENTVAR= 16, -, m, diepte",
    ]);
    assert.equal(measurements.finalDepth.value, 12);
  });

  test("remarks and column formulas are lists", () => {
    const lines = [
      "#MEASUREMENTTEXT= 23, tweede, opmerking",
      "#MEASUREMENTTEXT= 22, eerste, opmerking",
      "#MEASUREMENTTEXT= 30, qt = qc + (1 - a) * u2, calculation formula for column 7",
      "#MEASUREMENTTEXT= 31, -, formule",
      "#MEASUREMENTTEXT= 35, du, formule",
    ];
    for (const file of [parseCpt(lines), parseDiss(lines)]) {
      assert.deepEqual(file.remarks, ["eerste", "tweede"]);
      assert.deepEqual(file.columnFormulas, [
        {
          id: 30,
          value: "qt = qc + (1 - a) * u2",
          comment: "calculation formula for column 7",
        },
        { id: 35, value: "du", comment: "formule" },
      ]);
      assert.deepEqual([file.texts, file.userDefined], [{}, []]);
    }
  });

  test("texts without a meaning in the spec are listed with their comment", () => {
    const { userDefined } = parseCpt([
      "#MEASUREMENTTEXT= 129, 2 cm, Depth scan step",
      "#MEASUREMENTTEXT= 24, V3.54-01, CPTest version used",
      "#MEASUREMENTTEXT= 40, 2021, 5, 3, eigen datum",
    ]);
    assert.deepEqual(userDefined, [
      { id: 24, value: "V3.54-01", comment: "CPTest version used" },
      { id: 40, value: "2021-05-03", comment: "eigen datum" },
      { id: 129, value: "2 cm", comment: "Depth scan step" },
    ]);
    // Example of GEF-BORE-Report, par. 2.4.5
    const bore = withLines(
      "example_bore.gef",
      "#MEASUREMENTTEXT = 129, A13/007-049, Uniek nummer onderzoekspunt",
    );
    assert.deepEqual(bore.userDefined, [
      { id: 129, value: "A13/007-049", comment: "Uniek nummer onderzoekspunt" },
    ]);
  });
});

describe("data block", () => {
  test("columns have the same name in every file, whatever the file calls them", () => {
    const { rows, columns } = parseCpt(
      [
        LENGTH,
        "#COLUMNINFO= 2, MPa, druk, 2",
        "#COLUMNINFO= 3, MPa, druk, 6",
        "#COLUMNINFO= 4, x, eigen, 1000",
        "#COLUMNINFO= 5, MPa, qc2, 2",
      ],
      ["1 2 3 4 5"],
    );
    assert.deepEqual(
      columns.map((column) => column.key),
      [
        "penetrationLength",
        "coneResistance",
        "porePressureU2",
        "column4",
        "column5",
      ],
    );
    const { coneResistance, porePressureU2, column4, column5 } = rows[0];
    assert.deepEqual(
      [coneResistance, porePressureU2, column4, column5],
      [2, 3, 4, 5],
    );
  });

  test("two columns with one quantity give a warning", () => {
    const file = parseCpt(
      [LENGTH, CONE, "#COLUMNINFO= 3, MPa, qc2, 2"],
      ["1 2 3"],
    );
    const [{ quantity, columns }] = ofType(file, "duplicateQuantity");
    assert.deepEqual([quantity, columns], [2, [2, 3]]);
  });

  test("#COLUMNINFO lines may be in any order", () => {
    const { rows } = parseCpt(
      [CONE, LENGTH, "#COLUMNVOID= 2, 20"],
      ["0.5 10", "1 20"],
    );
    assert.deepEqual(
      rows.map((row) => [row.penetrationLength, row.coneResistance]),
      [
        [0.5, 10],
        [1, null],
      ],
    );
  });

  test("a missing #COLUMNINFO line does not shift the other columns", () => {
    const file = parseCpt([LENGTH, "#COLUMNINFO= 3, MPa, qc, 2"], ["0.5 7 10"]);
    assert.deepEqual(
      [file.rows[0].column2, file.rows[0].coneResistance],
      [7, 10],
    );
    assert.deepEqual(
      ofType(file, "missingColumnInfo").map((w) => w.column),
      [2],
    );
  });

  test("a column with two lines, or a number that is too high", () => {
    const twice = parseCpt([LENGTH, "#COLUMNINFO= 1, MPa, qc, 2"], ["3"]);
    assert.deepEqual(twice.rows[0].penetrationLength, 3);
    assert.deepEqual(
      ofType(twice, "duplicateColumnInfo").map((w) => w.column),
      [1],
    );
    // The line that doesn't count has no quantity to offer
    assert.equal(ofType(twice, "missingRequiredColumn")[0].quantity, 2);

    const high = parseCpt([LENGTH, "#COLUMNINFO= 251, MPa, qc, 2"], ["3"]);
    assert.equal(high.columns.length, 1);
    assert.equal(ofType(high, "invalidHeader")[0].header, "COLUMNINFO");
  });

  test("a column without a quantity gives a warning", () => {
    const file = parseCpt([LENGTH, "#COLUMNINFO= 2, MPa, qc"], ["1 2"]);
    assert.equal(file.rows[0].column2, 2);
    assert.deepEqual(
      ofType(file, "missingQuantity").map((w) => w.column),
      [2],
    );
  });

  test("separators: ; and , keep empty fields", () => {
    const THIRD = "#COLUMNINFO= 3, MPa, fs, 3";
    for (const separator of [";", ","]) {
      const { rows } = parseCpt(
        [LENGTH, CONE, THIRD, `#COLUMNSEPARATOR= ${separator}`],
        ["1;;3".replaceAll(";", separator)],
      );
      assert.deepEqual(
        [rows[0].coneResistance, rows[0].localFriction],
        [null, 3],
      );
    }
  });

  test("separators that are not declared are those of the spec", () => {
    const cpt = parseCpt([LENGTH, CONE], ["  1    2", "3 4"]);
    assert.deepEqual(
      cpt.rows.map((row) => row.coneResistance),
      [2, 4],
    );
    const { layers } = parseBore(
      ["#COLUMNINFO= 1, m, top, 1", "#COLUMNINFO= 2, m, bottom, 2"],
      ["0;1;'Zs1';! 1;2;'Ks1';!"],
    );
    assert.deepEqual(
      layers.map((layer) => layer.soilCode),
      ["Zs1", "Ks1"],
    );
  });

  test("a separator is only missing when the line says nothing", () => {
    for (const [line, separator, missing] of [
      ["#COLUMNSEPARATOR= -", "-", 0],
      ["#COLUMNSEPARATOR= ,", ",", 0],
      ["#COLUMNSEPARATOR= ", undefined, 1],
    ]) {
      const bore = parseBore([line]);
      assert.equal(bore.raw.header.COLUMNSEPARATOR, separator);
      assert.equal(missingIds(bore, "COLUMNSEPARATOR").length, missing);
    }
  });

  test("a declared separator that is not in the data gives a warning", () => {
    const file = parseCpt(
      [LENGTH, CONE, "#RECORDSEPARATOR= !"],
      ["1 2", "3 4"],
    );
    assert.equal(file.rows.length, 1);
    assert.deepEqual(
      ofType(file, "separatorNotFound").map((w) => w.header),
      ["RECORDSEPARATOR"],
    );
  });

  test("a column without a line at the end does not become text", () => {
    const { rows, warnings } = parseCpt(
      ["#COLUMN= 3", LENGTH, CONE, "#COLUMNTEXT= 1, aan"],
      ["1 2 3 los zand"],
    );
    assert.deepEqual([rows[0].column3, rows[0].comment], [3, "los zand"]);
    assert.deepEqual(
      warnings.filter((w) => "column" in w).map((w) => [w.type, w.column]),
      [["missingColumnInfo", 3]],
    );
    const bore = parseGefFile(
      readText("example_bore.gef").replace(/#COLUMNINFO *= *4,.*\n/, ""),
    );
    assert.equal(bore.layers[1].soilCode, "Ks3");
    assert.equal(bore.layers[1].userDefined[0].value, 70);
  });

  test("a mistake in every row is one warning per column, with a count", () => {
    const file = parseCpt([LENGTH, CONE], ["1,0 2,0", "2,0 3", "3,0 4,0"]);
    assert.deepEqual(
      ofType(file, "invalidNumber").map((w) => [
        w.column,
        w.line,
        w.value,
        w.count,
      ]),
      [
        [1, 6, "1,0", 3],
        [2, 6, "2,0", 2],
      ],
    );
    assert.match(
      file.warnings.find((w) => w.type === "invalidNumber").message,
      /\(and 2 more\)$/,
    );
    const [short, ...others] = ofType(
      parseCpt([LENGTH, CONE], ["1", "2", "3 4"]),
      "missingValues",
    );
    assert.deepEqual([short.count, others.length], [2, 0]);
  });

  test("a value that is not a number is null", () => {
    const file = parseCpt([LENGTH, CONE], ["1 x", "2 3"]);
    assert.equal(file.rows[0].coneResistance, null);
    const [{ line, column, value }] = ofType(file, "invalidNumber");
    assert.deepEqual([line, column, value], [6, 2, "x"]);
  });

  test("warnings give the line of the file", () => {
    const checkLine = (parse, header, data, separator) => {
      const report = {
        [parseCpt.name]: "CPT",
        [parseDiss.name]: "DISS",
        [parseBore.name]: "BORE",
      }[parse.name];
      const lines = [
        "#GEFID= 1,1,0",
        `#REPORTCODE= GEF-${report}-Report`,
        LENGTH,
        CONE,
        ...header,
        "#EOH=",
        ...data,
      ];
      const { warnings } = parseGefFile(lines.join(separator));
      const { line } = warnings.find((w) => w.type === "invalidNumber");
      assert.match(lines[line - 1], /wrong/);
    };
    const separators = ["#COLUMNSEPARATOR= ;", "#RECORDSEPARATOR= !"];
    for (const newline of ["\n", "\r\n", "\r"]) {
      for (const parse of [parseCpt, parseDiss]) {
        checkLine(parse, [], ["", "0 1", "", "", "1 wrong", "2 3"], newline);
      }
      const layers = ["0;1;Zs1;!", "", "1;wrong;Kz1;!", "2;3;Kz1;!"];
      checkLine(parseBore, separators, layers, newline);
    }
  });

  test("records with too few or too many values", () => {
    const file = parseCpt([LENGTH, CONE], ["1", "2 3 4"]);
    assert.equal(file.rows[0].coneResistance, null);
    const [{ found, expected }] = ofType(file, "missingValues");
    assert.deepEqual([found, expected], [1, 2]);
    assert.deepEqual(ofType(file, "extraValues")[0].values, ["4"]);
  });

  test("#COLUMNTEXT announces text at the end of a row", () => {
    const parse = (state) =>
      parseCpt(
        [LENGTH, CONE, `#COLUMNTEXT= ${state}, aan`],
        ["1 2 los zand", "2 3"],
      );
    assert.deepEqual(
      parse(1).rows.map((row) => row.comment),
      ["los zand", undefined],
    );
    assert.deepEqual(ofType(parse(1), "extraValues"), []);
    assert.equal(parse(0).rows[0].comment, undefined);
    assert.equal(ofType(parse(0), "extraValues").length, 1);
  });

  test("#LASTSCAN and #COLUMNMINMAX", () => {
    const file = parseCpt(
      [
        LENGTH,
        CONE,
        "#LASTSCAN= 5",
        "#COLUMNVOID= 2, -1",
        "#COLUMNMINMAX= 1, 0, 1.5",
        "#COLUMNMINMAX= 2, 1, 5",
      ],
      ["1 -1", "2 4"],
    );
    const [{ declared, actual }] = ofType(file, "scanCountMismatch");
    assert.deepEqual([declared, actual], [5, 2]);
    // Void values don't count
    assert.deepEqual(
      ofType(file, "columnMinMaxExceeded").map((w) => w.column),
      [1],
    );
    assert.deepEqual(
      file.columns.map(({ range }) => range),
      [
        { min: 0, max: 1.5 },
        { min: 1, max: 5 },
      ],
    );
    assert.equal(parseCpt([LENGTH, CONE], ["1 2"]).columns[0].range, undefined);
    // Of two lines for a column, the first one counts, also for the warning
    const twice = parseCpt(
      [LENGTH, CONE, "#COLUMNMINMAX= 1, 0, 5", "#COLUMNMINMAX= 1, 0, 1"],
      ["1 2", "2 3"],
    );
    assert.deepEqual(twice.columns[0].range, { min: 0, max: 5 });
    assert.deepEqual(ofType(twice, "columnMinMaxExceeded"), []);
  });

  test("of binary data only the header is read", () => {
    const file = parseCpt(
      ["#TESTID= B1", "#LASTSCAN= 3", "#DATAFORMAT= Binary", LENGTH, CONE],
      ["\u0000\u0000#=\u0000?", "\u0000@1 2"],
    );
    assert.equal(file.testId, "B1");
    assert.deepEqual(file.rows, []);
    assert.equal(ofType(file, "binaryDataNotSupported").length, 1);
    assert.equal(ofType(file, "scanCountMismatch").length, 0);
  });
});

test("every warning has a message", () => {
  const file = parseCpt(
    ["#XYID= 9, 1, 2", "#FILEDATE= x", "#LASTSCAN= 9", LENGTH],
    ["a b"],
  );
  assert.ok(file.warnings.length > 5);
  for (const { message } of file.warnings) {
    assert.doesNotMatch(message, /undefined|\[object/);
  }
});

test("the examples have no unexpected warnings", () => {
  const messages = (name) => parseFixture(name).warnings.map((w) => w.message);
  assert.deepEqual(messages("example_bore.gef"), []);
  assert.deepEqual(messages("example_diss.gef"), []);
  assert.deepEqual(messages("B61F3158.gef"), []);
  assert.deepEqual(messages("example_cpt.gef"), [
    "#MEASUREMENTTEXT 44 is missing: Orientation of X axis of inclination measurement",
  ]);
});
