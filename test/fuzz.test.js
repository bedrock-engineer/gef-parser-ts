import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import * as fc from "fast-check";
import { GefError, parseGefFile } from "../dist/index.js";
import { readText } from "./helpers.js";

// Damage real files at random, and check what must hold whatever the damage.
// On a failure fast-check looks for the smallest damage that still fails, and
// prints the seed to repeat it with.

/** The first records are enough, and keep this fast */
function shorten(text) {
  const lines = text.split(/\r?\n/);
  const end = lines.findIndex((line) => line.startsWith("#EOH"));
  return { header: lines.slice(0, end), data: lines.slice(end + 1, end + 9) };
}
const FILES = [
  "example_cpt.gef",
  "example_bore.gef",
  "example_diss.gef",
  "B61F3158.gef",
].map((name) => shorten(readText(name)));
const toText = ({ header, data }) =>
  [...header, "#EOH=", ...data, ""].join("\n");
const dataOf = (file) => file.rows ?? file.layers;

const anyFile = fc.constantFrom(...FILES);
// Mostly characters that mean something in GEF
const junk = fc.string({
  unit: fc.oneof(
    fc.constantFrom(..."#=,;!-.0123456789 '\\eE"),
    fc.string({ minLength: 1, maxLength: 1 }),
  ),
  maxLength: 12,
});
const lineJunk = junk.map((text) => text.replace(/[\r\n]/g, " "));

/** Every number in the result, with where it is */
function* numbersIn(value, path = "") {
  if (typeof value === "number") {
    yield [path, value];
  } else if (value !== null && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      yield* numbersIn(item, `${path}.${key}`);
    }
  }
}

describe("fuzz", () => {
  test("damage never crashes the parser, and never gives NaN or Infinity", async () => {
    const damage = fc.record({
      at: fc.nat(),
      remove: fc.nat({ max: 30 }),
      insert: junk,
    });
    await fc.assert(
      fc.property(
        anyFile,
        fc.array(damage, { minLength: 1, maxLength: 4 }),
        (file, damages) => {
          let text = toText(file);
          for (const { at, remove, insert } of damages) {
            const index = at % text.length;
            text = text.slice(0, index) + insert + text.slice(index + remove);
          }
          let result;
          try {
            result = parseGefFile(text);
          } catch (error) {
            // The damage can change the report type
            assert.ok(error instanceof GefError, error);
            return;
          }
          for (const [path, number] of numbersIn(result)) {
            assert.ok(Number.isFinite(number), `${path} is ${number}`);
          }
        },
      ),
      { numRuns: 2000 },
    );
  });

  test("any text or bytes give a result or a GefError", async () => {
    const parse = (input) => {
      try {
        parseGefFile(input);
      } catch (error) {
        assert.ok(error instanceof GefError, error);
      }
    };
    await fc.assert(
      fc.property(junk, fc.uint8Array(), (text, bytes) => {
        parse(text);
        parse(`#${text}`);
        parse(bytes);
      }),
    );
  });

  test("a damaged line that says nothing about the data leaves the data alone", async () => {
    // The height is part of each row, and these say how to read the data
    const matters =
      /^#\s*(COLUMN|RECORDSEP|DATAFORMAT|REPORTCODE|PROCEDURECODE|ZID)/i;
    // Such a line could turn into another one, so its name stays
    await fc.assert(
      fc.property(anyFile, fc.nat(), lineJunk, (file, at, value) => {
        const candidates = file.header.filter(
          (line) => !matters.test(line) && line.includes("="),
        );
        const line = candidates[at % candidates.length];
        const damaged = `${line.slice(0, line.indexOf("=") + 1)} ${value}`;
        const before = parseGefFile(toText(file));
        const after = parseGefFile(
          toText({
            ...file,
            header: file.header.map((l) => (l === line ? damaged : l)),
          }),
        );
        assert.deepEqual(dataOf(after), dataOf(before));
      }),
      { numRuns: 500 },
    );
  });

  test("a line that can't be read is only left out, and gives a warning", async () => {
    const { header } = FILES[0];
    await fc.assert(
      fc.property(
        anyFile,
        fc.nat({ max: header.length }),
        fc.constantFrom(
          "FILEDATE= 2024",
          "#MEASUREMENTVAR= x, 1",
          "#CHILD= 0, a",
          "#",
          "tekst",
        ),
        (file, at, line) => {
          const index = at % file.header.length;
          const result = (lines) => {
            // Line numbers move down one with the inserted line
            const { raw, warnings, layers, ...rest } = parseGefFile(
              toText({ ...file, header: lines }),
            );
            return {
              rest,
              layers: layers?.map(({ line: _, ...layer }) => layer),
              count: warnings.filter((w) => w.type === "invalidHeader").length,
            };
          };
          const before = result(file.header);
          const after = result(file.header.toSpliced(index, 0, line));
          assert.deepEqual(after.rest, before.rest);
          assert.deepEqual(after.layers, before.layers);
          assert.equal(after.count, before.count + 1);
        },
      ),
      { numRuns: 200 },
    );
  });

  test("a value that can't be read only changes its own row", async () => {
    const { header, data } = FILES[0];
    const before = parseGefFile(toText({ header, data })).rows;
    await fc.assert(
      fc.property(fc.nat({ max: data.length - 1 }), fc.nat(), (record, at) => {
        // This file has ":" between values, and "!" after the last one
        const fields = data[record].split(":");
        fields[at % (fields.length - 1)] = "x";
        const damaged = data.with(record, fields.join(":"));
        const after = parseGefFile(toText({ header, data: damaged })).rows;
        assert.equal(after.length, before.length);
        after.forEach((row, i) => {
          if (i !== record) {
            assert.deepEqual(row, before[i]);
          }
        });
      }),
    );
  });
});
