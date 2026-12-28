import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { parseGefFile } from "../dist/index.js";
import {
  missingIds,
  ofType,
  parseBore,
  parseFixture,
  readText,
  withLines,
} from "./helpers.js";

const content = readText("example_bore.gef");
const withLayers = (...layers) =>
  parseGefFile(
    `${content.slice(0, content.indexOf("#EOH"))}#EOH=\n${layers.join("\n")}\n`,
  );

describe("BORE (example_bore.gef)", () => {
  const bore = parseFixture("example_bore.gef");

  test("header", () => {
    assert.equal(bore.type, "BORE");
    assert.equal(bore.company.name, "GeoDelft");
    assert.equal(bore.testId, "BORING 'V.1'");
    assert.equal(bore.texts.fixedHorizontalLevel.value, "maaiveld");
    assert.equal(bore.measurements.finalDepth.value, 8.6);
  });

  test("layers", () => {
    assert.equal(bore.layers.length, 13);
    const [first] = bore.layers;
    assert.deepEqual([first.depthTop, first.depthBottom], [0, 0.55]);
    assert.deepEqual(first.codes, ["BST1", "NA"]);
    assert.equal(first.soil.main, "K");
    assert.ok(first.soilCode.startsWith("Ks2h1"));
    assert.ok(first.soilText.startsWith("Klei, matig siltig, zwak humeus"));
    assert.ok(bore.layers[2].remark.includes("Veen"));
    const last = bore.layers.at(-1);
    assert.deepEqual([last.depthTop, last.depthBottom], [7.77, 8.6]);
    assert.ok(last.soilText.includes("met kleilagen"));
    assert.equal(last.remark, undefined);
  });

  test("drilling sections", () => {
    assert.deepEqual(bore.drilling, [
      {
        depthBottom: 3.45,
        diameter: 300,
        method: { value: "AVH", text: "Holle avegaarboring" },
      },
      {
        depthBottom: 8.6,
        diameter: 250,
        method: { value: "PUL", text: "Pulsboring" },
      },
    ]);
    const parse = (...lines) => parseBore(lines).drilling;
    assert.deepEqual(
      parse("#MEASUREMENTTEXT= 31, pul, methode, 0 tot 5 m")[0].method.value,
      "PUL",
    );
    assert.deepEqual(parse("#MEASUREMENTTEXT= 31, -, methode"), []);
    assert.deepEqual(parse("#MEASUREMENTVAR= 50, 80, mm, tiende"), [
      { depthBottom: undefined, diameter: 80, method: undefined },
    ]);
  });

  test("specimens", () => {
    assert.equal(bore.specimens.length, 3);
    const [first] = bore.specimens;
    assert.deepEqual(
      [first.number, first.depthTop, first.depthBottom, first.code, first.date],
      [1, 0.81, 0.98, "K9", "2001-11-14"],
    );
    assert.deepEqual(first.sampler, {
      value: "OMS",
      text: "Open monstersteekapparaat",
    });
    const { specimenRemarks, specimens } = withLines(
      "example_bore.gef",
      "#SPECIMENTEXT= 1, nat, vies, opmerking",
      "#SPECIMENTEXT= 14, G, geroerd, of niet",
    );
    assert.deepEqual(specimenRemarks, ["nat, vies"]);
    assert.equal(specimens[0].disturbance.value, "G");
  });

  test("child files", () => {
    const { children } = withLines(
      "example_bore.gef",
      "#CHILD= 1, sapro1.gef, 1.25, m, plaats monster, 1",
    );
    assert.equal(children[0].reference, "sapro1.gef");
    assert.equal(children[0].value, 1.25);
  });
});

