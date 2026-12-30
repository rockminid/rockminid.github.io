import { afterAll, describe, expect, it } from 'vitest';
import { MINERALS_DATASET } from '../data/mineralsDataset';
import { oxidesFromMoles } from '../data/mineralsExtended';
import fs from 'node:fs';
import path from 'node:path';
import {
  structuralFormula,
  structureSpecFor,
  endMembers,
  STRUCTURE_SPECS,
} from './mineralStoichiometry';
import { CLOSE_MATCH_MIN, identifyGeochemicalSample, resolveIron } from './geochemEngine';
import { OxideComposition } from '../types/geochem';
import {
  ALBITE, ANORTHITE, APATITE_OXIDES, DIOPSIDE, ENSTATITE, FAYALITE, FORSTERITE,
  ILMENITE, N_MORB, ORTHOCLASE, PYROPE, QUARTZ,
} from './__fixtures__/endmembers';
import {
  __setGeorocLibraryForTests,
  toMineralReference,
  toRockReference,
} from '../data/georocReference';

/**
 * Structural formulae are exact by stoichiometry, so these are hard checks:
 * pure forsterite MUST give 3.00 cations on 4 oxygens, pure diopside 4.00 on
 * 6, pure anorthite 5.00 on 8.
 */

describe('structural formula on the correct oxygen basis', () => {
  const cases: Array<[string, OxideComposition, string, number, number]> = [
    ['forsterite', FORSTERITE, 'olivine', 4, 3],
    ['fayalite', FAYALITE, 'olivine', 4, 3],
    ['enstatite', ENSTATITE, 'orthopyroxene', 6, 4],
    ['diopside', DIOPSIDE, 'clinopyroxene', 6, 4],
    ['albite', ALBITE, 'plagioclase', 8, 5],
    ['anorthite', ANORTHITE, 'plagioclase', 8, 5],
    ['orthoclase', ORTHOCLASE, 'sanidine', 8, 5],
    ['quartz', QUARTZ, 'quartz', 2, 1],
    ['ilmenite', ILMENITE, 'ilmenite', 3, 2],
  ];

  for (const [label, comp, mineral, oxy, cations] of cases) {
    it(`gives pure ${label} ${cations}.00 cations on ${oxy} oxygens`, () => {
      const spec = structureSpecFor(mineral)!;
      expect(spec.oxygenBasis).toBe(oxy);
      const f = structuralFormula(comp, spec);
      expect(f.cationSum).toBeCloseTo(cations, 2);
      expect(f.fit).toBeGreaterThan(0.95);
    });
  }

  it('rejects an olivine analysis tested against a pyroxene structure', () => {
    const f = structuralFormula(FORSTERITE, structureSpecFor('clinopyroxene')!);
    // Mg2SiO4 recast on 6 oxygens gives 4.5 cations, not 4.
    expect(f.fit).toBeLessThan(0.2);
  });

  it('rejects a pyroxene analysis tested against an olivine structure', () => {
    const f = structuralFormula(DIOPSIDE, structureSpecFor('olivine')!);
    expect(f.fit).toBeLessThan(0.2);
  });

  it('accepts both ends of the olivine solid solution', () => {
    const spec = structureSpecFor('olivine')!;
    // Fo100 and Fa100 are far apart in oxide space but structurally identical.
    expect(structuralFormula(FORSTERITE, spec).fit).toBeGreaterThan(0.95);
    expect(structuralFormula(FAYALITE, spec).fit).toBeGreaterThan(0.95);
  });

  it('checks tetrahedral occupancy where it is diagnostic', () => {
    const f = structuralFormula(ANORTHITE, structureSpecFor('plagioclase')!);
    expect(f.tetrahedral).toBeCloseTo(4, 1); // Si2Al2
  });

  it('handles FeOT-only analyses', () => {
    const f = structuralFormula({ SiO2: 38.5, MgO: 43.0, FeOT: 18.5 }, structureSpecFor('olivine')!);
    expect(f.cationSum).toBeCloseTo(3, 1);
  });

  it('returns a readable formula string', () => {
    const f = structuralFormula(FORSTERITE, structureSpecFor('olivine')!);
    expect(f.text).toMatch(/Si1\.00/);
    expect(f.text).toMatch(/O4$/);
  });
});

