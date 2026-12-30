import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { __setGeorocLibraryForTests, toMineralReference, toRockReference } from '../data/georocReference';
import { classifyBatchRow, exportBatchComprehensiveCSV, parseCSV, processBatchCSV } from './csv';

describe('batch rows', () => {
  it('keeps the composition of an element-only CSV, so Inspect and Edit are not blank', () => {
    const { rows } = parseCSV('Sample,Si,Al,Fe,Mg,Ca,Na,K\nE1,23.5,8.1,7.6,4.7,8.2,1.9,0.1');
    const [row] = processBatchCSV(rows);
    expect(row.rawOxides.SiO2).toBeCloseTo(50.3, 0);
    // Saving the editor without changes reproduces the same classification.
    const again = classifyBatchRow(row.rowNumber, row.sampleId, row.rawOxides);
    expect(again.primaryName).toBe(row.primaryName);
    expect(again.totalWt).toBeCloseTo(row.totalWt, 1);
  });
  it('refreshes rock class and notes when a row is re-classified', () => {
    const basalt = classifyBatchRow(1, 'a', { SiO2: 50.3, TiO2: 1.5, Al2O3: 15.4, FeOT: 9.9, MgO: 7.8, CaO: 11.4, Na2O: 2.7, K2O: 0.1 });
    const dunite = classifyBatchRow(1, 'a', { SiO2: 40.6, Al2O3: 0.85, FeOT: 9.2, MgO: 48.2, CaO: 0.6 });
    expect(basalt.rockClass).toMatch(/Volcanic/);
    expect([dunite.rockClass, dunite.mineralGroup]).not.toEqual([basalt.rockClass, basalt.mineralGroup]);
  });
});

it('classifies a row as what the user declared', () => {
  const ol = { SiO2: 40.6, FeOT: 9.2, MgO: 49.5, CaO: 0.1 };
  expect(classifyBatchRow(1, 'a', ol, { declaredAs: 'mineral' }).identifiedCategory).toBe('Mineral');
  expect(classifyBatchRow(1, 'a', ol, { declaredAs: 'whole_rock' }).identifiedCategory).toBe('Rock');
  const morb = { SiO2: 50.3, TiO2: 1.5, Al2O3: 15.4, FeOT: 9.9, MgO: 7.8, CaO: 11.5, Na2O: 2.7, K2O: 0.15 };
  const row = classifyBatchRow(1, 'a', morb, { declaredAs: 'plutonic' });
  expect(row.notes).toContain('stated by the user to be plutonic');
  expect([row.rockClass, row.declaredAs]).toEqual(['Igneous Plutonic', 'plutonic']);
});

it('reads back from its own export what the user declared', () => {
  const morb = { SiO2: 50.3, TiO2: 1.5, Al2O3: 15.4, FeOT: 9.9, MgO: 7.8, CaO: 11.5, Na2O: 2.7, K2O: 0.15 };
  for (const kind of ['mineral', 'whole_rock', 'plutonic', undefined] as const) {
    const csv = exportBatchComprehensiveCSV([classifyBatchRow(1, 'a', morb, { declaredAs: kind })]);
    expect(processBatchCSV(parseCSV(csv).rows)[0].declaredAs).toBe(kind);
  }
});

it('names a species, not the bare GEOROC label of its group', () => {
  const read = (f: string) => JSON.parse(readFileSync(`public/data/georoc-${f}.json`, 'utf8')).entries;
  __setGeorocLibraryForTests(read('rocks').map(toRockReference), read('minerals').map(toMineralReference));
  try {
    const cpx = { SiO2: 50.7, TiO2: 0.66, Al2O3: 3, Cr2O3: 0.13, FeOT: 8.84, CaO: 20.01, MgO: 14.62, MnO: 0.25, Na2O: 0.28 };
    const neph = { SiO2: 43, Al2O3: 33.9, FeOT: 0.5, K2O: 4.8, Na2O: 15.9 };
    const row = (o: Record<string, number>) => classifyBatchRow(1, 'a', o, { declaredAs: 'mineral' });
    expect(row(cpx).primaryName).toMatch(/clinopyroxene|augite/i);
    expect([row(neph).primaryName, row(neph).secondaryName]).not.toContain('Feldspathoid');
    expect(row(neph).primaryName).toBe('Nepheline');
    // The second match is another mineral, not the same one from the other library.
    const ilm = row({ TiO2: 50.3, FeOT: 46.2, MgO: 1.8, MnO: 0.6, Al2O3: 0.1 });
    expect(ilm.primaryName).toMatch(/^Ilmenite/);
    expect(ilm.secondaryName).not.toMatch(/^Ilmenite/);
  } finally {
    __setGeorocLibraryForTests([], []);
  }
});
