import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import * as spec from "../dist/spec.js";
import { decodeBoreLayer } from "../dist/soil/decode.js";
import * as boreCodes from "../dist/soil/codes.js";
import * as dinoCodes from "../dist/soil/dino-codes.js";

const {
  parseSoilCode,
  parseSoilDescription,
  decodeBoreCode,
  describeSoilCode,
  NEN5104_SOIL_CODES,
} = spec;

describe("soil description parsing (parseSoilDescription)", () => {
  test("returns the structure directly, lithology is the derived code", () => {
    const soil = parseSoilDescription("klei zwak siltig, sterk humeus");
    assert.equal(soil.lithology, "Ks1h3");
    assert.equal(soil.main, "K");
    assert.deepEqual(soil.admixtures, [
      { letter: "s", grade: 1 },
      { letter: "h", grade: 3 },
    ]);
  });

  test("a description that already is a code parses as that code", () => {
    const soil = parseSoilDescription("Kz2");
    assert.equal(soil.lithology, "Kz2");
    assert.deepEqual(soil.admixtures, [{ letter: "z", grade: 2 }]);
  });
});

describe("soil code from description (parseSoilDescription)", () => {
  test("main soil with graded admixture", () => {
    assert.equal(parseSoilDescription("klei sterk humeus").lithology, "Kh3");
    assert.equal(parseSoilDescription("leem zwak zandig").lithology, "Lz1");
  });

  test("adjectives do not hijack the main soil", () => {
    // "kleiig" must not match as main soil "klei"
    assert.equal(parseSoilDescription("Zand, zwak kleiig").lithology, "Zk1");
    assert.equal(parseSoilDescription("veen zwak zandig").lithology, "Vz1");
  });

  test("multiple admixtures accumulate in source order", () => {
    assert.equal(
      parseSoilDescription("zand, uiterst grindig, zwak humeus").lithology,
      "Zg4h1",
    );
  });

  test("ungraded adjective becomes an ungraded letter", () => {
    assert.equal(parseSoilDescription("klei zandig").lithology, "Kz");
    assert.equal(parseSoilDescription("veen mineraalarm").lithology, "Vm");
  });

  test("non-standard synonyms map to standard letters", () => {
    assert.equal(parseSoilDescription("zand zwak lemig").lithology, "Zs1");
    assert.equal(parseSoilDescription("klei matig venig").lithology, "Kh2");
  });

  test("inflected adjective-first phrasing is recognised", () => {
    assert.equal(parseSoilDescription("sterk zandige klei").lithology, "Kz3");
    assert.equal(parseSoilDescription("humeuze klei").lithology, "Kh");
    assert.equal(parseSoilDescription("zwak siltige leem").lithology, "L");
  });

  test("adjectives restating the main soil are skipped", () => {
    assert.equal(parseSoilDescription("leem zwak lemig").lithology, "L");
    assert.equal(parseSoilDescription("veen sterk humeus").lithology, "V");
  });

  test("a description that already is a code passes through", () => {
    assert.equal(parseSoilDescription("Kz2").lithology, "Kz2");
    assert.equal(parseSoilDescription("NBE").lithology, "NBE");
  });

  test("unrecognised text falls back to NBE", () => {
    assert.equal(parseSoilDescription("puin").lithology, "NBE");
  });
});

describe("soil code grammar (parseSoilCode)", () => {
  test("composite code: main soil + graded admixtures", () => {
    const parsed = parseSoilCode("Ks1h3");
    assert.equal(parsed.main, "K");
    assert.deepEqual(parsed.admixtures, [
      { letter: "s", grade: 1 },
      { letter: "h", grade: 3 },
    ]);
    assert.deepEqual(parsed.qualifiers, []);
  });

  test("trailing qualifier is split off the lithology", () => {
    const parsed = parseSoilCode("Zs1 GCZ");
    assert.equal(parsed.lithology, "Zs1");
    assert.equal(parsed.main, "Z");
    assert.deepEqual(parsed.qualifiers, ["GCZ"]);
  });

  test("ungraded admixture has undefined grade", () => {
    const parsed = parseSoilCode("Vm");
    assert.equal(parsed.main, "V");
    assert.deepEqual(parsed.admixtures, [{ letter: "m", grade: undefined }]);
  });

  test("special codes (uppercase second letter) are not decomposed", () => {
    assert.equal(parseSoilCode("NBE").main, "");
    assert.equal(parseSoilCode("GM").main, ""); // grind letter, but "geen monster"
  });
});

