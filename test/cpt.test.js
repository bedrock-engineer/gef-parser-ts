import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { CPT_MEASUREMENTS, CPT_TEXTS } from "../dist/spec.js";
import {
  CONE,
  LENGTH,
  missingIds,
  ofType,
  parseCpt,
  parseDiss,
  parseFixture,
} from "./helpers.js";

describe("CPT (example_cpt.gef)", () => {
  const cpt = parseFixture("example_cpt.gef");

  test("header", () => {
    assert.equal(cpt.type, "CPT");
    assert.equal(cpt.dialect, "dutch");
    assert.equal(cpt.company.name, "GeoDrillers");
    assert.deepEqual([cpt.location.x, cpt.location.y], [155000.543, 463000.22]);
    assert.equal(cpt.elevation.height, 2.01);
  });

  test("items have their key, and the dialect of their spec entry", () => {
    const specs = { measurements: CPT_MEASUREMENTS, texts: CPT_TEXTS };
    for (const [kind, items] of Object.entries(specs)) {
      const entries = Object.entries(cpt[kind]);
      assert.ok(entries.length > 0);
      for (const [key, item] of entries) {
        assert.equal(item.key, key);
        const spec = items.find((entry) => entry.key === key);
        assert.equal(item.dialect, spec.dialect);
      }
    }
    // The example has BRO items too
    const dialects = Object.values(cpt.texts).map(({ dialect }) => dialect);
    assert.ok(dialects.includes("bro"));
  });

  test("dissipation tests and boreholes have no dialect", () => {
    for (const file of [
      parseFixture("example_diss.gef"),
      parseFixture("example_bore.gef"),
    ]) {
      const items = [
        ...Object.entries(file.measurements),
        ...Object.entries(file.texts),
      ];
      assert.ok(items.length > 0);
      for (const [key, item] of items) {
        assert.equal(item.key, key);
        assert.ok(!("dialect" in item));
      }
    }
  });

  test("rows", () => {
    assert.equal(cpt.columns.length, 25);
    assert.equal(cpt.rows.length, 586);
    const [row] = cpt.rows;
    assert.deepEqual([row.penetrationLength, row.coneResistance], [0.3, 3.467]);
    // Void
    assert.deepEqual([row.localFriction, row.frictionRatio], [null, null]);
    assert.equal(cpt.columns.find((c) => c.quantity === 39).key, "temperature");
  });

  test("pre-excavation layers are described like borehole soils", () => {
    const layers = cpt.preExcavationLayers;
    // "matig vast" and "matig fijn" are no admixtures
    assert.deepEqual(
      layers.map((l) => l.soilCode),
      ["Ks1", "Lz1", "Zs1"],
    );
    assert.deepEqual(layers[0].soil.admixtures, [{ letter: "s", grade: 1 }]);
    assert.equal(layers[0].soilText, "Klei, zwak siltig");
    assert.deepEqual(
      layers.map((l) => l.depthTop),
      [0, ...layers.slice(0, -1).map((l) => l.depthBottom)],
    );
  });
});