describe('end-member proportions', () => {
  it('reports Fo100 for forsterite and Fo0 for fayalite', () => {
    const spec = structureSpecFor('olivine')!;
    expect(endMembers('olivine', structuralFormula(FORSTERITE, spec))?.value).toBe('Fo100');
    expect(endMembers('olivine', structuralFormula(FAYALITE, spec))?.value).toBe('Fo0');
  });

  it('reports An100 for anorthite and Ab100 for albite', () => {
    const spec = structureSpecFor('plagioclase')!;
    expect(endMembers('plagioclase', structuralFormula(ANORTHITE, spec))?.value).toContain('An100');
    expect(endMembers('plagioclase', structuralFormula(ALBITE, spec))?.value).toContain('Ab100');
  });

  it('reports Wo50 En50 for diopside', () => {
    const v = endMembers('diopside', structuralFormula(DIOPSIDE, structureSpecFor('diopside')!))?.value;
    expect(v).toContain('Wo50');
    expect(v).toContain('En50');
  });
});

describe('spec lookup', () => {
  it('prefers the most specific match in a compound name', () => {
    expect(structureSpecFor('Augite (Clinopyroxene)')!.oxygenBasis).toBe(6);
    expect(structureSpecFor('Omphacite (HP Clinopyroxene)')!.oxygenBasis).toBe(6);
  });

  it('falls back to the mineral group', () => {
    expect(structureSpecFor('Some Unlisted Silicate', 'Tectosilicate')!.oxygenBasis).toBe(8);
  });

  it('every spec has a plausible oxygen basis and cation total', () => {
    for (const [name, s] of Object.entries(STRUCTURE_SPECS)) {
      expect(s.oxygenBasis, name).toBeGreaterThan(0);
      expect(s.idealCations, name).toBeGreaterThan(0);
      expect(s.idealCations, name).toBeLessThanOrEqual(s.oxygenBasis);
    }
  });
});

describe('end-to-end mineral identification', () => {
  it('identifies a forsteritic olivine as olivine', () => {
    const r = identifyGeochemicalSample(
      { SiO2: 40.8, MgO: 49.4, FeO: 9.2, MnO: 0.14, NiO: 0.36 },
      'Olivine',
      'oxide',
      { sampleType: 'mineral' }
    );
    expect(r.bestOverall.reference.name.toLowerCase()).toContain('olivine');
  });

  it('identifies a diopsidic augite as a pyroxene, not an amphibole', () => {
    const r = identifyGeochemicalSample(
      { SiO2: 51.8, TiO2: 0.7, Al2O3: 3.2, FeO: 6.1, MgO: 16.4, CaO: 21.0, Na2O: 0.4 },
      'Cpx',
      'oxide',
      { sampleType: 'mineral' }
    );
    expect(r.bestOverall.reference.name.toLowerCase()).toMatch(/pyroxene|augite|diopside/);
  });

  it('identifies a labradorite as a feldspar', () => {
    const r = identifyGeochemicalSample(
      { SiO2: 52.5, Al2O3: 29.5, CaO: 12.5, Na2O: 4.1, K2O: 0.25, FeO: 0.4 },
      'Plag',
      'oxide',
      { sampleType: 'mineral' }
    );
    expect(r.bestOverall.reference.name.toLowerCase()).toMatch(/feldspar|plagioclase|labradorite|anorthite|bytownite/);
  });

  it('no longer proposes a mineral as a good match for a whole-rock basalt', () => {
    // Oxide distance alone ranked hornblende and omphacite highly for N-MORB.
    // The structural test rejects them: a whole rock does not normalize to
    // any single mineral formula.
    const r = identifyGeochemicalSample(N_MORB, 'MORB');
    expect(r.topMinerals[0].similarity).toBeLessThan(45);
    expect(r.bestOverall.type).toBe('rock');
  });

  it('attaches the structural formula to mineral matches', () => {
    const r = identifyGeochemicalSample(
      { SiO2: 40.8, MgO: 49.4, FeO: 9.2 },
      'Olivine',
      'oxide',
      { sampleType: 'mineral' }
    );
    const top = r.topMinerals[0];
    expect(top.structuralFormula).toBeDefined();
    expect(top.structuralFormula!.cationSum).toBeGreaterThan(0);
    expect(top.structuralFit).toBeGreaterThan(0.5);
  });
});