describe("soil code decoding (decodeBoreCode)", () => {
  test("a word that starts like a soil code is not one", () => {
    for (const word of ["Verweerd", "Zeer", "Kalk", "Laag", "Ks5", "Ks1x"]) {
      assert.equal(parseSoilCode(word).main, "", word);
      assert.deepEqual(parseSoilCode(word).admixtures, [], word);
      assert.equal(decodeBoreCode(word), word);
    }
    const { soil, soilText, details } = decodeBoreLayer(["Verweerd", "GR"]);
    assert.equal(soil.main, "");
    assert.equal(soilText, "Verweerd, grijs");
    assert.deepEqual(details.unknown, ["Verweerd"]);
    // Not in NEN 5104, but in use
    assert.equal(parseSoilCode("Z3").main, "Z");
  });

  test("whole-token dictionary hit", () => {
    assert.equal(decodeBoreCode("Ks1"), "Klei, zwak siltig");
    assert.equal(decodeBoreCode("Vm"), "Veen, mineraalarm");
    assert.equal(decodeBoreCode("NBE"), "niet benoemd");
  });

  test("composite code is composed from its parts", () => {
    assert.equal(decodeBoreCode("Ks1h3"), "Klei, zwak siltig, sterk humeus");
    assert.equal(decodeBoreCode("Ks2h1"), "Klei, matig siltig, zwak humeus");
  });

  test("trailing qualifier is appended", () => {
    assert.equal(
      decodeBoreCode("Zs1 GCZ"),
      "Zand, zwak siltig, glauconietzand",
    );
  });

  test("unrecognized code is returned unchanged", () => {
    assert.equal(decodeBoreCode("QQ"), "QQ");
  });

  test('veen grade 3 composes as "matig" per Tabel 2.15', () => {
    assert.equal(decodeBoreCode("Vk3"), "Veen, matig kleiig");
    assert.equal(decodeBoreCode("Vk3h2"), "Veen, matig kleiig, matig humeus");
    assert.equal(decodeBoreCode("Vz3g1"), "Veen, matig zandig, zwak grindig");
  });

  test("describeSoilCode renders an already-parsed code identically", () => {
    assert.equal(
      describeSoilCode(parseSoilCode("Zs1 GCZ")),
      decodeBoreCode("Zs1 GCZ"),
    );
  });

  test("stratigraphic unit qualifier is decoded", () => {
    assert.equal(
      decodeBoreCode("Zs1 BX"),
      "Zand, zwak siltig, Formatie van Boxtel",
    );
    assert.equal(decodeBoreCode("Ks1 EE"), "Klei, zwak siltig, Eem Formatie");
  });

  test("colour qualifiers win the BR/GE/DO collision with stratigraphy", () => {
    assert.equal(decodeBoreCode("Ks1 GE"), "Klei, zwak siltig, geel");
    assert.equal(decodeBoreCode("Zs1 BR"), "Zand, zwak siltig, bruin");
    assert.equal(decodeBoreCode("Vm DO GN"), "Veen, mineraalarm, donker groen");
  });

  test("a lone non-soil dictionary code still decodes", () => {
    assert.equal(decodeBoreCode("STZL"), "met zandlagen");
    assert.equal(decodeBoreCode("GE"), "geel");
    assert.equal(decodeBoreCode("NA"), "Formatie van Naaldwijk");
  });
});

describe("Tabel 2.15 text matches the composed grammar", () => {
  // Appending a toevoeging forces the compose path (the bare code hits the
  // whole-token lookup), so this catches any drift between the verbatim spec
  // table and the vocabulary-based composition.
  for (const [code, text] of Object.entries(NEN5104_SOIL_CODES)) {
    if (parseSoilCode(code).main === "") continue; // GM, NBE, g1..h3
    test(`${code}h2 composes to "${text}, matig humeus"`, () => {
      assert.equal(decodeBoreCode(`${code}h2`), `${text}, matig humeus`);
    });
  }
});

describe("colour codes form one colour (par. 2.3.2.2-2.3.2.4)", () => {
  for (const [code, text] of [
    ["Ks3 DO TBR GE", "Klei, sterk siltig, donker bruin-geel"],
    ["Ks3 TBR GE", "Klei, sterk siltig, bruin-geel"],
    ["Ks3 LI GR", "Klei, sterk siltig, licht grijs"],
    [
      "Zs1 STKL TBR GR GC2",
      "Zand, zwak siltig, met kleilagen, bruin-grijs, weinig glauconiet",
    ],
    ["Zs1 GR BR", "Zand, zwak siltig, grijs, bruin"],
    ["TBR GR", "bruin-grijs"],
  ]) {
    test(`${code} -> ${text}`, () => assert.equal(decodeBoreCode(code), text));
  }
});

