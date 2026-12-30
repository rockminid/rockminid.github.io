import { structuralFormula, structureSpecFor } from './mineralStoichiometry';
import { describe, expect, it } from 'vitest';
import {
  autoColumnMap,
  decodeText,
  exportBatchComprehensiveCSV,
  exportBatchToCSV,
  mapHeaderToGeochem,
  parseCellValue,
  parseCSV,
  processBatchCSV,
  SAMPLE_BENCHMARK_CSVS,
} from './csv';

/**
 * Header mapping for batch CSV import.
 *
 * Iron is where laboratory exports disagree most, and where a mis-mapped
 * header does the most damage without any visible error: total iron read as
 * measured Fe2O3 makes every sample look fully oxidized, and a dropped iron
 * column makes the norm, Mg# and AFM projection meaningless.
 */
const key = (h: string) => mapHeaderToGeochem(h)?.key ?? null;

describe('iron headers', () => {
  it.each([
    ['FeO', 'FeO'],
    ['FEO(WT%)', 'FeO'],
    ['Fe2O3', 'Fe2O3'],
    ['FE2O3(WT%)', 'Fe2O3'],
  ])('reads %s as measured %s', (h, k) => {
    expect(key(h)).toBe(k);
  });

  it.each(['FeOT', 'FeO(T)', 'FeO_tot', 'FeOt', 'FEOT(WT%)', 'FeO*', 'FeO total', 'Total Fe'])(
    'reads %s as total iron expressed as FeO',
    (h) => {
      expect(key(h)).toBe('FeOT');
    }
  );

  it.each(['Fe2O3T', 'Fe2O3(T)', 'FE2O3T(WT%)', 'Fe2O3tot', 'Fe2O3*'])(
    'reads %s as total iron expressed as Fe2O3, not as measured ferric iron',
    (h) => {
      expect(key(h)).toBe('Fe2O3T');
    }
  );
});

describe('laboratory and journal tables', () => {
  it('reads the iron and the name of the point from a JEOL table', () => {
    const [r] = processBatchCSV(
      parseCSV('No.\tMgO(Mass%)\tSiO2(Mass%)\tFeO(Mass%)\tFeO(Mol%)\tComment\n1\t48.6\t40.9\t10.2\t5\tol-1').rows
    );
    expect(r.sampleId).toBe('ol-1');
    expect(r.rawOxides).toEqual({ MgO: 48.6, SiO2: 40.9, FeO: 10.2 });
  });

  it.each([
    [',', 'Table 2; whole rock\n,BR-1,GR-2\nRock type,Basalt,Granite\nMajor (wt%)\nSiO2,50.3,73.4\nAl2O3,15.4,14.6\nMgO,7.8,.52\nTrace (ppm)\nBa,"1,250",800'],
    [';', 'Table 1; rocks\n;BR-1;GR-2\nSiO2;50,3;73,4\nAl2O3;15,4;14,6\nMgO;7,8;0,52\nBa;1250;800'],
  ])('turns a table with the samples in columns (%s)', (_d, text) => {
    const [a, b] = processBatchCSV(parseCSV(text).rows);
    expect([a.sampleId, b.sampleId]).toEqual(['BR-1', 'GR-2']);
    expect(a.rawOxides).toEqual({ SiO2: 50.3, Al2O3: 15.4, MgO: 7.8 });
    expect(b.rawOxides).toEqual({ SiO2: 73.4, Al2O3: 14.6, MgO: 0.52 });
    expect(a.traceElements).toEqual({ Ba: 1250 });
  });

  it('finds the delimiter below a title with a comma', () => {
    expect(parseCSV('Table 1, majors\nSample;SiO2;MgO;FeO\nA;50,1;8,1;10,1').headers).toEqual(['Sample', 'SiO2', 'MgO', 'FeO']);
  });

  it('leaves out an uncertainty or mark behind a number', () => {
    expect(['52.3(4)', '52.3 ± 0.2', '52.3*', '12,345.6'].map((v) => parseCellValue(v))).toEqual([52.3, 52.3, 52.3, 12345.6]);
  });

  it('decodes the encodings Excel writes', () => {
    const utf16 = new Uint8Array([0xff, 0xfe, ...[...'Réu'].flatMap((c) => [c.charCodeAt(0), 0])]);
    expect(decodeText(utf16.buffer)).toContain('Réu');
    expect(decodeText(new Uint8Array([0x52, 0xe9, 0x75]).buffer)).toBe('Réu');
    expect(decodeText(new Uint8Array(new TextEncoder().encode('Réu')).buffer)).toBe('Réu');
  });
});