describe('structures the GEOROC benchmark exposed', () => {
  it('fits pyrope as a garnet: Si alone fills the tetrahedral site', () => {
    const f = structuralFormula(PYROPE, STRUCTURE_SPECS.garnet);
    expect(f.cationSum).toBeCloseTo(8, 2);
    expect(f.tetrahedral).toBeCloseTo(3, 2);
    expect(f.fit).toBeGreaterThan(0.99);
    const r = identifyGeochemicalSample(PYROPE, 'Prp', 'oxide', { sampleType: 'mineral' });
    expect(r.bestOverall.reference.name).toMatch(/Pyrope/);
  });

  it('gives apatite 8 cations on its 12.5 O oxide basis', () => {
    const f = structuralFormula(APATITE_OXIDES, STRUCTURE_SPECS.apatite);
    expect(f.cationSum).toBeCloseTo(8, 2);
    expect(f.fit).toBeGreaterThan(0.99);
  });

  it('recovers Fe3+ by charge balance for a magnetite reported as FeOT', () => {
    // Fe3O4 with all iron reported as FeO: 3 x 71.844 / 215.532 = 100%,
    // so the analysis is FeOT alone; Droop (1987) must give Fe2+1 Fe3+2.
    const f = structuralFormula({ FeOT: 100 }, STRUCTURE_SPECS.magnetite);
    expect(f.cationSum).toBeCloseTo(3, 3);
    expect(f.apfu.Fe3).toBeCloseTo(2, 2);
    expect(f.apfu.Fe2).toBeCloseTo(1, 2);
    expect(f.fit).toBeGreaterThan(0.99);
  });
});

describe('sample-type inference from the structural fit', () => {
  afterAll(() => __setGeorocLibraryForTests([], []));

  it('treats a clean olivine analysis as a mineral, not a dunite', () => {
    // Compositionally a pure olivine and a dunite are nearly identical; only
    // the structural test separates them. The mineral must score at least as
    // well as the best rock, which it does once the GEOROC olivine
    // distributions are loaded (the curated Fo80 reference alone is too far
    // from Fo90 to outscore the dunite).
    const dir = path.resolve(__dirname, '../../public/data');
    const lib = (f: string) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).entries;
    __setGeorocLibraryForTests(
      lib('georoc-rocks.json').map(toRockReference),
      lib('georoc-minerals.json').map(toMineralReference)
    );
    const r = identifyGeochemicalSample({ SiO2: 41.5, MgO: 49.5, FeO: 8.8, MnO: 0.15, NiO: 0.35 }, 'Fo90');
    expect(r.bestOverall.type).toBe('mineral');
    expect(r.sampleType).toBe('mineral');
    expect(r.sampleTypeWasInferred).toBe(true);
  });

  it('treats a basalt as a whole rock', () => {
    const r = identifyGeochemicalSample(N_MORB, 'MORB');
    expect(r.bestOverall.type).toBe('rock');
    expect(r.sampleType).not.toBe('mineral');
  });

  it('takes phosphorus as the sign of a whole rock', () => {
    // A trachyte close to anorthoclase.
    const trachyte = { SiO2: 66.5, TiO2: 0.3, Al2O3: 18.5, FeOT: 1.2, CaO: 0.6, Na2O: 7.4, K2O: 5.3 };
    expect(identifyGeochemicalSample(trachyte, 'x').sampleType).toBe('mineral');
    expect(identifyGeochemicalSample({ ...trachyte, P2O5: 0.12 }, 'x').bestOverall.type).toBe('rock');
    expect(identifyGeochemicalSample({ SiO2: 99.5, P2O5: 0.2 }, 'x').bestOverall.reference.name).toBe('Quartz');
    expect(identifyGeochemicalSample({ CaO: 55.6, P2O5: 42.2 }, 'x').bestOverall.type).toBe('mineral');
  });

  it('honours an explicit declaration over the inference', () => {
    const r = identifyGeochemicalSample(
      { SiO2: 41.5, MgO: 49.5, FeO: 8.8 },
      'Fo90',
      'oxide',
      { sampleType: 'whole_rock' }
    );
    expect(r.bestOverall.type).toBe('rock');
    expect(r.sampleTypeWasInferred).toBe(false);
  });
});