describe("depth", () => {
  const near = (actual, expected) =>
    assert.ok(
      Math.abs(actual - expected) < 1e-9,
      `${actual} is not ${expected}`,
    );
  const column = (q, i) => `#COLUMNINFO= ${i + 1}, x, kolom ${q}, ${q}`;
  const rows = (quantities, data) =>
    parseCpt(
      ["#ZID= 31000, 1", "#COLUMNVOID= 1, -99", ...quantities.map(column)],
      data,
    ).rows;

  test("is the length, corrected for inclination", () => {
    // tan²(30°) + tan²(30°) = 2/3, so cos = sqrt(3/5)
    for (const components of [
      [9, 10],
      [21, 22],
    ]) {
      near(
        rows([1, ...components], ["0 30 -30", "10 30 -30"])[1].depth,
        10 * Math.sqrt(3 / 5),
      );
    }
    near(rows([1, 8], ["0 60", "10 60"])[1].depth, 5);
    // One component is not enough
    assert.equal(rows([1, 9], ["0 30", "10 30"])[1].depth, 10);
  });

  test("a column with the depth goes first", () => {
    const [, row] = rows([1, 11, 8], ["0 0 60", "10 9 60"]);
    assert.deepEqual(
      [row.penetrationLength, row.depth, row.elevation],
      [10, 9, -8],
    );
  });

  test("a void length does not shift the depth of later rows", () => {
    for (const quantities of [
      [1, 9, 10],
      [1, 8, 2],
      [1, 2, 3],
      [11, 2, 3],
    ]) {
      const result = rows(quantities, [
        "10 0 0",
        "11 0 0",
        "-99 0 0",
        "13 0 0",
      ]);
      assert.deepEqual(
        result.map((r) => r.depth),
        [10, 11, null, 13],
      );
      assert.deepEqual(
        result.map((r) => r.elevation),
        [-9, -10, null, -12],
      );
    }
  });

  test("negative lengths and depths are made positive", () => {
    assert.deepEqual(
      rows([1], ["-1", "-2"]).map((r) => r.depth),
      [1, 2],
    );
    assert.deepEqual(
      rows([11], ["-1", "-2"]).map((r) => r.depth),
      [1, 2],
    );
  });

  test("negative lengths give a warning", () => {
    const [{ column, line, count }, ...others] = ofType(
      parseCpt([LENGTH, CONE], ["0 1", "-1 -2", "-2 1"]),
      "negativeLength",
    );
    assert.deepEqual([column, line, count, others.length], [1, 7, 2, 0]);
  });

  test("the pre-excavated depth does not change it", () => {
    const cpt = parseCpt(
      ["#MEASUREMENTVAR= 13, 1.5, m, voorgeboord", LENGTH, CONE],
      ["1 2", "2 2"],
    );
    assert.equal(cpt.measurements.preExcavatedDepth.value, 1.5);
    assert.deepEqual(
      cpt.rows.map((row) => row.depth),
      [1, 2],
    );
  });
});

describe("compulsory items", () => {
  test("missing ones give warnings", () => {
    const cpt = parseCpt([LENGTH]);
    const headers = ofType(cpt, "missingRequiredItem").map((w) => w.header);
    for (const header of [
      "COMPANYID",
      "FILEDATE",
      "FILEOWNER",
      "PROJECTID",
      "TESTID",
      "XYID",
      "ZID",
      "LASTSCAN",
    ]) {
      assert.ok(headers.includes(header), header);
    }
    assert.deepEqual(missingIds(cpt), [9]);
    assert.deepEqual(
      ofType(cpt, "missingRequiredColumn").map((w) => w.quantity),
      [2],
    );
  });

  test("inclination in X and Y direction needs text 44", () => {
    const x = "#COLUMNINFO= 3, degrees, X, 21";
    const text9 = "#MEASUREMENTTEXT= 9, maaiveld, niveau";
    const text44 = "#MEASUREMENTTEXT= 44, evenwijdig aan damwand, X-as";
    assert.deepEqual(missingIds(parseCpt([LENGTH, CONE, text9])), []);
    assert.deepEqual(missingIds(parseCpt([LENGTH, CONE, text9, x])), [44]);
    assert.deepEqual(
      missingIds(parseCpt([LENGTH, CONE, text9, x, text44])),
      [],
    );
  });
});

