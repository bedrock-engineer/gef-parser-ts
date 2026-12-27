import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { strict as assert } from 'node:assert';
import { describe, test, before } from 'node:test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Import WASM init function
import initGefFileToMap from '../dist/wasm/gef_file_to_map.js';

// Import the parser
import { parseGefFile } from '../dist/index.js';
import * as boreCodes from '../dist/bore-codes.js';
import { decodeBoreLayer } from '../dist/gef-bore-decode.js';
import * as dinoCodes from '../dist/gef-bore-dino-codes.js';
import { parseSoilCode, parseSoilDescription, decodeBoreCode, describeSoilCode, getSoilCodeFromDescription, NEN5104_SOIL_CODES } from '../dist/bore-codes.js';

// Initialize WASM with the file buffer (for Node.js)
const wasmPath = join(__dirname, '../dist/wasm/gef_file_to_map_bg.wasm');
const wasmBuffer = readFileSync(wasmPath);
await initGefFileToMap({ module_or_path: wasmBuffer });

// Helper: parse a fixture file
async function parse(filename) {
  const content = readFileSync(join(__dirname, filename), 'utf-8');
  return parseGefFile(content, filename);
}

describe('CPT (example_cpt.gef)', async () => {
  const cpt = await parse('example_cpt.gef');

  test('fileType is CPT', () => {
    assert.equal(cpt.fileType, 'CPT');
  });

  test('has 586 data rows', () => {
    assert.equal(cpt.data.length, 586);
  });

  test('has 25 columns in columnInfo', () => {
    assert.equal(cpt.columnInfo.length, 25);
  });

  test('first row: sondeertrajectlengte is 0.3', () => {
    assert.equal(cpt.data[0]['sondeertrajectlengte'], 0.3);
  });

  test('first row: conusweerstand is 3.467', () => {
    assert.equal(cpt.data[0]['conusweerstand'], 3.467);
  });

  test('void values (-99999) are null', () => {
    assert.equal(cpt.data[0]['plaatselijke wrijving'], null);
    assert.equal(cpt.data[0]['wrijvingsgetal'], null);
  });

  test('company name is GeoDrillers', () => {
    assert.equal(cpt.processed.company?.name, 'GeoDrillers');
  });

  test('extension is dutch', () => {
    assert.equal(cpt.processed.extension, 'dutch');
  });

  test('location: coordinate system 31000', () => {
    assert.equal(cpt.processed.location?.coordinateSystem?.code, '31000');
    assert.equal(cpt.processed.location?.originalX, 155000.543);
    assert.equal(cpt.processed.location?.originalY, 463000.22);
    assert.equal(cpt.processed.location?.coordinateSystem?.epsg, 'EPSG:28992');
  });

  test('elevation: height system 31000, surface 2.01', () => {
    assert.equal(cpt.processed.elevation?.heightSystem?.code, '31000');
    assert.equal(cpt.processed.elevation?.surfaceElevation, 2.01);
  });

  test('processed.columns contains penetrationLength and measuredConeResistance', () => {
    assert.ok('penetrationLength' in cpt.processed.columns);
    assert.ok('measuredConeResistance' in cpt.processed.columns);
  });

  test('no missingRequiredColumn warnings', () => {
    const missing = cpt.warnings.filter(w => w.type === 'missingRequiredColumn');
    assert.equal(missing.length, 0);
  });

  test('pre-excavation layers are hydrated like borehole soils', () => {
    const layers = cpt.processed.preExcavationLayers;
    assert.equal(layers.length, 3);
    // "matig vast klei zwak siltig": "matig vast" is consistency, not admixture
    assert.equal(layers[0].soilCode, 'Ks1');
    assert.equal(layers[0].soil.main, 'K');
    assert.deepEqual(layers[0].soil.admixtures, [{ letter: 's', grade: 1 }]);
    assert.equal(layers[0].soilText, 'Klei, zwak siltig');
    assert.equal(layers[1].soilCode, 'Lz1');
    // "matig fijn" is a grain-size class, not an admixture grade
    assert.equal(layers[2].soilCode, 'Zs1');
  });
});

describe('ZID height system (example_cpt.gef variants)', async () => {
  const content = readFileSync(join(__dirname, 'example_cpt.gef'), 'utf-8');
  const withZid = (zid) =>
    parseGefFile(content.replace('#ZID= 31000, 2.010, 0.01', zid), 'zid.gef');

  test('NAP gets the NAP abbreviation and per-row elevation', async () => {
    const cpt = await withZid('#ZID= 31000, 2.010, 0.01');
    assert.equal(cpt.processed.elevation?.heightSystem?.abbreviation, 'NAP');
    assert.equal(typeof cpt.data[0].elevation, 'number');
  });

  test('both Belgian Ostend codes are labelled TAW', async () => {
    for (const code of ['32000', '32001']) {
      const cpt = await withZid(`#ZID= ${code}, 2.010`);
      assert.equal(cpt.processed.elevation?.heightSystem?.abbreviation, 'TAW');
    }
  });

  test('local reference system has no abbreviation', async () => {
    const cpt = await withZid('#ZID= 00000, 0.000');
    assert.equal(cpt.processed.elevation?.heightSystem?.code, '00000');
    assert.equal(cpt.processed.elevation?.heightSystem?.abbreviation, null);
    assert.equal(cpt.processed.elevation?.surfaceElevation, 0);
  });

  test('unknown code is not assumed to be NAP', async () => {
    const cpt = await withZid('#ZID= 12345, 2.010');
    assert.equal(cpt.processed.elevation?.heightSystem, null);
    assert.equal(cpt.processed.elevation?.surfaceElevation, 2.01);
    assert.ok(cpt.warnings.some((w) => w.type === 'unknownHeightSystem'));
  });

  test('missing height is not assumed to be 0 m', async () => {
    for (const zid of ['#ZID= 31000', '#ZID= 31000,']) {
      const cpt = await withZid(zid);
      assert.equal(cpt.processed.elevation?.heightSystem?.code, '31000');
      assert.equal(cpt.processed.elevation?.surfaceElevation, undefined);
      assert.equal(cpt.data[0].elevation, undefined);
      assert.ok(cpt.warnings.some((w) => w.type === 'zidWithoutHeight'));
    }
  });

  test('malformed ZID does not reject the file', async () => {
    for (const zid of ['#ZID= 31000, abc', '#ZID= 31000, 2.010, 0.01, 0']) {
      const cpt = await withZid(zid);
      assert.equal(cpt.processed.elevation?.heightSystem?.code, '31000');
    }
    const nonNumeric = await withZid('#ZID= 31000, abc');
    assert.equal(nonNumeric.processed.elevation?.surfaceElevation, undefined);
    assert.ok(nonNumeric.warnings.some((w) => w.type === 'zidWithoutHeight'));
  });

  test('local reference system carries its own reference level', async () => {
    const cpt = parseGefFile(
      content
        .replace('#ZID= 31000, 2.010, 0.01', '#ZID= 00000, 0.000')
        .replace('#ZID=', '#MEASUREMENTTEXT= 8, Site datum, +5.00m above MSL\n#ZID='),
      'zid.gef',
    );
    assert.equal(
      (await cpt).processed.elevation?.localReference,
      'Site datum, +5.00m above MSL',
    );
    const nap = await withZid('#ZID= 31000, 2.010');
    assert.equal(nap.processed.elevation?.localReference, undefined);
  });

  test('missing ZID gives no elevation', async () => {
    const cpt = await withZid('');
    assert.equal(cpt.processed.elevation, null);
    assert.ok(
      cpt.warnings.some((w) => w.type === 'missingHeader' && w.header === 'ZID'),
    );
  });
});

