import { describe, expect, it } from 'vitest';
import { classifyBatchRow, parseCSV, processBatchCSV } from './csv';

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