describe("layers", () => {
  const layer = (texts) => withLayers(`0.55;1.98;0.0;70;${texts};!`).layers[0];

  test("a remark is kept out of the codes, whatever its length", () => {
    const { remark, soilText, codes, details } = layer(
      "'Ks3';'NA';'schelpjes'",
    );
    assert.equal(remark, "schelpjes");
    assert.ok(!soilText.includes("schelpjes"));
    assert.deepEqual(codes, ["NA"]);
    assert.equal(details.formations[0].code, "NA");
  });

  test("the codes as in the file, in their order", () => {
    assert.deepEqual(layer("'Zs1 GCZ';'DO TBR GE';'GR M250-800, NA'").codes, [
      "DO",
      "TBR",
      "GE",
      "GR",
      "M250-800",
      "NA",
    ]);
    assert.deepEqual(layer("'Zs3'").codes, []);
  });

  test("the line of each layer, also after one that is left out", () => {
    const { layers, raw } = withLayers(
      "0.0;0.5;0.0;60;'Ks3';!",
      "1.0;0.8;0.0;60;'Ks3';!",
      "1.0;1.5;0.0;60;'Zs1';!",
    );
    assert.equal(layers.length, 2);
    assert.equal(layers[1].line, layers[0].line + 2);
    const record = raw.records.find(({ line }) => line === layers[1].line);
    assert.equal(record.texts[0], "Zs1");
  });

  test("an empty code field, Munsell colour and unknown codes", () => {
    assert.equal(
      layer("'Zs3';'';'Ondergrens geleidelijk'").remark,
      "Ondergrens geleidelijk",
    );
    for (const codes of ["10YR5/6", "DEZ, TW", "XYZ", "GR XYZ"]) {
      assert.equal(layer(`'Zs3';'${codes}'`).remark, undefined);
    }
  });

  test("an empty soil code does not take the next field", () => {
    const { soilCode, remark } = layer("'';'NA';'puin'");
    assert.deepEqual([soilCode, remark], ["", "puin"]);
  });

  test("several code fields and a remark right after the soil code (DINO)", () => {
    const { layers } = parseFixture("B61F3158.gef");
    assert.equal(layers.length, 4);
    assert.equal(layers[1].remark, "grijze klei");
    assert.equal(layers[3].remark, "laagje blauwzwarte vuursteen");
    assert.equal(layers[3].details.colors[0].text, "licht grijs");
  });

  test("an empty numeric field keeps its column", () => {
    const [{ sandMedian, siltPercent, soilCode }] = withLayers(
      "0.55;1.98;;70;'Ks3';!",
    ).layers;
    assert.deepEqual([sandMedian, siltPercent, soilCode], [null, 70, "Ks3"]);
  });

  test("a layer without a depth, or upside down, is left out with a warning", () => {
    const file = withLayers(
      "0;0.55;0;60;'Ks2';!",
      ";1.98;0;70;'Ks3';!",
      "2;1;0;60;'Ks2';!",
    );
    assert.equal(file.layers.length, 1);
    assert.deepEqual(
      ofType(file, "invalidLayer").map((w) => [
        w.count,
        w.depthTop,
        w.depthBottom,
      ]),
      [[2, null, 1.98]],
    );
  });

  test("columns that a borehole file adds are kept", () => {
    // Example of GEF-BORE-Report, par. 2.4.2
    const bore = parseBore(
      [
        "#COLUMNINFO = 1, m, Bovendiepte, 1",
        "#COLUMNINFO = 2, m, Diepte onderkant, 2",
        "#COLUMNINFO = 3, -, Benzinegetal, 1000",
        "#COLUMNSEPARATOR= ;",
        "#RECORDSEPARATOR= !",
      ],
      ["0.0;1.05;3;'Ks2';!", "1.05;2.48;;'Ks3';!"],
    );
    const column = { name: "Benzinegetal", unit: "-", quantity: 1000 };
    assert.deepEqual(
      bore.layers.map((l) => l.userDefined),
      [[{ ...column, value: 3 }], [{ ...column, value: null }]],
    );
    assert.equal(bore.layers[0].soilCode, "Ks2");
  });

  test("without the quantities of the depths there are no layers", () => {
    const bore = parseBore(
      ["#COLUMNINFO= 1, m, bovenkant", "#COLUMNINFO= 2, m, onderkant"],
      ["1;2;'Zs1';!"],
    );
    assert.deepEqual(bore.layers, []);
    assert.deepEqual(
      ofType(bore, "missingRequiredColumn").map((w) => w.quantity),
      [1, 2],
    );
  });
});

describe("specimens", () => {
  test("beyond the declared number are kept", () => {
    const numbers = (...lines) =>
      parseBore(lines).specimens.map((s) => s.number);
    const first = "#SPECIMENVAR= 11, 1, m, top";
    const third = "#SPECIMENTEXT= 25, T4, code";
    const last = "#SPECIMENTEXT= 1410, D, methode";
    assert.deepEqual(
      numbers("#SPECIMENVAR= 1, 1, -, aantal", first, third),
      [1, 3],
    );
    assert.deepEqual(numbers(first, last), [1, 200]);
    assert.deepEqual(numbers("#SPECIMENVAR= 1, 2, -, aantal", first), [1, 2]);
    assert.deepEqual(
      numbers("#SPECIMENTEXT= 1, folie, opm", "#SPECIMENVAR= 18, -, m, top"),
      [],
    );
    assert.equal(numbers("#SPECIMENVAR= 1, 1e9, -, aantal").length, 200);
  });

  test("without a depth it is undefined, not 0", () => {
    const bore = parseBore([
      "#SPECIMENVAR= 11, 0, m, top",
      "#SPECIMENVAR= 12, 0.5, m, onder",
      "#SPECIMENVAR= 19, 1.5, m, onder",
    ]);
    assert.deepEqual(
      bore.specimens.map((s) => [s.depthTop, s.depthBottom]),
      [
        [0, 0.5],
        [undefined, 1.5],
      ],
    );
    const [{ specimen, missing }] = ofType(bore, "missingSpecimenDepth");
    assert.deepEqual([specimen, missing], [2, ["depthTop"]]);
  });
});

test("NEN 5104 makes more texts compulsory", () => {
  const ids = (code) => missingIds(parseBore([`#MEASUREMENTCODE= ${code}`]));
  assert.deepEqual(ids("NEN5104, 1, 0, 0"), [3, 5, 6, 13, 16, 31]);
  assert.deepEqual(ids("Onbekend"), []);
});