describe('XYID coordinate system (example_cpt.gef variants)', async () => {
  const content = readFileSync(join(__dirname, 'example_cpt.gef'), 'utf-8');
  const xyid = content.match(/#XYID=.*/)[0];
  const withXyid = (line) => parseGefFile(content.replace(xyid, line), 'xyid.gef');

  test('unknown code is not assumed to be RD', async () => {
    const cpt = await withXyid('#XYID= 99999, 155000.543, 463000.22');
    const location = cpt.processed.location;
    assert.equal(location?.coordinateSystem, null);
    assert.equal(location?.originalX, 155000.543);
    assert.ok(
      cpt.warnings.some(
        (w) => w.type === 'unknownCoordinateSystem' && w.coordinateCode === '99999',
      ),
    );
  });

  test('non-numeric coordinates do not reject the file', async () => {
    const cpt = await withXyid('#XYID= 31000, abc, 463000.22');
    assert.equal(cpt.processed.location, null);
    assert.ok(
      cpt.warnings.some((w) => w.type === 'missingHeader' && w.header === 'XYID'),
    );
  });

  test('extra values are ignored', async () => {
    const cpt = await withXyid('#XYID= 31000, 155000.543, 463000.22, 0.1, 0.1, 9');
    assert.equal(cpt.processed.location?.coordinateSystem?.code, '31000');
  });
});

describe('soil description parsing (parseSoilDescription)', () => {
  test('returns the structure directly, lithology is the derived code', () => {
    const soil = parseSoilDescription('klei zwak siltig, sterk humeus');
    assert.equal(soil.lithology, 'Ks1h3');
    assert.equal(soil.main, 'K');
    assert.deepEqual(soil.admixtures, [
      { letter: 's', grade: 1 },
      { letter: 'h', grade: 3 },
    ]);
  });

  test('a description that already is a code parses as that code', () => {
    const soil = parseSoilDescription('Kz2');
    assert.equal(soil.lithology, 'Kz2');
    assert.deepEqual(soil.admixtures, [{ letter: 'z', grade: 2 }]);
  });
});

describe('soil code from description (getSoilCodeFromDescription)', () => {
  test('main soil with graded admixture', () => {
    assert.equal(getSoilCodeFromDescription('klei sterk humeus'), 'Kh3');
    assert.equal(getSoilCodeFromDescription('leem zwak zandig'), 'Lz1');
  });

  test('adjectives do not hijack the main soil', () => {
    // "kleiig" must not match as main soil "klei"
    assert.equal(getSoilCodeFromDescription('Zand, zwak kleiig'), 'Zk1');
    assert.equal(getSoilCodeFromDescription('veen zwak zandig'), 'Vz1');
  });

  test('multiple admixtures accumulate in source order', () => {
    assert.equal(
      getSoilCodeFromDescription('zand, uiterst grindig, zwak humeus'),
      'Zg4h1',
    );
  });

  test('ungraded adjective becomes an ungraded letter', () => {
    assert.equal(getSoilCodeFromDescription('klei zandig'), 'Kz');
    assert.equal(getSoilCodeFromDescription('veen mineraalarm'), 'Vm');
  });

  test('non-standard synonyms map to standard letters', () => {
    assert.equal(getSoilCodeFromDescription('zand zwak lemig'), 'Zs1');
    assert.equal(getSoilCodeFromDescription('klei matig venig'), 'Kh2');
  });

  test('inflected adjective-first phrasing is recognised', () => {
    assert.equal(getSoilCodeFromDescription('sterk zandige klei'), 'Kz3');
    assert.equal(getSoilCodeFromDescription('humeuze klei'), 'Kh');
    assert.equal(getSoilCodeFromDescription('zwak siltige leem'), 'L');
  });

  test('adjectives restating the main soil are skipped', () => {
    assert.equal(getSoilCodeFromDescription('leem zwak lemig'), 'L');
    assert.equal(getSoilCodeFromDescription('veen sterk humeus'), 'V');
  });

  test('a description that already is a code passes through', () => {
    assert.equal(getSoilCodeFromDescription('Kz2'), 'Kz2');
    assert.equal(getSoilCodeFromDescription('NBE'), 'NBE');
  });

  test('unrecognised text falls back to NBE', () => {
    assert.equal(getSoilCodeFromDescription('puin'), 'NBE');
  });
});

describe('BORE (example_bore.gef)', async () => {
  const bore = await parse('example_bore.gef');

  test('fileType is BORE', () => {
    assert.equal(bore.fileType, 'BORE');
  });

  test('has 13 layers', () => {
    assert.equal(bore.layers.length, 13);
  });

  test('first layer: depthTop 0, depthBottom 0.55, soilCode starts with Ks2h1', () => {
    assert.equal(bore.layers[0].depthTop, 0);
    assert.equal(bore.layers[0].depthBottom, 0.55);
    assert.ok(bore.layers[0].soilCode.startsWith('Ks2h1'));
  });

  test('last layer: depthTop 7.77, depthBottom 8.6, soilCode contains Zs1', () => {
    const last = bore.layers[bore.layers.length - 1];
    assert.equal(last.depthTop, 7.77);
    assert.equal(last.depthBottom, 8.6);
    assert.ok(last.soilCode.includes('Zs1'));
  });

  test('layer 2 description contains "Veen"', () => {
    assert.ok(bore.layers[2].description?.includes('Veen'));
  });

  test('first layer is hydrated: soil structure from soilCode', () => {
    const soil = bore.layers[0].soil;
    assert.equal(soil.main, 'K');
    assert.deepEqual(soil.admixtures, [
      { letter: 's', grade: 2 },
      { letter: 'h', grade: 1 },
    ]);
  });

  test('first layer soilText is the decoded Dutch description', () => {
    assert.ok(
      bore.layers[0].soilText.startsWith('Klei, matig siltig, zwak humeus'),
    );
  });

  test('soilText excludes the free-text driller remark (stays in description)', () => {
    const layer = bore.layers[2];
    // The remark lives in `description`, not in the decoded `soilText`.
    assert.ok(layer.description?.includes('Veen van NAP'));
    assert.ok(!layer.soilText.includes('Veen van NAP'));
    // Coded additions (layering, shells, stratigraphy) DO decode into soilText.
    assert.ok(layer.soilText.includes('met zandlagen'));
  });

  test('company name is GeoDelft', () => {
    assert.equal(bore.processed.company?.name, 'GeoDelft');
  });

  test('testId contains BORING', () => {
    assert.ok(bore.processed.testId?.includes('BORING'));
  });

  test('has 3 specimens', () => {
    assert.equal(bore.processed.specimens.length, 3);
  });
});

describe('DISS (example_diss.gef)', async () => {
  const diss = await parse('example_diss.gef');

  test('fileType is DISS', () => {
    assert.equal(diss.fileType, 'DISS');
  });

  test('has 603 data rows', () => {
    assert.equal(diss.data.length, 603);
  });

  test('first row: verlopen tijd 0, conusweerstand 36.721', () => {
    assert.equal(diss.data[0]['verlopen tijd'], 0);
    assert.equal(diss.data[0]['conusweerstand'], 36.721);
  });

  test('parent reference is CPT000000036524A.gef', () => {
    assert.equal(diss.processed.parent?.reference, 'CPT000000036524A.gef');
  });

  test('testId is CPT000000036524, projectId is BRO', () => {
    assert.equal(diss.processed.testId, 'CPT000000036524');
    assert.equal(diss.processed.projectId, 'BRO');
  });

  test('surface elevation is 6.06', () => {
    assert.equal(diss.processed.elevation?.surfaceElevation, 6.06);
  });
});

describe('BORE (B61F3158.gef)', async () => {
  const bore2 = await parse('B61F3158.gef');

  test('fileType is BORE', () => {
    assert.equal(bore2.fileType, 'BORE');
  });

  test('has 4 layers', () => {
    assert.equal(bore2.layers.length, 4);
  });

  test('first layer: depthTop 0, depthBottom 3.5', () => {
    assert.equal(bore2.layers[0].depthTop, 0);
    assert.equal(bore2.layers[0].depthBottom, 3.5);
  });
});

describe('soil code grammar (parseSoilCode)', () => {
  test('composite code: main soil + graded admixtures', () => {
    const parsed = parseSoilCode('Ks1h3');
    assert.equal(parsed.main, 'K');
    assert.deepEqual(parsed.admixtures, [
      { letter: 's', grade: 1 },
      { letter: 'h', grade: 3 },
    ]);
    assert.deepEqual(parsed.qualifiers, []);
  });

  test('trailing qualifier is split off the lithology', () => {
    const parsed = parseSoilCode('Zs1 GCZ');
    assert.equal(parsed.lithology, 'Zs1');
    assert.equal(parsed.main, 'Z');
    assert.deepEqual(parsed.qualifiers, ['GCZ']);
  });

  test('ungraded admixture has undefined grade', () => {
    const parsed = parseSoilCode('Vm');
    assert.equal(parsed.main, 'V');
    assert.deepEqual(parsed.admixtures, [{ letter: 'm', grade: undefined }]);
  });

  test('special codes (uppercase second letter) are not decomposed', () => {
    assert.equal(parseSoilCode('NBE').main, '');
    assert.equal(parseSoilCode('GM').main, ''); // grind letter, but "geen monster"
  });
});

describe('soil code decoding (decodeBoreCode)', () => {
  test('whole-token dictionary hit', () => {
    assert.equal(decodeBoreCode('Ks1'), 'Klei, zwak siltig');
    assert.equal(decodeBoreCode('Vm'), 'Veen, mineraalarm');
    assert.equal(decodeBoreCode('NBE'), 'niet benoemd');
  });

  test('composite code is composed from its parts', () => {
    assert.equal(decodeBoreCode('Ks1h3'), 'Klei, zwak siltig, sterk humeus');
    assert.equal(decodeBoreCode('Ks2h1'), 'Klei, matig siltig, zwak humeus');
  });

  test('trailing qualifier is appended', () => {
    assert.equal(decodeBoreCode('Zs1 GCZ'), 'Zand, zwak siltig, glauconietzand');
  });

  test('unrecognized code is returned unchanged', () => {
    assert.equal(decodeBoreCode('QQ'), 'QQ');
  });

  test('veen grade 3 composes as "matig" per Tabel 2.15', () => {
    assert.equal(decodeBoreCode('Vk3'), 'Veen, matig kleiig');
    assert.equal(decodeBoreCode('Vk3h2'), 'Veen, matig kleiig, matig humeus');
    assert.equal(decodeBoreCode('Vz3g1'), 'Veen, matig zandig, zwak grindig');
  });

  test('describeSoilCode renders an already-parsed code identically', () => {
    assert.equal(
      describeSoilCode(parseSoilCode('Zs1 GCZ')),
      decodeBoreCode('Zs1 GCZ'),
    );
  });

  test('stratigraphic unit qualifier is decoded', () => {
    assert.equal(decodeBoreCode('Zs1 BX'), 'Zand, zwak siltig, Formatie van Boxtel');
    assert.equal(decodeBoreCode('Ks1 EE'), 'Klei, zwak siltig, Eem Formatie');
  });

  test('colour qualifiers win the BR/GE/DO collision with stratigraphy', () => {
    assert.equal(decodeBoreCode('Ks1 GE'), 'Klei, zwak siltig, geel');
    assert.equal(decodeBoreCode('Zs1 BR'), 'Zand, zwak siltig, bruin');
    assert.equal(decodeBoreCode('Vm DO GN'), 'Veen, mineraalarm, donker groen');
  });

  test('a lone non-soil dictionary code still decodes', () => {
    assert.equal(decodeBoreCode('STZL'), 'met zandlagen');
    assert.equal(decodeBoreCode('GE'), 'geel');
    assert.equal(decodeBoreCode('NA'), 'Formatie van Naaldwijk');
  });
});

describe('Tabel 2.15 text matches the composed grammar', () => {
  // Appending a toevoeging forces the compose path (the bare code hits the
  // whole-token lookup), so this catches any drift between the verbatim spec
  // table and the vocabulary-based composition.
  for (const [code, text] of Object.entries(NEN5104_SOIL_CODES)) {
    if (parseSoilCode(code).main === '') continue; // GM, NBE, g1..h3
    test(`${code}h2 composes to "${text}, matig humeus"`, () => {
      assert.equal(decodeBoreCode(`${code}h2`), `${text}, matig humeus`);
    });
  }
});


describe('GEF syntax shared by all file types (example_cpt.gef variants)', async () => {
  const content = readFileSync(join(__dirname, 'example_cpt.gef'), 'utf-8');
  const withHeader = (header) =>
    parseGefFile(content.replace('#EOH=', `${header}\n#EOH=`), 'syntax.gef');

  test('comma in a MEASUREMENTVAR description does not reject the file', async () => {
    const cpt = await withHeader('#MEASUREMENTVAR= 19, 37, degrees, angle, X and North');
    assert.equal(
      cpt.headers.MEASUREMENTVAR.find((v) => v.id === 19).description,
      'angle, X and North',
    );
  });

  test('comma in a company address does not reject the file', async () => {
    const cpt = await parseGefFile(
      content.replace(/#COMPANYID=.*/, '#COMPANYID= Boor BV, Straat 1, Delft, 31'),
      'company.gef',
    );
    assert.deepEqual(cpt.processed.company, {
      name: 'Boor BV',
      number: 'Straat 1, Delft',
      countryCode: '31',
    });
  });

  test('escaped special characters are unescaped', async () => {
    const cpt = await withHeader(
      '#MEASUREMENTTEXT= 22, a\\, b \\#3 h \\= 1 c\\\\d, opmerking',
    );
    const text = cpt.headers.MEASUREMENTTEXT.find((t) => t.id === 22);
    assert.equal(text.text, 'a, b #3 h = 1 c\\d');
    assert.deepEqual(text.extra, ['opmerking']);
  });

  const small = (headers, rows) =>
    parseGefFile(
      [
        '#GEFID= 1,1,0',
        '#REPORTCODE= GEF-CPT-Report,1,1,2',
        '#COLUMN= 3',
        '#COLUMNINFO= 1, m, lengte, 1',
        '#COLUMNINFO= 2, MPa, conus, 2',
        '#COLUMNINFO= 3, MPa, wrijving, 3',
        ...headers,
        '#EOH=',
        ...rows,
        '',
      ].join('\n'),
      'small.gef',
    );

  test('an empty field keeps its column', async () => {
    const cpt = await small(['#COLUMNSEPARATOR= ;'], ['0.5;;5.1', '1.0;2.0;3.0;']);
    assert.equal(cpt.data[0].conus, null);
    assert.equal(cpt.data[0].wrijving, 5.1);
    assert.deepEqual(
      cpt.warnings.filter((w) => w.type === 'missingColumns').map((w) => w.found),
      [2],
    );
  });

  test('comma works as column separator', async () => {
    const cpt = await small(['#COLUMNSEPARATOR= ,'], ['0.5,1.5,2.5']);
    assert.equal(cpt.data[0].conus, 1.5);
    assert.equal(cpt.data[0].wrijving, 2.5);
  });

  test('COLUMNTEXT 0 means no text column', async () => {
    for (const [state, comment] of [[0, undefined], [1, 'steen']]) {
      const cpt = await small(
        ['#COLUMNSEPARATOR= ;', `#COLUMNTEXT= ${state}, x`],
        ['1;2;3;steen'],
      );
      assert.equal(cpt.data[0].comment, comment);
      assert.equal(
        cpt.warnings.some((w) => w.type === 'missingColumnTextHeader'),
        state === 0,
      );
    }
  });

  test('missing compulsory items and a wrong LASTSCAN give warnings', async () => {
    const cpt = await small(['#LASTSCAN= 5'], ['1 2 3']);
    const missing = cpt.warnings
      .filter((w) => w.type === 'missingRequiredItem')
      .map((w) => w.header);
    for (const header of ['COMPANYID', 'FILEDATE', 'FILEOWNER', 'PROJECTID', 'TESTID']) {
      assert.ok(missing.includes(header), header);
    }
    assert.ok(!missing.includes('LASTSCAN'));
    assert.ok(cpt.warnings.some((w) => w.type === 'missingRequiredItem' && w.header === 'MEASUREMENTTEXT' && w.id === 9));
    const scans = cpt.warnings.find((w) => w.type === 'scanCountMismatch');
    assert.deepEqual([scans.declared, scans.actual], [5, 1]);
  });

  test('void values do not count for COLUMNMINMAX', async () => {
    const cpt = await small(
      ['#COLUMNVOID= 2, -1', '#COLUMNMINMAX= 2, 1, 5'],
      ['1 -1 3', '2 4 3'],
    );
    assert.ok(!cpt.warnings.some((w) => w.type === 'columnMinMaxExceeded'));
  });

  test('CPT 1.0.0 names its report type in PROCEDURECODE', async () => {
    const cpt = await parseGefFile(
      '#GEFID= 1,0,0\n#PROCEDURECODE= GEF-CPT-Report,1,0,0\n#EOH=\n',
      'old.gef',
    );
    assert.equal(cpt.fileType, 'CPT');
    assert.equal(cpt.processed.reportCode, 'GEF-CPT-Report v1.0.0');
    assert.ok(!cpt.warnings.some((w) => w.header === 'REPORTCODE'));
    // Only compulsory from 1.1.0 on
    assert.ok(!cpt.warnings.some((w) => w.header === 'MEASUREMENTTEXT'));
  });

  test('PROCEDURECODE decides when there is no REPORTCODE, else it is ignored', async () => {
    const file = (lines) => parseGefFile(`#GEFID= 1,1,0\n${lines}\n#EOH=\n`, 'x.gef');
    const diss = await file('#PROCEDURECODE= GEF-DISS-Report,1,0,0');
    assert.equal(diss.fileType, 'DISS');
    const cpt = await file(
      '#PROCEDURECODE= GEF-DISS-Report,1,0,0\n#REPORTCODE= GEF-CPT-Report,1,1,0',
    );
    assert.equal(cpt.fileType, 'CPT');
    assert.equal((await file('#PROCEDURECODE= eigen')).fileType, 'CPT');
  });

  test('short system codes: 0 is 00000', async () => {
    const cpt = await small(['#XYID= 0, 15, 20', '#ZID= 0, -2.54'], ['1 2 3']);
    assert.equal(cpt.processed.location.coordinateSystem.code, '00000');
    assert.equal(cpt.processed.elevation.heightSystem.code, '00000');
    assert.ok(!cpt.warnings.some((w) => w.type.startsWith('unknown')));
  });

  test('UTM codes are ED50 with central meridians 3°E and 9°E', async () => {
    for (const [code, epsg] of [
      ['31001', 'EPSG:23031'],
      ['31002', 'EPSG:23032'],
    ]) {
      const cpt = await small([`#XYID= ${code}, 500000, 5760000`], ['1 2 3']);
      const { coordinateSystem } = cpt.processed.location;
      assert.equal(coordinateSystem.epsg, epsg);
    }
  });

  test('the pre-excavated depth is given once, not on each row', async () => {
    const cpt = await small(['#MEASUREMENTVAR= 13, 1.5, m, voorgeboord'], ['1 2 3', '2 2 3']);
    assert.equal(cpt.processed.measurements.preExcavatedDepth.value, 1.5);
    assert.ok(cpt.data.every((row) => !('preExcavatedDepth' in row) && !('isVoid' in row)));
    assert.deepEqual(cpt.data.map((row) => row.trueDepth), [1, 2]);
  });

  test('trueDepth uses the inclination components when there is no resultant', async () => {
    const depth = async (columns, row) => {
      const cpt = await parseGefFile(
        [
          '#GEFID= 1,1,0',
          '#COLUMNINFO= 1, m, lengte, 1',
          ...columns,
          '#EOH=',
          `0 ${row}`,
          `10 ${row}`,
          '',
        ].join('\n'),
        'incl.gef',
      );
      return cpt.data[1].trueDepth;
    };
    const component = (id, q) => `#COLUMNINFO= ${id}, degrees, h${q}, ${q}`;
    // tan²(30°) + tan²(30°) = 2/3, so cos = sqrt(3/5)
    const expected = 10 * Math.sqrt(3 / 5);
    for (const [a, b] of [[9, 10], [21, 22]]) {
      const actual = await depth([component(2, a), component(3, b)], '30 -30');
      assert.ok(Math.abs(actual - expected) < 1e-9);
    }
    assert.ok(Math.abs((await depth([component(2, 8)], '60')) - 5) < 1e-9);
    assert.equal(await depth([component(2, 9)], '30'), 10);
  });

  test('temperature (quantity 39) is a known column', async () => {
    const cpt = await parse('example_cpt.gef');
    assert.equal(cpt.processed.columns.temperature.columnName, 'temperatuur');
  });
});

describe('BORE against the GEF-BORE-Report 1.0.0 spec', async () => {
  const content = readFileSync(join(__dirname, 'example_bore.gef'), 'utf-8');
  const bore = await parse('example_bore.gef');
  const withLayer = async (text) => {
    const file = await parseGefFile(
      content.replace(/^0\.55;1\.98.*$/m, `0.55;1.98;0.0;70;${text};!`),
      'layer.gef',
    );
    return file.layers.find((l) => l.depthTop === 0.55);
  };

  test('a last field with several codes is decoded, not taken as remark', () => {
    const layer = bore.layers.find((l) => l.depthTop === 7.77);
    assert.deepEqual(layer.additionalCodes, ['STKL TBR GR GC2 KR']);
    assert.equal(layer.description, undefined);
    assert.ok(layer.soilText.includes('met kleilagen'));
    assert.ok(layer.soilText.includes('grijs'));
  });

  test('a remark is kept out of the codes, whatever its length', async () => {
    const layer = await withLayer("'Ks3';'NA';'schelpjes'");
    assert.equal(layer.description, 'schelpjes');
    assert.deepEqual(layer.additionalCodes, ['NA']);
    assert.ok(!layer.soilText.includes('schelpjes'));
  });

  test('empty code field, Munsell colour, comma-separated and unknown codes', async () => {
    const remark = await withLayer("'Zs3';'';'Ondergrens geleidelijk'");
    assert.deepEqual(remark.additionalCodes, []);
    assert.equal(remark.description, 'Ondergrens geleidelijk');
    for (const codes of ['10YR5/6', 'DEZ, TW', 'XYZ', 'GR XYZ']) {
      const layer = await withLayer(`'Zs3';'${codes}'`);
      assert.deepEqual(layer.additionalCodes, [codes]);
      assert.equal(layer.description, undefined);
    }
  });

  test('several code fields and a remark right after the soil code (DINO)', async () => {
    const { layers, warnings } = await parse('B61F3158.gef');
    assert.deepEqual(warnings, []);
    assert.equal(layers[1].description, 'grijze klei');
    assert.deepEqual(layers[1].additionalCodes, []);
    assert.deepEqual(layers[3].additionalCodes, ['LI GR', 'VGMH', 'KAS']);
    assert.equal(layers[3].description, 'laagje blauwzwarte vuursteen');
  });

  test('an empty numeric field keeps its column', async () => {
    const file = await parseGefFile(
      content.replace(/^0\.55;1\.98.*$/m, "0.55;1.98;;70;'Ks3';!"),
      'empty.gef',
    );
    const layer = file.layers[1];
    assert.equal(layer.sandMedian, null);
    assert.equal(layer.siltPercent, 70);
    assert.equal(layer.soilCode, 'Ks3');
  });

  test('local reference level is text 8, not the fixed level of text 9', async () => {
    const local = content.replace(/#ZID.*/, '#ZID= 00000, 1.0');
    const without = await parseGefFile(local, 'zid.gef');
    assert.equal(without.processed.elevation.localReference, undefined);
    const withText = await parseGefFile(
      local.replace('#EOH', '#MEASUREMENTTEXT= 8, putdeksel\n#EOH'),
      'zid.gef',
    );
    assert.equal(withText.processed.elevation.localReference, 'putdeksel');
  });

  test('child files are exposed', async () => {
    const file = await parseGefFile(
      content.replace('#EOH', '#CHILD= 1, sapro1.gef, 1.25, m, plaats monster, 1\n#EOH'),
      'child.gef',
    );
    assert.equal(file.processed.children[0].reference, 'sapro1.gef');
  });

  test('companion reports are refused instead of read as a borehole', async () => {
    const withReport = (name) =>
      parseGefFile(content.replace('GEF-BORE-Report', name), 'report.gef');
    await assert.rejects(withReport('GEF-BORE-CHILD'), /boreChildReportNotSupported/);
    await assert.rejects(withReport('GEF-BOREHOLE-Report'), /boreholeReportNotSupported/);
  });

  test('NEN 5104 makes more texts compulsory', async () => {
    const ids = async (code) => {
      const file = await parseGefFile(
        `#GEFID= 1,0,0\n#REPORTCODE= GEF-BORE-Report,1,0,0\n#MEASUREMENTCODE= ${code}\n#EOH=\n`,
        'nen.gef',
      );
      return file.warnings
        .filter((w) => w.header === 'MEASUREMENTTEXT')
        .map((w) => w.id)
        .sort((a, b) => a - b);
    };
    assert.deepEqual(await ids('NEN5104, 1, 0, 0'), [3, 5, 6, 13, 16, 31]);
    assert.deepEqual(await ids('Onbekend'), []);
  });
});

describe('DISS against the GEF-DISS-Report 1.0.0 spec', async () => {
  // The spec's minimal file (section 4.1), abridged
  const headers = [
    '#GEFID= 1, 1, 0',
    '#PARENT= 14.gef, 10.08, m, penetration length, 1',
    '#COLUMN= 3',
    '#COLUMNINFO= 1, s, time, 21',
    '#COLUMNINFO= 2, MPa, Pore pressure u2, 6',
    '#COLUMNINFO= 3, MPa, Cone resistance, 2',
    '#REPORTCODE= GEF-DISS-Report, 1, 0, 0',
  ];
  const parseDiss = (lines) =>
    parseGefFile([...lines, '#EOH=', '0 0.1 5.0', '1 0.2 4.0', ''].join('\n'), 'd.gef');
  const quantities = (file) =>
    file.warnings
      .filter((w) => w.type === 'missingRequiredColumn')
      .map((w) => w.quantityNumber);

  test('quantity 21 is time, not an inclination', async () => {
    const diss = await parseDiss(headers);
    assert.equal(
      diss.processed.columns.timeSinceStartOfDissipationTest.columnName,
      'time',
    );
    assert.equal(diss.processed.columns.inclinationInXDirection, undefined);
    assert.deepEqual(quantities(diss), []);
  });

  test('missing columns and compulsory items give warnings', async () => {
    const diss = await parseDiss(
      headers.filter((h) => !/PARENT|, 21$|, 6$|, 2$/.test(h)).concat(
        '#COLUMNINFO= 1, m, length, 1',
      ),
    );
    assert.deepEqual(quantities(diss), [21, 2, 6]);
    assert.ok(diss.warnings.some((w) => w.type === 'missingRequiredItem' && w.header === 'PARENT'));
    const ids = (header) => diss.warnings.filter((w) => w.header === header).map((w) => w.id);
    assert.deepEqual(ids('MEASUREMENTTEXT'), [4, 5, 6, 9]);
    assert.deepEqual(ids('MEASUREMENTVAR'), [1, 3, 12, 13]);
  });

  test('COLUMNMINMAX is checked and text codes are decoded', async () => {
    const diss = await parseDiss([
      ...headers,
      '#COLUMNMINMAX= 3, 0, 4.5',
      '#MEASUREMENTTEXT= 42, MMET, hoogtebepaling',
    ]);
    assert.ok(diss.warnings.some((w) => w.type === 'columnMinMaxExceeded'));
    const text = Object.values(diss.processed.texts).find((t) => t.metadata.id === 42);
    assert.ok(text.decoded.endsWith('(MMET)'));
  });

  test('BRO file with time as quantity 12 is complete', async () => {
    const diss = await parse('example_diss.gef');
    assert.deepEqual(diss.warnings, []);
  });
});

describe('CPT extension detection (Dutch or Belgian)', () => {
  const parseCpt = (version, lines) =>
    parseGefFile(
      `#GEFID= 1,1,0\n#REPORTCODE= GEF-CPT-Report,${version}\n${lines.join('\n')}\n#EOH=\n`,
      'ext.gef',
    );
  const var130 = '#MEASUREMENTVAR= 130, 10, -, x';

  test('Belgian file with variable 130 is not taken for a BRO file', async () => {
    const cpt = await parseCpt('1,1,2', [var130, '#MEASUREMENTTEXT= 135, x, y']);
    assert.equal(cpt.processed.extension, 'belgian');
    assert.equal(cpt.processed.measurements.indringing.value, 10);
    assert.ok(Object.values(cpt.processed.texts).some((t) => t.metadata.id === 135));
  });

  test('BRO fields are decoded whatever version the file declares', async () => {
    for (const version of ['1,1,0', '1,1,2', '1,1,3']) {
      const cpt = await parseCpt(version, [var130, '#MEASUREMENTTEXT= 101, x, y']);
      assert.equal(cpt.processed.extension, 'dutch');
      assert.equal(cpt.processed.measurements.coneDiameterBeforeTest.value, 10);
    }
  });

  test('130 on its own is Belgian: a BRO file always has other BRO fields', async () => {
    assert.equal((await parseCpt('1,1,2', [var130])).processed.extension, 'belgian');
  });

  test('BRO, VOTB and klasse 1 fields are all read, also in one file', async () => {
    const bro = '#MEASUREMENTTEXT= 101, Bronhouder, 52605825, 31';
    const votb = ['#MEASUREMENTTEXT= 1101, ja, kleefbreker', '#MEASUREMENTVAR= 1103, 12.5, C, x'];
    const klasse1 = ['#MEASUREMENTTEXT= 1002, Jan, sondeerbaas', '#MEASUREMENTVAR= 1000, 35.7, mm, x'];
    for (const lines of [votb, klasse1, [bro, ...votb, ...klasse1]]) {
      const { processed } = await parseCpt('1,1,2', lines);
      assert.equal(processed.extension, 'dutch');
      const items = [...Object.values(processed.texts), ...Object.values(processed.measurements)];
      assert.equal(items.length, lines.length);
      for (const { metadata } of items) {
        assert.ok(metadata.description && metadata.descriptionNl && metadata.category);
      }
      assert.deepEqual(processed.userDefined, []);
    }
    const { texts, measurements } = (await parseCpt('1,1,2', [...votb, ...klasse1])).processed;
    assert.equal(texts.useOfFrictionReducer.value, 'ja');
    assert.equal(texts.equipmentOperator.value, 'Jan');
    assert.equal(measurements.coneTemperatureBeforeTest.value, 12.5);
    assert.equal(measurements.coneTipDiameterAfterTest.value, 35.7);
  });

  test('a file without extension fields is standard', async () => {
    const cpt = await parseCpt('1,1,2', ['#MEASUREMENTTEXT= 9, maaiveld']);
    assert.equal(cpt.processed.extension, 'standard');
  });
});

describe('colour codes form one colour (par. 2.3.2.2-2.3.2.4)', () => {
  for (const [code, text] of [
    ['Ks3 DO TBR GE', 'Klei, sterk siltig, donker bruin-geel'],
    ['Ks3 TBR GE', 'Klei, sterk siltig, bruin-geel'],
    ['Ks3 LI GR', 'Klei, sterk siltig, licht grijs'],
    ['Zs1 STKL TBR GR GC2', 'Zand, zwak siltig, met kleilagen, bruin-grijs, weinig glauconiet'],
    ['Zs1 GR BR', 'Zand, zwak siltig, grijs, bruin'],
    ['TBR GR', 'bruin-grijs'],
  ]) {
    test(`${code} -> ${text}`, () => assert.equal(decodeBoreCode(code), text));
  }
});

describe('structured layer decoding (decodeBoreLayer)', () => {
  test('codes are grouped by characteristic', () => {
    const layer = decodeBoreLayer(['Zs1 GCZ', 'STKL DO TBR GR KR', 'nat zand']);
    assert.deepEqual(layer.details, {
      colors: [
        { intensity: 'DO', secondary: 'TBR', main: 'GR', text: 'donker bruin-grijs' },
      ],
      soil: [{ code: 'GCZ', text: 'glauconietzand' }],
      layering: [{ code: 'STKL', text: 'met kleilagen' }],
      formations: [{ code: 'KR', text: 'Formatie van Kreftenheye' }],
      unknown: [],
    });
    assert.equal(layer.remark, 'nat zand');
  });

  test('a characteristic can have several codes', () => {
    const { details } = decodeBoreLayer(['Gz2', 'FN5 MG2']);
    assert.deepEqual(details.gravelFraction.map((c) => c.code), ['FN5', 'MG2']);
  });

  test('unknown codes are listed and stay in the text', () => {
    const layer = decodeBoreLayer(['Ks2h1 SLB', 'BST1']);
    assert.deepEqual(layer.details.unknown, ['SLB']);
    assert.equal(
      layer.soilText,
      'Klei, matig siltig, zwak humeus, SLB, spoor baksteen',
    );
  });

  test('separate colours and Munsell notation', () => {
    const { details } = decodeBoreLayer(['Ks1', 'GR LI BR 10YR5/6']);
    assert.deepEqual(details.colors.map((c) => c.text), ['grijs', 'licht bruin', '10YR5/6']);
    assert.equal(details.colors[2].munsell, '10YR5/6');
  });

  test('the spec wins over our added formations', () => {
    assert.equal(decodeBoreCode('Zs1 BE'), 'Zand, zwak siltig, beton');
  });

  test('sand median classes as DINO writes them', () => {
    const layer = decodeBoreLayer(['Zg1', 'GR', 'ZMGO', 'GG2', 'M250-800']);
    assert.equal(
      layer.soilText,
      'Zand, zwak grindig, grijs, matig grof (O), weinig zeer grof grind',
    );
    assert.deepEqual(layer.details.sandMedianClass, [
      { code: 'ZMGO', text: 'matig grof (O)' },
    ]);
    assert.deepEqual(layer.details.unknown, []);
    assert.equal(layer.remark, 'M250-800');
  });

  test('DINO codes, with their quantity', () => {
    const layer = decodeBoreLayer(['Ks1', 'PL1', 'SLZ2', 'DTR3 FECX', 'BAG', 'BSE']);
    assert.equal(
      layer.soilText,
      'Klei, zwak siltig, spoor plantenresten, weinig zandlagen, veel detritus, ' +
        'ijzerconcreties, aan de basis grof, basis scherp',
    );
    assert.deepEqual(
      Object.keys(layer.details).filter((key) => !['colors', 'unknown'].includes(key)),
      ['plantRemains', 'sublayer', 'admixture', 'neoformation', 'trend', 'layerBoundary'],
    );
    assert.equal(decodeBoreCode('NBE VUS'), 'niet benoemd, vuursteen');
    // Only in uppercase, so that sloppy soil codes stay soil codes
    assert.equal(decodeBoreCode('Lst'), 'Leem, siltig');
  });

  test('members of a formation', () => {
    assert.deepEqual(decodeBoreLayer(['Zs1', 'BECA']).details.formations, [
      { code: 'BECA', text: 'Laagpakket van Caberg' },
    ]);
  });

  test('DINO codes only clash for PL and ST, where ours win, and WG among themselves', () => {
    const clashes = Object.values(dinoCodes)
      .flatMap((table) => Object.entries(table))
      .filter(([code, text]) => decodeBoreLayer(['Z', code]).soilText !== `zand, ${text}`)
      .map(([code]) => code);
    assert.deepEqual(clashes.sort(), ['PL', 'ST', 'WG']);
  });

  test('only four codes mean something else in another table', () => {
    const texts = {};
    for (const table of Object.values(boreCodes)) {
      if (typeof table !== 'object' || 'g' in table) continue; // not NEN5104_ADMIXTURES
      for (const [code, text] of Object.entries(table)) {
        (texts[code] ??= new Set()).add(text.toLowerCase());
      }
    }
    const ambiguous = Object.keys(texts).filter((code) => /[A-Z]/.test(code) && texts[code].size > 1);
    assert.deepEqual(ambiguous.sort(), ['BE', 'BR', 'DO', 'GE']);
  });

  test('empty layer', () => {
    const layer = decodeBoreLayer([]);
    assert.equal(layer.soilText, '');
    assert.equal(layer.remark, undefined);
  });
});

describe('text values with commas', () => {
  test('the last field is a comment, the rest is the value', async () => {
    const content = readFileSync(join(__dirname, 'example_bore.gef'), 'utf-8').replace(
      '#EOH',
      [
        '#MEASUREMENTTEXT= 23, Hoorn, W., naam boormeester',
        '#SPECIMENTEXT= 1, nat, vies, opmerking',
        '#MEASUREMENTTEXT= 16, 2001, 11, 4, datum boring',
        '#EOH',
      ].join('\n'),
    );
    const { texts, specimens } = (await parseGefFile(content, 'bore.gef')).processed;
    assert.equal(texts.boormeester.value, 'Hoorn, W.');
    assert.equal(texts.vastHorizontaalNiveau.value, 'maaiveld');
    assert.equal(texts.datumBoring.value, '2001-11-04');
    assert.deepEqual(specimens[0].remarks, ['nat, vies']);
  });

  test('BRO dates and organisations have no comment', async () => {
    const content = readFileSync(join(__dirname, 'example_cpt.gef'), 'utf-8').replace(
      '#EOH',
      [
        '#MEASUREMENTTEXT= 101, Bronhouder, 52605825, 31',
        '#MEASUREMENTTEXT= 104, Uitvoerder, 41216593',
        '#MEASUREMENTTEXT= 105, 2021, 5, 03',
        '#MEASUREMENTTEXT= 114, 2021-05-03, datum onderzoek',
        '#EOH',
      ].join('\n'),
    );
    const { texts } = (await parseGefFile(content, 'cpt.gef')).processed;
    assert.equal(texts.dataHolder.value, 'Bronhouder, 52605825, 31');
    assert.equal(texts.locationSurveyor.value, 'Uitvoerder, 41216593');
    assert.equal(texts.locationDeterminationDate.value, '2021-05-03');
    assert.equal(texts.investigationDate.value, '2021-05-03');
  });
});

describe('unusual files', () => {
  const read = (name) => readFileSync(join(__dirname, name), 'utf-8');
  const parse = (name, ...lines) =>
    parseGefFile(read(name).replace('#EOH', [...lines, '#EOH'].join('\n')), name);

  test('all after a standardized code is comment', async () => {
    for (const rest of ['hoogte, bepaling', ', ', '1']) {
      const { texts } = (await parse('example_cpt.gef', `#MEASUREMENTTEXT= 42, MMET, ${rest}`)).processed;
      const text = Object.values(texts).filter((t) => t.metadata.id === 42).at(-1);
      assert.equal(text.value, 'MMET', rest);
      assert.match(text.decoded, /\(MMET\)$/, rest);
    }
    const bore = await parse(
      'example_bore.gef',
      '#MEASUREMENTTEXT= 31, PUL, boormethode, 0 tot 5 m',
      '#MEASUREMENTTEXT= 16, 2001-07-14, datum, boring',
      '#MEASUREMENTTEXT= 23, Jan Smid, , ',
      '#SPECIMENTEXT= 14, O, geroerd, of niet',
    );
    const { texts, specimens } = bore.processed;
    const drilling = Object.values(texts).filter((t) => t.metadata.id === 31).at(-1);
    assert.equal(drilling.value, 'PUL');
    assert.match(drilling.decoded, /\(PUL\)$/);
    assert.equal(texts.datumBoring.value, '2001-07-14');
    assert.equal(texts.boormeester.value, 'Jan Smid');
    assert.equal(specimens[0].geroerdOngeroerd, 'O');
  });

  test('remarks and column formulas are lists', async () => {
    const lines = [
      '#MEASUREMENTTEXT= 23, tweede, opmerking',
      '#MEASUREMENTTEXT= 22, eerste, opmerking',
      '#MEASUREMENTTEXT= 30, qt = qc + (1 - a) * u2, calculation formula for column 7',
      '#MEASUREMENTTEXT= 31, -, formule',
      '#MEASUREMENTTEXT= 35, du, formule',
    ];
    const cpt = await parse('example_cpt.gef', ...lines);
    const diss = await parseGefFile(
      ['#GEFID= 1,0,0', '#REPORTCODE= GEF-DISS-Report,1,0,0', ...lines, '#EOH=', ''].join('\n'),
      'diss.gef',
    );
    for (const { processed } of [cpt, diss]) {
      assert.deepEqual(processed.remarks, ['eerste', 'tweede']);
      assert.deepEqual(processed.columnFormulas, [
        { id: 30, value: 'qt = qc + (1 - a) * u2', comment: 'calculation formula for column 7' },
        { id: 35, value: 'du', comment: 'formule' },
      ]);
      assert.ok(!Object.values(processed.texts).some((t) => [22, 23, 30, 35].includes(t.metadata.id)));
    }
  });

  test('texts without a meaning in the spec are listed with their comment', async () => {
    const cpt = await parse(
      'example_cpt.gef',
      '#MEASUREMENTTEXT= 24, V3.54-01, CPTest version used',
      '#MEASUREMENTTEXT= 129, 2 cm, Depth scan step',
      '#MEASUREMENTTEXT= 40, 2021, 5, 3, eigen datum',
      '#MEASUREMENTTEXT= 1100, HDPE, filter',
    );
    assert.deepEqual(cpt.processed.userDefined, [
      { id: 24, value: 'V3.54-01', comment: 'CPTest version used' },
      { id: 40, value: '2021-05-03', comment: 'eigen datum' },
      { id: 129, value: '2 cm', comment: 'Depth scan step' },
    ]);
    // Example of GEF-BORE-Report, par. 2.4.5
    const bore = await parse(
      'example_bore.gef',
      '#MEASUREMENTTEXT = 129, A13/007-049, Uniek nummer onderzoekspunt',
    );
    assert.deepEqual(bore.processed.userDefined, [
      { id: 129, value: 'A13/007-049', comment: 'Uniek nummer onderzoekspunt' },
    ]);
  });

  test('columns with the same name keep their own values', async () => {
    const cpt = await parseGefFile(
      [
        '#GEFID= 1,1,0', '#REPORTCODE= GEF-CPT-Report,1,1,2',
        '#COLUMNINFO= 1, m, lengte, 1', '#COLUMNINFO= 2, MPa, druk, 2',
        '#COLUMNINFO= 3, MPa, druk, 6', '#COLUMNINFO= 4, MPa, druk (3), 5',
        '#EOH=', '1 2 3 4', '',
      ].join('\n'),
      'dup.gef',
    );
    const [row] = cpt.data;
    const { measuredConeResistance, porePressureU2, porePressureU1 } = cpt.processed.columns;
    assert.equal(measuredConeResistance.columnName, 'druk');
    assert.deepEqual(
      [measuredConeResistance, porePressureU2, porePressureU1].map((c) => row[c.columnName]),
      [2, 3, 4],
    );
    assert.deepEqual(
      cpt.warnings.filter((w) => w.type === 'duplicateColumnName').map((w) => w.columnNumber),
      [3],
    );
  });

  test('warnings give the line of the file', async () => {
    const find = async (newline, reportCode, header, data) => {
      const content = [
        '#GEFID= 1,1,0', `#REPORTCODE= ${reportCode}`, '#COLUMNINFO= 1, m, a, 1',
        '#COLUMNINFO= 2, m, b, 2', ...header, '#EOH=', ...data,
      ].join(newline);
      const { warnings } = await parseGefFile(content, 'line.gef');
      const { line, record } = warnings.find((w) => w.type === 'invalidNumber');
      assert.match(content.split(newline)[line - 1], /wrong/);
      return record;
    };
    for (const newline of ['\n', '\r\n']) {
      for (const code of ['GEF-CPT-Report,1,1,2', 'GEF-DISS-Report,1,0,0']) {
        assert.equal(await find(newline, code, [], ['', '0 1', '', '', '1 wrong', '2 3']), 2);
      }
      const separators = ['#COLUMNSEPARATOR= ;', '#RECORDSEPARATOR= !'];
      const layers = ['0;1;Zs1;!', '', '1;wrong;Kz1;!', '2;3;Kz1;!'];
      assert.equal(await find(newline, 'GEF-BORE-Report,1,0,0', separators, layers), 2);
    }
  });

  const typesOf = ({ warnings }) => warnings.map((w) => w.type);
  const missingTexts = ({ warnings }) =>
    warnings
      .filter((w) => w.type === 'missingRequiredItem' && w.header === 'MEASUREMENTTEXT')
      .map((w) => w.id);
  const smallCpt = (header, data = '0.5 10\n1.0 20\n') =>
    parseGefFile(
      ['#GEFID= 1,1,0', '#REPORTCODE= GEF-CPT-Report,1,1,2', ...header, `#EOH=\n${data}`].join('\n'),
      'small.gef',
    );
  const LENGTH = '#COLUMNINFO= 1, m, lengte, 1';
  const CONE = '#COLUMNINFO= 2, MPa, qc, 2';

  test('#PROJECTID keeps its number and sub-number', async () => {
    const cpt = await smallCpt(['#PROJECTID= CO, 342770, 624', LENGTH, CONE]);
    assert.equal(cpt.processed.projectId, 'CO, 342770, 624');
  });

  test('#COLUMNINFO lines may be in any order', async () => {
    const cpt = await smallCpt([CONE, LENGTH, '#COLUMNVOID= 2, 20']);
    assert.deepEqual(cpt.columnInfo.map((c) => c.name), ['lengte', 'qc']);
    assert.deepEqual(cpt.data.map((r) => [r.lengte, r.qc]), [[0.5, 10], [1, null]]);
    assert.ok(!typesOf(cpt).includes('missingColumnInfo'));
  });

  test('a missing #COLUMNINFO line does not shift the other columns', async () => {
    const cpt = await smallCpt([LENGTH, '#COLUMNINFO= 3, MPa, qc, 2'], '0.5 7 10\n');
    assert.equal(cpt.data[0].qc, 10);
    assert.equal(cpt.data[0]['column 2'], 7);
    assert.deepEqual(cpt.warnings.filter((w) => w.type === 'missingColumnInfo'), [
      { type: 'missingColumnInfo', filename: 'small.gef', columnNumber: 2 },
    ]);
  });

  test('unusable column numbers leave the columns in the order of their lines', async () => {
    for (const numbers of [[1, 1], [1, 100000]]) {
      const cpt = await smallCpt(numbers.map((n, i) => `#COLUMNINFO= ${n}, m, c${i}, ${i + 1}`));
      assert.deepEqual(cpt.columnInfo.map((c) => c.name), ['c0', 'c1']);
    }
  });

  test('header names may be in any case', async () => {
    const cpt = await smallCpt([
      '#Zid= 31000, 5',
      LENGTH.replace('COLUMNINFO', 'ColumnInfo'),
      CONE,
    ]);
    assert.equal(cpt.processed.elevation.surfaceElevation, 5);
    assert.equal(cpt.columnInfo.length, 2);
    assert.equal(cpt.data[0].qc, 10);
  });

  test('binary data gives a warning and no rows', async () => {
    const cpt = await smallCpt(
      ['#TESTID= B1', '#LASTSCAN= 3', '#DATAFORMAT= Binary', LENGTH, CONE],
      '\u0000\u0000#=\u0000?\n\u0000@1 2\n',
    );
    assert.equal(cpt.processed.testId, 'B1');
    assert.deepEqual(cpt.data, []);
    assert.ok(typesOf(cpt).includes('binaryDataNotSupported'));
    assert.ok(!typesOf(cpt).includes('scanCountMismatch'));
  });

  test('inclination in X and Y direction needs text 44', async () => {
    const x = '#COLUMNINFO= 3, degrees, X, 21';
    const text9 = '#MEASUREMENTTEXT= 9, maaiveld, niveau';
    const text44 = '#MEASUREMENTTEXT= 44, evenwijdig aan damwand, X-as';
    assert.deepEqual(missingTexts(await smallCpt([LENGTH, CONE, text9])), []);
    assert.deepEqual(missingTexts(await smallCpt([LENGTH, CONE, text9, x])), [44]);
    assert.deepEqual(missingTexts(await smallCpt([LENGTH, CONE, text9, x, text44])), []);
  });

  test('a local coordinate or height system needs text 7 or 8', async () => {
    const text9 = '#MEASUREMENTTEXT= 9, maaiveld, niveau';
    const local = [LENGTH, CONE, text9, '#XYID= 0, 1, 2', '#ZID= 00000, 5'];
    assert.deepEqual(missingTexts(await smallCpt(local)), [7, 8]);
    assert.deepEqual(
      missingTexts(await smallCpt([...local, '#MEASUREMENTTEXT= 7, hoek, x', '#MEASUREMENTTEXT= 8, deksel, z'])),
      [],
    );
  });

  test('columns that a borehole file adds are kept', async () => {
    // Example of GEF-BORE-Report, par. 2.4.2
    const bore = await parseGefFile(
      [
        '#GEFID= 1,1,0', '#REPORTCODE= GEF-BORE-Report,1,0,0',
        '#COLUMNINFO = 1, m, Bovendiepte, 1',
        '#COLUMNINFO = 2, m, Diepte onderkant, 2',
        '#COLUMNINFO = 3, -, Benzinegetal, 1000',
        '#COLUMNSEPARATOR= ;', '#RECORDSEPARATOR= !', '#EOH=',
        "0.0;1.05;3;'Ks2';!", "1.05;2.48;;'Ks3';!", '',
      ].join('\n'),
      'bore.gef',
    );
    const column = { name: 'Benzinegetal', unit: '-', quantityNumber: 1000 };
    assert.deepEqual(bore.layers.map((l) => l.userDefined), [
      [{ ...column, value: 3 }],
      [{ ...column, value: null }],
    ]);
    assert.equal(bore.layers[0].soilCode, 'Ks2');
  });

  test('#PROJECTNAME is read', async () => {
    const cpt = await smallCpt(['#PROJECTNAME= Brug, fase 2', LENGTH, CONE]);
    assert.equal(cpt.processed.projectName, 'Brug, fase 2');
  });

  test('specimens beyond the declared number are kept', async () => {
    const numbers = async (...lines) => {
      const bore = await parseGefFile(
        ['#GEFID= 1,1,0', '#REPORTCODE= GEF-BORE-Report,1,0,0', ...lines, '#EOH=', ''].join('\n'),
        'bore.gef',
      );
      return bore.processed.specimens.map((s) => s.specimenNumber);
    };
    const first = '#SPECIMENVAR= 11, 1, m, top';
    const third = '#SPECIMENTEXT= 25, T4, code';
    const last = '#SPECIMENTEXT= 1410, D, methode';
    assert.deepEqual(await numbers('#SPECIMENVAR= 1, 1, -, aantal', first, third), [1, 3]);
    assert.deepEqual(await numbers(first, last), [1, 200]);
    assert.deepEqual(await numbers('#SPECIMENVAR= 1, 2, -, aantal', first), [1, 2]);
    assert.deepEqual(await numbers('#SPECIMENTEXT= 1, folie, opm', '#SPECIMENVAR= 18, -, m, top'), []);
    assert.equal((await numbers('#SPECIMENVAR= 1, 1e9, -, aantal')).length, 200);
  });

  test('a specimen without a depth has null, not 0', async () => {
    const bore = await parseGefFile(
      [
        '#GEFID= 1,1,0', '#REPORTCODE= GEF-BORE-Report,1,0,0',
        '#SPECIMENVAR= 1, 2, -, aantal', '#SPECIMENVAR= 11, 0, m, top',
        '#SPECIMENVAR= 12, 0.5, m, onder', '#SPECIMENVAR= 19, 1.5, m, onder',
        '#EOH=', '',
      ].join('\n'),
      'bore.gef',
    );
    assert.deepEqual(
      bore.processed.specimens.map((s) => [s.depthTop, s.depthBottom]),
      [[0, 0.5], [null, 1.5]],
    );
    assert.deepEqual(bore.warnings.filter((w) => w.type === 'missingSpecimenDepth'), [
      { type: 'missingSpecimenDepth', filename: 'bore.gef', specimenNumber: 2, missing: ['depthTop'] },
    ]);
  });

  test('a #CHILD that cannot be read gives a warning, not an error', async () => {
    const file = await parse(
      'example_bore.gef',
      '#CHILD= sapro.gef, 1.25',
      '#CHILD= 0, a.gef',
      '#CHILD= 1',
      '#CHILD= 2, goed.gef',
    );
    assert.ok(file.layers.length > 0);
    assert.equal(file.processed.children.at(-1).reference, 'goed.gef');
    assert.deepEqual(
      file.warnings.filter((w) => w.type === 'invalidChild').map((w) => w.value),
      ['sapro.gef, 1.25', '0, a.gef', '1'],
    );
  });

  test('a void length does not shift the depth of later rows', async () => {
    const cpt = (columns, rows) =>
      parseGefFile(
        [
          '#GEFID= 1,1,0', '#REPORTCODE= GEF-CPT-Report,1,1,0', '#ZID= 31000, 1',
          ...columns.map((q, i) => `#COLUMNINFO= ${i + 1}, m, kolom ${q}, ${q}`),
          '#COLUMNVOID= 1, -99', '#EOH=', ...rows,
        ].join('\n'),
        'void.gef',
      );
    const lengths = [10, 11, -99, 13];
    for (const columns of [[1, 9, 10], [1, 8, 2], [1, 2, 3], [11, 2, 3]]) {
      const { data } = await cpt(columns, lengths.map((l) => `${l} 0 0`));
      assert.deepEqual(data.map((r) => r.trueDepth), [10, 11, undefined, 13], String(columns));
      assert.deepEqual(data.map((r) => r.elevation), [-9, -10, undefined, -12], String(columns));
    }
  });

  test('a layer without a depth is left out with a warning', async () => {
    const [header] = read('example_bore.gef').split(/(?<=#EOH[^\n]*\n)/);
    const { layers, warnings } = await parseGefFile(
      `${header}0;0.55;0;60;'Ks2';!\n;1.98;0;70;'Ks3';!\n1.98;;0;60;'Ks2';!\n`,
      'bore.gef',
    );
    assert.equal(layers.length, 1);
    assert.equal(warnings.filter((w) => w.type === 'invalidDepth').length, 2);
    assert.ok(!warnings.some((w) => w.type === 'invertedDepth'));
  });

  test('code fields in lowercase or with an unusual code', () => {
    const lowercase = decodeBoreLayer(['Zs1', 'gr']);
    assert.equal(lowercase.soilText, 'Zand, zwak siltig, grijs');
    assert.equal(lowercase.remark, undefined);
    const mixed = decodeBoreLayer(['Zs1', 'GR SCH1 Ks1h5', 'GR M250-800']);
    assert.deepEqual(mixed.details.colors.map((c) => c.main), ['GR', 'GR']);
    assert.deepEqual(mixed.details.unknown, ['Ks1h5', 'M250-800']);
    assert.ok(mixed.details.shellContent);
    for (const remark of ['As', 'STKL 20-30 cm', 'nat zand', 'Ondergrens scherp', 'GR met puin']) {
      assert.equal(decodeBoreLayer(['Zs1', remark]).remark, remark);
    }
  });

  test('Dutch fields settle that variable 130 is the Dutch one', async () => {
    const { processed } = await parse(
      'example_cpt.gef',
      '#MEASUREMENTTEXT= 1100, HDPE, filter',
      '#MEASUREMENTVAR= 130, 35, mm, conusdiameter',
    );
    const cone = Object.values(processed.measurements).find((m) => m.metadata.id === 130);
    assert.match(cone.metadata.description, /diameter/i);
  });

  test('PROCEDURECODE is only a report code when it names a report', async () => {
    const file = (code) =>
      parseGefFile(`#GEFID= 1,1,0\n#PROCEDURECODE= ${code}\n#EOH=\n`, 'cpt.gef');
    const missing = ({ warnings }) =>
      warnings.filter((w) => w.type === 'missingRequiredItem').map((w) => w.header + (w.id ?? ''));
    const nen = await file('NEN5140,1,2,0');
    assert.equal(nen.processed.reportCode, undefined);
    assert.ok(missing(nen).includes('REPORTCODE'));
    assert.ok(!missing(nen).includes('MEASUREMENTTEXT9'));
    const old = await file('CPT-Report,1,0,0');
    assert.equal(old.processed.reportCode, 'CPT-Report v1.0.0');
    assert.ok(!missing(old).includes('REPORTCODE'));
  });
});