describe('header variants', () => {
  it.each([
    ['SiO₂ (wt%)', 'SiO2'], ['TFe₂O₃', 'Fe2O3T'], ['T-FeO', 'FeOT'], ['Sample No.', 'sample_id'],
    ['SO3', 'SO3'], ['BaO (wt%)', 'BaO'], ['ZrO2', 'ZrO2'], ['H₂O⁺', 'H2O+'],
  ])('reads %s as %s', (h, k) => expect(key(h)).toBe(k));

  it('identifies zircon and anhydrite, and leaves a bare ppm column out', () => {
    const rows = parseCSV('Sample,SiO2,ZrO2,CaO,SO3,Cr\nz,32.8,67.2,,,\na,,,41.2,58.8,\nq,99.8,,,,250').rows;
    const [z, a, q] = processBatchCSV(rows);
    expect(z.primaryName).toMatch(/zircon/i);
    expect(structuralFormula(z.rawOxides, structureSpecFor('Zircon')!)?.cationSum).toBeCloseTo(2, 1);
    expect(a.primaryName).toMatch(/anhydrite/i);
    // A trace of CaO must not turn barite into a rock.
    expect(processBatchCSV(parseCSV('Sample,BaO,SO3,CaO\nb,65.7,34.3,0.14').rows)[0].primaryName).toMatch(/barite/i);
    expect(q.totalWt).toBeCloseTo(99.8, 3);
  });
});