describe('every curated mineral identifies itself', () => {
  // Pairs that are chemically identical once water is removed, so no
  // major-element method can separate them; the higher total of the
  // anhydrous phase does not exceed the 8 wt% total tolerance.
  const IDENTICAL_ANHYDROUS: Record<string, string> = { 'min-analcime': 'min-jadeite' };

  it.each(MINERALS_DATASET.map((m) => [m.name, m] as const))('%s', (_name, m) => {
    const r = identifyGeochemicalSample(m.idealOxides, m.name, 'oxide', { sampleType: 'mineral' });
    const top = r.topMinerals[0].reference.id;
    expect([m.id, IDENTICAL_ANHYDROUS[m.id]]).toContain(top);
  });

  it('names every member of the wide Fe-Mg series', () => {
    // Moles of oxide per formula at Mg/(Mg + Fe) = x. Fo50 was "Andradite" and En30 "Aegirine".
    const series: Array<[RegExp, (x: number) => Record<string, number>, number[]?]> = [
      [/olivine|forsterite|fayalite/i, (x) => ({ MgO: 2 * x, FeO: 2 - 2 * x, SiO2: 1 })],
      [/orthopyroxene/i, (x) => ({ MgO: 2 * x, FeO: 2 - 2 * x, SiO2: 2 })],
      [/pigeonite/i, (x) => ({ CaO: 0.24, MgO: 1.76 * x, FeO: 1.76 - 1.76 * x, SiO2: 2 }), [0.2, 0.7]],
      [/phlogopite|biotite|annite/i, (x) => ({ K2O: 0.5, MgO: 3 * x, FeO: 3 - 3 * x, Al2O3: 0.5, SiO2: 3, H2O: 1 })],
      [/chlorite/i, (x) => ({ MgO: 5 * x, FeO: 5 - 5 * x, Al2O3: 1, SiO2: 3, H2O: 4 })],
      [/periclase|w[üu]stite/i, (x) => ({ MgO: x, FeO: 1 - x })],
    ];
    const wrong: string[] = [];
    for (const [name, moles, [from, to] = [0, 1.01]] of series) {
      for (let x = from; x < to; x += 0.1) {
        const top = identifyGeochemicalSample(oxidesFromMoles(moles(x)), 's', 'oxide', { sampleType: 'mineral' }).topMinerals[0];
        if (!name.test(top.reference.name) || top.similarity < CLOSE_MATCH_MIN) wrong.push(`${name} x=${x.toFixed(1)}: ${top.reference.name} ${top.similarity}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('is named the same however its iron is reported', () => {
    const wrong: string[] = [];
    for (const m of MINERALS_DATASET) {
      const { FeO: _2, Fe2O3: _3, FeOT: _t, Fe2O3T: _u, ...rest } = m.idealOxides;
      const fe = resolveIron(m.idealOxides).FeOT;
      if (fe < 1) continue;
      for (const iron of [{ FeO: fe }, { FeOT: fe }, { Fe2O3T: fe / 0.8998 }] as OxideComposition[]) {
        const top = identifyGeochemicalSample({ MnO: 0.3, ...rest, ...iron }, m.name, 'oxide', { sampleType: 'mineral' }).topMinerals[0];
        if (top.reference.id !== m.id) wrong.push(`${m.name} as ${Object.keys(iron)[0]}: ${top.reference.name}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('keeps a mineral a mineral when 0.2 wt% of a foreign oxide is added', () => {
    const flips: string[] = [];
    for (const m of MINERALS_DATASET) {
      // P2O5 is left out: it is evidence of a whole rock.
      for (const ox of ['SiO2', 'CaO', 'Na2O', 'K2O']) {
        if (m.idealOxides[ox]) continue;
        const r = identifyGeochemicalSample({ ...m.idealOxides, [ox]: 0.2 }, m.name);
        if (r.bestOverall.type !== 'mineral') flips.push(`${m.name} + ${ox}`);
      }
    }
    expect(flips).toEqual([]);
  });

  it('separates a carbonate from the oxide of the same cation by its low total', () => {
    // Microprobe calcite: CaO only, CO2 not measured, total ~56 wt%.
    const r = identifyGeochemicalSample({ CaO: 55.8, MgO: 0.4 }, 'Cc', 'oxide', { sampleType: 'mineral' });
    expect(r.topMinerals[0].reference.name).toBe('Calcite');
    const p = identifyGeochemicalSample({ MgO: 99.6, FeO: 0.3 }, 'Per', 'oxide', { sampleType: 'mineral' });
    expect(p.topMinerals[0].reference.name).toBe('Periclase');
  });
});

describe('each mineral is tested against its own structure', () => {
  it('reads the species before the group in brackets', () => {
    expect(structureSpecFor('Pigeonite (Low-Ca Clinopyroxene)', 'Inosilicate')).toBe(STRUCTURE_SPECS.pigeonite);
    expect(structureSpecFor('Andradite', 'Nesosilicate')?.oxygenBasis).toBe(12);
    expect(structureSpecFor('Kalsilite', 'Tectosilicate')?.oxygenBasis).toBe(4);
  });

  it('rejects compositions that only share a cation total', () => {
    // The engine takes a mineral at a fit of 0.75 or more.
    const fit = (name: string, ox: Record<string, number>) => structuralFormula(ox, STRUCTURE_SPECS[name]).fit;
    const sanidine = { SiO2: 65.2, Al2O3: 19.6, CaO: 0.9, K2O: 5.0, Na2O: 9.1 };
    const muscovite = { SiO2: 47, Al2O3: 36, FeOT: 1.5, MgO: 0.8, Na2O: 0.6, K2O: 10 };
    expect(fit('mica', sanidine)).toBeLessThan(0.5);
    expect(fit('sericite', sanidine)).toBeLessThan(0.5);
    expect(fit('mica', muscovite)).toBeGreaterThan(0.8);
    expect(fit('sericite', muscovite)).toBeGreaterThan(0.8);
    const komatiite = { SiO2: 47.6, TiO2: 0.5, Al2O3: 5.3, FeOT: 12, CaO: 8.1, MgO: 24.2, MnO: 0.2 };
    const bronzite = { SiO2: 55, Al2O3: 1.5, FeOT: 10, CaO: 1.8, MgO: 31 };
    expect(fit('orthopyroxene', komatiite)).toBeLessThan(0.5);
    expect(fit('orthopyroxene', bronzite)).toBeGreaterThan(0.8);
  });
});

describe('limits that keep whole rocks and neighbouring minerals out', () => {
  const fit = (name: string, ox: Record<string, number>) => structuralFormula(ox, STRUCTURE_SPECS[name]).fit;

  it('an andesite is no feldspar, a komatiite no hornblende, a pyroxenite no cummingtonite', () => {
    const andesite = { SiO2: 59.3, TiO2: 0.9, Al2O3: 12.5, FeOT: 11.3, CaO: 5.4, MgO: 6.2, MnO: 0.2, K2O: 0.2, Na2O: 3.7 };
    const komatiite = { SiO2: 47.1, TiO2: 0.5, Al2O3: 9.4, FeOT: 11.4, CaO: 9, MgO: 21, MnO: 0.2, K2O: 0.1, Na2O: 1.3 };
    const pyroxenite = { SiO2: 54.5, TiO2: 0.2, Al2O3: 9.5, FeOT: 10, CaO: 5.9, MgO: 18.7, MnO: 0.2, K2O: 0.2, Na2O: 1.1 };
    expect(fit('sanidine', andesite)).toBeLessThan(0.1);
    expect(fit('hornblende', komatiite)).toBeLessThan(0.75);
    expect(fit('cummingtonite', pyroxenite)).toBeLessThan(0.5);
  });

  it('an amphibole is no garnet, a Cr-rich garnet no amphibole', () => {
    const pargasite = { SiO2: 41.3, TiO2: 0.8, Al2O3: 15.6, FeOT: 17.1, CaO: 11.4, MgO: 9.5, MnO: 0.3, K2O: 0.8, Na2O: 1.8 };
    const crPyrope = { SiO2: 39.6, TiO2: 0.1, Al2O3: 14.7, Cr2O3: 10.1, FeOT: 11.5, CaO: 8.8, MgO: 13.7, MnO: 0.6 };
    expect(fit('garnet', pargasite)).toBeLessThan(0.5);
    expect(fit('garnet', crPyrope)).toBeGreaterThan(0.9);
    expect(fit('hornblende', crPyrope)).toBeLessThan(0.2);
  });

  it('a zero in the Fe2O3 column does not switch off the ferric estimate', () => {
    const chromite = { TiO2: 6.3, Al2O3: 10.2, Cr2O3: 35.3, FeO: 32.9, MgO: 12.3, MnO: 0.5 };
    expect(fit('chromite', { ...chromite, Fe2O3: 0 })).toBeCloseTo(fit('chromite', chromite), 6);
    expect(fit('chromite', chromite)).toBeGreaterThan(0.9);
  });

  it('takes a feldspar with an imperfect total for a feldspar, not a trachyte', () => {
    const r = identifyGeochemicalSample({ SiO2: 66.2, Al2O3: 18.8, FeOT: 0.2, CaO: 0.5, K2O: 8.5, Na2O: 4.3, BaO: 0.9 }, 'Kfs');
    expect(r.sampleType).toBe('mineral');
    expect(r.bestOverall.reference.name).toMatch(/Sanidine|Orthoclase|Anorthoclase|Alkali Feldspar/);
  });
});