describe("structured layer decoding (decodeBoreLayer)", () => {
  test("codes are grouped by characteristic", () => {
    const layer = decodeBoreLayer(["Zs1 GCZ", "STKL DO TBR GR KR", "nat zand"]);
    assert.deepEqual(layer.details, {
      colors: [
        {
          intensity: "DO",
          secondary: "TBR",
          main: "GR",
          text: "donker bruin-grijs",
        },
      ],
      soil: [{ code: "GCZ", text: "glauconietzand" }],
      layering: [{ code: "STKL", text: "met kleilagen" }],
      formations: [{ code: "KR", text: "Formatie van Kreftenheye" }],
      unknown: [],
    });
    assert.equal(layer.remark, "nat zand");
  });

  test("a characteristic can have several codes", () => {
    const { details } = decodeBoreLayer(["Gz2", "FN5 MG2"]);
    assert.deepEqual(
      details.gravelFraction.map((c) => c.code),
      ["FN5", "MG2"],
    );
  });

  test("unknown codes are listed and stay in the text", () => {
    const layer = decodeBoreLayer(["Ks2h1 SLB", "BST1"]);
    assert.deepEqual(layer.details.unknown, ["SLB"]);
    assert.equal(
      layer.soilText,
      "Klei, matig siltig, zwak humeus, SLB, spoor baksteen",
    );
  });

  test("separate colours and Munsell notation", () => {
    const { details } = decodeBoreLayer(["Ks1", "GR LI BR 10YR5/6"]);
    assert.deepEqual(
      details.colors.map((c) => c.text),
      ["grijs", "licht bruin", "10YR5/6"],
    );
    assert.equal(details.colors[2].munsell, "10YR5/6");
  });

  test("the spec wins over our added formations", () => {
    assert.equal(decodeBoreCode("Zs1 BE"), "Zand, zwak siltig, beton");
  });

  test("sand median classes as DINO writes them", () => {
    const layer = decodeBoreLayer(["Zg1", "GR", "ZMGO", "GG2", "M250-800"]);
    assert.equal(
      layer.soilText,
      "Zand, zwak grindig, grijs, matig grof (O), weinig zeer grof grind",
    );
    assert.deepEqual(layer.details.sandMedianClass, [
      { code: "ZMGO", text: "matig grof (O)" },
    ]);
    assert.deepEqual(layer.details.unknown, []);
    assert.equal(layer.remark, "M250-800");
  });

  test("DINO codes, with their quantity", () => {
    const layer = decodeBoreLayer([
      "Ks1",
      "PL1",
      "SLZ2",
      "DTR3 FECX",
      "BAG",
      "BSE",
    ]);
    assert.equal(
      layer.soilText,
      "Klei, zwak siltig, spoor plantenresten, weinig zandlagen, veel detritus, " +
        "ijzerconcreties, aan de basis grof, basis scherp",
    );
    assert.deepEqual(
      Object.keys(layer.details).filter(
        (key) => !["colors", "unknown"].includes(key),
      ),
      [
        "plantRemains",
        "sublayer",
        "admixture",
        "neoformation",
        "trend",
        "layerBoundary",
      ],
    );
    assert.equal(decodeBoreCode("NBE VUS"), "niet benoemd, vuursteen");
    // Only in uppercase
    assert.equal(decodeBoreCode("Lst"), "Lst");
  });

  test("members of a formation", () => {
    assert.deepEqual(decodeBoreLayer(["Zs1", "BECA"]).details.formations, [
      { code: "BECA", text: "Laagpakket van Caberg" },
    ]);
  });

  test("DINO codes only clash for PL and ST, where ours win, and WG among themselves", () => {
    const clashes = Object.values(dinoCodes)
      .flatMap((table) => Object.entries(table))
      .filter(
        ([code, text]) =>
          decodeBoreLayer(["Z", code]).soilText !== `zand, ${text}`,
      )
      .map(([code]) => code);
    assert.deepEqual(clashes.sort(), ["PL", "ST", "WG"]);
  });

  test("only four codes mean something else in another table", () => {
    const texts = {};
    for (const table of Object.values(boreCodes)) {
      if (typeof table !== "object" || "g" in table) continue; // not NEN5104_ADMIXTURES
      for (const [code, text] of Object.entries(table)) {
        (texts[code] ??= new Set()).add(text.toLowerCase());
      }
    }
    const ambiguous = Object.keys(texts).filter(
      (code) => /[A-Z]/.test(code) && texts[code].size > 1,
    );
    assert.deepEqual(ambiguous.sort(), ["BE", "BR", "DO", "GE"]);
  });

  test("empty layer", () => {
    const layer = decodeBoreLayer([]);
    assert.equal(layer.soilText, "");
    assert.equal(layer.remark, undefined);
  });
});

describe("unusual code fields", () => {
  test("code fields in lowercase or with an unusual code", () => {
    const lowercase = decodeBoreLayer(["Zs1", "gr"]);
    assert.equal(lowercase.soilText, "Zand, zwak siltig, grijs");
    assert.equal(lowercase.remark, undefined);
    const mixed = decodeBoreLayer(["Zs1", "GR SCH1 Ks1h5", "GR M250-800"]);
    assert.deepEqual(
      mixed.details.colors.map((c) => c.main),
      ["GR", "GR"],
    );
    assert.deepEqual(mixed.details.unknown, ["Ks1h5", "M250-800"]);
    assert.ok(mixed.details.shellContent);
    for (const remark of [
      "As",
      "STKL 20-30 cm",
      "nat zand",
      "Ondergrens scherp",
      "GR met puin",
    ]) {
      assert.equal(decodeBoreLayer(["Zs1", remark]).remark, remark);
    }
  });
});