describe('columns that must not replace a measured oxide', () => {
  it.each(['SiO2 err', 'SiO2 1SD', 'SiO2_2s', 'SiO2 (mol%)', 'SiO2 %RSD', 'SiO2 D.L.', 'Cr2O3 ppm', 'Na2O+K2O', 'K2O/Na2O', 'FeO*/MgO', 'MgO#', 'MnO2'])(
    'ignores %s', (h) => expect(key(h)).toBeNull());
  it.each([['Fe (wt%)', 'Fe'], ['Aluminium', 'Al'], ['L.O.I.', 'LOI'], ['ΣFeO', 'FeOT'], ['H2OP(WT%)', 'H2O+'], ['H2OM(WT%)', 'H2O'], ['H2O+ (wt%)', 'H2O+'], ['SiO2 mass%', 'SiO2']])(
    'still reads %s as %s', (h, k) => expect(key(h)).toBe(k));

  it('reads the first of two equal columns, below a title line', () => {
    const { headers, rows } = parseCSV('Etna survey\nSample,SiO2,Al2O3,MgO,SiO2,SiO2 err\na,50,15,8,1.83,0.4');
    expect(headers).toContain('SiO2 (2)');
    expect(processBatchCSV(rows)[0].rawOxides).toEqual({ SiO2: 50, Al2O3: 15, MgO: 8 });
  });

  it('reads its own full export back unchanged', () => {
    const first = processBatchCSV(parseCSV(SAMPLE_BENCHMARK_CSVS.crustalAndSedimentarySuite).rows);
    const again = processBatchCSV(parseCSV(exportBatchComprehensiveCSV(first)).rows);
    expect(again.map((r) => r.rawOxides)).toEqual(first.map((r) => r.rawOxides));
  });

  it('does not name a rock from a row without oxide values', () => {
    const r = processBatchCSV(parseCSV('Sample,SiO2,Al2O3\n,wt%,wt%\na,bdl,tr').rows);
    expect(r.map((x) => x.primaryName)).toEqual(['No oxide data', 'No oxide data']);
    // GEOROC lists samples with a single oxide: nothing in the library resembles them.
    const lone = processBatchCSV(parseCSV('Sample,K2O\na,1.2').rows)[0];
    expect([lone.primaryName, lone.secondaryName]).toEqual(['No close match', 'None']);
    expect(exportBatchComprehensiveCSV(r)).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe('volatile headers', () => {
  it('keeps LOI, H2O+, H2O and CO2 distinct', () => {
    expect(key('LOI')).toBe('LOI');
    expect(key('LOI(WT%)')).toBe('LOI');
    expect(key('H2O+')).toBe('H2O+');
    expect(key('H2O')).toBe('H2O');
    expect(key('CO2')).toBe('CO2');
    expect(key('CO2(WT%)')).toBe('CO2');
  });
});

describe('batch rows', () => {
  it('keeps the iron of a GEOROC-style export', () => {
    // Column names as GEOROC writes them. FEOT(WT%) previously matched no
    // mapping, so this basalt arrived with no iron at all.
    const csv = [
      'SAMPLE NAME,SIO2(WT%),TIO2(WT%),AL2O3(WT%),FEOT(WT%),MNO(WT%),MGO(WT%),CAO(WT%),NA2O(WT%),K2O(WT%),P2O5(WT%)',
      'MORB-1,50.4,1.5,15.3,10.2,0.17,7.8,11.6,2.6,0.14,0.12',
    ].join('\n');
    const [row] = processBatchCSV(parseCSV(csv).rows);
    expect(row.rawOxides.FeOT).toBeCloseTo(10.2, 6);
    expect(row.totalWt).toBeGreaterThan(99);
  });

  it('treats Fe2O3(T) as total iron, not as measured ferric iron', () => {
    const csv = [
      'Sample,SiO2,TiO2,Al2O3,Fe2O3(T),MnO,MgO,CaO,Na2O,K2O,P2O5',
      'BHVO-2,49.60,2.731,13.44,12.39,0.169,7.257,11.40,2.219,0.513,0.2685',
    ].join('\n');
    const [row] = processBatchCSV(parseCSV(csv).rows);
    expect(row.rawOxides.Fe2O3T).toBeCloseTo(12.39, 6);
    expect(row.rawOxides.Fe2O3).toBeUndefined();
  });

  it('treats unanalysed cells as missing, never as zero', () => {
    const csv = ['Sample,SiO2,Al2O3,MgO,K2O', 'X,50.1,NA,n.d.,'].join('\n');
    const [row] = processBatchCSV(parseCSV(csv).rows);
    expect(row.rawOxides.SiO2).toBeCloseTo(50.1, 6);
    expect('Al2O3' in row.rawOxides).toBe(false);
    expect('MgO' in row.rawOxides).toBe(false);
    expect('K2O' in row.rawOxides).toBe(false);
  });
});

describe('below-detection values and column mapping', () => {
  it('reads below-detection codes as bdl, not zero and not negative', () => {
    for (const v of ['<0.01', '< 0.05', 'bdl', 'b.d.l.', 'n.d.', 'ND', '-1', '-0.01', '<LOD', '-'])
      expect(parseCellValue(v), v).toBe('bdl');
    expect(parseCellValue('0,52')).toBe(0.52);
    expect(parseCellValue('49.8')).toBe(49.8);
    expect(parseCellValue('')).toBeUndefined();
    expect(parseCellValue('abc')).toBeUndefined();
  });

  it('leaves bdl oxides out of the analysis and says so in the notes', () => {
    const [r] = processBatchCSV([{ Sample: 'A', SiO2: '50', Al2O3: '15', FeOT: '10', MgO: '8', CaO: '11', Na2O: '2.5', K2O: '<0.01' }]);
    expect(r.rawOxides.K2O).toBeUndefined();
    expect(r.notes).toMatch(/below detection.*K2O/);
  });

  it('applies a user column map, including assigning an unrecognised header', () => {
    const rows = [{ Spec: 'X', Silica: '50', Al2O3: '15', FeOT: '10', MgO: '8', CaO: '11', Na2O: '2.5', K2O: '0.3' }];
    const auto = autoColumnMap(Object.keys(rows[0]));
    expect(auto.Silica).toBeNull();
    const [r] = processBatchCSV(rows, 10, { ...auto, Silica: 'SiO2', Spec: 'sample_id' });
    expect(r.rawOxides.SiO2).toBe(50);
    expect(r.sampleId).toBe('X');
  });
});

describe('trace element columns', () => {
  it('reads trace columns in ppm and keeps them out of the oxides', () => {
    const [r] = processBatchCSV([
      { Sample: 'T', SiO2: '50', Al2O3: '15', FeOT: '10', MgO: '8', CaO: '11', Na2O: '2.5', K2O: '0.3', La: '3.5', 'Yb (ppm)': '3.0', Nb: '<0.1' },
    ]);
    expect(r.traceElements).toEqual({ La: 3.5, Yb: 3.0 });
    expect(r.rawOxides.La).toBeUndefined();
    expect(autoColumnMap(['La', 'Zr_ppm', 'Silica'])).toEqual({ La: 'trace:La', Zr_ppm: 'trace:Zr', Silica: null });
  });
});

describe('RFC 4180 parsing', () => {
  it('keeps apostrophes, quoted commas, escaped quotes and quoted newlines', () => {
    const { headers, rows } = parseCSV(
      'Sample,Locality,SiO2\n' +
        "A,Devil's Tower,50.1\n" +
        'B,"Etna, Sicily",48.2\n' +
        'C,"the ""Big"" one",47\n' +
        'D,"line one\nline two",46\n'
    );
    expect(headers).toEqual(['Sample', 'Locality', 'SiO2']);
    expect(rows.map((r) => r.Locality)).toEqual([
      "Devil's Tower",
      'Etna, Sicily',
      'the "Big" one',
      'line one\nline two',
    ]);
    expect(rows.map((r) => r.SiO2)).toEqual(['50.1', '48.2', '47', '46']);
  });

  it('detects semicolon and tab delimiters and strips a byte-order mark', () => {
    expect(parseCSV('\uFEFFSample;SiO2\nX;50\n').rows).toEqual([{ Sample: 'X', SiO2: '50' }]);
    expect(parseCSV('Sample\tSiO2\r\nX\t50\r\n').rows).toEqual([{ Sample: 'X', SiO2: '50' }]);
  });
});

describe('comprehensive export', () => {
  it('writes every CIPW phase, one value per header, and no APFU for whole rocks', () => {
    const results = processBatchCSV(parseCSV(SAMPLE_BENCHMARK_CSVS.georocVolcanicSuite).rows);
    const csv = exportBatchComprehensiveCSV(results);
    const lines = parseCSV(csv);
    expect(lines.headers).toEqual(expect.arrayContaining(['CIPW_Ac', 'CIPW_Hm', 'CIPW_Cs', 'CIPW_Cc', 'Fe2O3T_raw', 'CIPW_Total']));
    const raw = csv.split('\n');
    const n = raw[0].split(',').length;
    for (const r of lines.rows) expect(Object.keys(r)).toHaveLength(n);
    // whole rocks: no structural formula columns
    expect(lines.rows[0].Si_apfu).toBe('');
  });
});

describe('sample names and re-import', () => {
  it('keeps a spreadsheet from running a sample name as a formula, and reads the name back', () => {
    const names = ['=1+1', '+cmd', '@SUM(A1)', '-5', '-A7'];
    const rows = processBatchCSV(names.map((n) => ({ Sample: n, SiO2: '50', MgO: '8', CaO: '11' })));
    const csv = exportBatchToCSV(rows);
    expect(csv).toMatch(/^'=1\+1,/m);
    expect(csv).toMatch(/^-5,/m);
    expect(processBatchCSV(parseCSV(csv).rows).map((r) => r.sampleId)).toEqual(names);
  });

  it('keeps the sample ID when a later text column mentions a name or an id', () => {
    const ids = (csv: string) => processBatchCSV(parseCSV(csv).rows).map((r) => r.sampleId);
    expect(ids('Sample,SiO2,Rock name,Residue\nKT-1,50,basalt,none')).toEqual(['KT-1']);
    expect(ids('ID,Sample,SiO2\n1,KT-1,50')).toEqual(['KT-1']);
    expect(ids('ID,SiO2\n7,50')).toEqual(['7']);
    expect(ids('Rock label,SiO2,Width\nKT-1,50,wide')).toEqual(['KT-1']);
  });

  it('reads every oxide back from its own full export', () => {
    const oxides = { SiO2: 40, FeO: 9, Fe2O3: 2, MgO: 20, CaO: 12, CO2: 6, H2O: 3, 'H2O+': 2, SO3: 0.5, BaO: 0.2, SrO: 0.1, ZrO2: 0.05 };
    const csv = `Sample,${Object.keys(oxides).join()}\nKT-1,${Object.values(oxides).join()}`;
    const first = processBatchCSV(parseCSV(csv).rows);
    const [again] = processBatchCSV(parseCSV(exportBatchComprehensiveCSV(first)).rows);
    expect(again.rawOxides).toEqual(oxides);
    expect([again.sampleId, again.primaryName]).toEqual(['KT-1', first[0].primaryName]);
  });
});
