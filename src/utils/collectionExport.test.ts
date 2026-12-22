import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportCollectionToCSV, parseCSV, processBatchCSV } from './csv';
import { saveSampleToCollection } from '../services/collectionService';

const oxides = { SiO2: 50.3, Al2O3: 15.4, FeOT: 9.85, MgO: 7.8, CaO: 11.4, Na2O: 2.7, CO2: 0.1 };

describe('collection CSV', () => {
  it('survives awkward text and loads back through Bulk CSV with the same oxides', () => {
    const csv = exportCollectionToCSV([
      { id: '1', name: 'Site #3, "upper"', type: 'rock', oxides, notes: 'flow #2\r\nchilled margin' },
      { id: '2', name: 'second', type: 'rock', oxides, tags: ['XRF', 'arc'] },
    ]);
    const { headers, rows } = parseCSV(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0].TiO2).toBe(''); // not measured is blank, not zero
    expect(rows[1].Tags).toBe('XRF; arc');
    const [first] = processBatchCSV(rows);
    expect(headers).toContain('FeOT');
    expect(first.sampleId).toBe('Site #3, "upper"');
    expect(first.rawOxides).toEqual(oxides);
  });
});

describe('saving when browser storage refuses the write', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('reports the failure instead of claiming success', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } });
    await expect(saveSampleToCollection({ name: 'x', oxides }, null)).rejects.toThrow(/Not saved/);
  });
});