describe("Dutch and Belgian additions", () => {
  const var130 = "#MEASUREMENTVAR= 130, 10, -, x";
  const belgium = "#XYID= 32000, 122922, 191683";
  const bro = "#MEASUREMENTTEXT= 101, x, y";

  test("variable 130 is Belgian, unless another field is Dutch", () => {
    const belgian = parseCpt([belgium, var130, "#MEASUREMENTTEXT= 135, x, y"]);
    assert.equal(belgian.dialect, "belgian");
    assert.equal(belgian.measurements.penetration.value, 10);
    assert.equal(belgian.texts.coneCalibrationDate.value, "x");
    assert.equal(parseCpt([belgium, var130]).dialect, "belgian");
    assert.equal(parseCpt(["#ZID= 32001, 4.8", var130]).dialect, "belgian");

    for (const other of [
      bro,
      "#MEASUREMENTVAR= 1000, 35.7, mm, x",
      "#MEASUREMENTTEXT= 1101, ja, x",
    ]) {
      const dutch = parseCpt([var130, other]);
      assert.equal(dutch.dialect, "dutch");
      assert.equal(dutch.measurements.coneDiameterBefore.value, 10);
    }
  });

  test("DOV numbers only count in a file in Belgium", () => {
    // As in a Dutch file that uses text 130 for the cone area
    const cpt = parseCpt([
      "#ZID= 31000, -0.63",
      "#MEASUREMENTTEXT= 130, 15, conusopp",
    ]);
    assert.equal(cpt.dialect, "standard");
    assert.deepEqual(cpt.texts, {});
    assert.deepEqual(cpt.userDefined, [
      { id: 130, value: "15", comment: "conusopp" },
    ]);
  });

  test("a file without them is standard", () => {
    assert.equal(
      parseCpt(["#MEASUREMENTTEXT= 9, maaiveld"]).dialect,
      "standard",
    );
  });

  test("every item in the tables is read, BRO, VOTB and klasse 1 in one file too", () => {
    for (const dialects of [
      ["standard", "bro", "votb", "klasse1"],
      ["standard", "dov"],
    ]) {
      const isUsed = ({ dialect }) => dialects.includes(dialect);
      const measurements = CPT_MEASUREMENTS.filter(isUsed);
      const texts = CPT_TEXTS.filter(isUsed);
      const cpt = parseCpt([
        ...(dialects.includes("dov") ? [belgium] : []),
        ...measurements.map(({ id }) => `#MEASUREMENTVAR= ${id}, ${id}, m, x`),
        ...texts.map(({ id }) => `#MEASUREMENTTEXT= ${id}, waarde ${id}, x`),
      ]);
      // This also fails when two items have the same key
      assert.equal(Object.keys(cpt.measurements).length, measurements.length);
      assert.equal(Object.keys(cpt.texts).length, texts.length);
      for (const { id, key } of measurements) {
        assert.equal(cpt.measurements[key].value, id);
      }
      for (const { id, key } of texts) {
        assert.equal(cpt.texts[key].value, `waarde ${id}`);
      }
      assert.deepEqual(cpt.userDefined, []);
    }
  });
});

describe("DISS", () => {
  // The spec's minimal file (section 4.1), abridged
  const headers = [
    "#PARENT= 14.gef, 10.08, m, penetration length, 1",
    "#COLUMNINFO= 1, s, time, 21",
    "#COLUMNINFO= 2, MPa, Pore pressure u2, 6",
    "#COLUMNINFO= 3, MPa, Cone resistance, 2",
  ];
  const data = ["0 0.1 5.0", "1 0.2 4.0"];
  const missingColumns = (file) =>
    ofType(file, "missingRequiredColumn").map((w) => w.quantity);

  test("example_diss.gef", () => {
    const diss = parseFixture("example_diss.gef");
    assert.equal(diss.type, "DISS");
    assert.equal(diss.rows.length, 603);
    assert.deepEqual(
      [diss.rows[0].elapsedTime, diss.rows[0].coneResistance],
      [0, 36.721],
    );
    assert.equal(diss.parent.reference, "CPT000000036524A.gef");
    assert.deepEqual([diss.testId, diss.projectId], ["CPT000000036524", "BRO"]);
    assert.equal(diss.elevation.height, 6.06);
  });

  test("quantity 21 is time, not an inclination", () => {
    const diss = parseDiss(headers, data);
    assert.deepEqual(
      diss.rows.map((row) => row.elapsedTime),
      [0, 1],
    );
    assert.deepEqual(missingColumns(diss), []);
    assert.deepEqual(
      [diss.parent.value, diss.parent.quantityNumber],
      [10.08, 1],
    );
  });

  test("with both, 21 is the time and 12 keeps its own name", () => {
    const diss = parseDiss(
      ["#COLUMNINFO= 1, s, a, 12", "#COLUMNINFO= 2, s, b, 21"],
      ["1 2"],
    );
    assert.deepEqual([diss.rows[0].elapsedTime, diss.rows[0].column1], [2, 1]);
  });

  test("missing columns and compulsory items give warnings", () => {
    const diss = parseDiss([LENGTH], ["1"]);
    assert.deepEqual(missingColumns(diss), [21, 2, 6]);
    assert.equal(missingIds(diss, "PARENT").length, 1);
    assert.deepEqual(missingIds(diss), [4, 5, 6, 9]);
    assert.deepEqual(missingIds(diss, "MEASUREMENTVAR"), [1, 3, 12, 13]);
  });
});
