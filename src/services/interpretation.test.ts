import { describe, expect, it } from 'vitest';
import { buildRuleBasedInterpretation } from './interpretationService';
import { ROCKS_DATASET } from '../data/rocksDataset';
import { identifyGeochemicalSample } from '../utils/geochemEngine';

describe('rule-based interpretation', () => {
  it('gives a mineral its formula and no melt history', () => {
    const text = buildRuleBasedInterpretation(
      identifyGeochemicalSample({ SiO2: 40.8, FeO: 9.5, MgO: 49.6 }, 'olivine', 'oxide', { sampleType: 'mineral' })
    );
    expect(text).toContain('Structural formula');
    expect(text).not.toMatch(/Mg#|melt|normative|Normative/);
  });
  it('draws only the conclusions that suit the rock', () => {
    const say = (id: string) => {
      const r = ROCKS_DATASET.find((x) => x.name.startsWith(id))!;
      return buildRuleBasedInterpretation(identifyGeochemicalSample(r.meanOxides, r.name));
    };
    expect(say('I-type Granite')).toContain('range of I-type');
    expect(say('S-type Granite')).toContain('S-type (sediment-derived)');
    expect(say('Phonolite')).not.toContain('comendite');
    expect(say('Picrite')).toContain('near-primary melt');
    for (const id of ['Limestone', 'Dolostone', 'Marine Shale', 'Serpentinite', 'Dunite', 'Lherzolite']) {
      expect(say(id)).not.toMatch(/near-primary melt|fractionated|evolved|normative nepheline/);
    }
  });
  it('does not place a sample in a field when it lies outside the TAS diagram', () => {
    const text = buildRuleBasedInterpretation(
      identifyGeochemicalSample({ SiO2: 20, CaO: 50, MgO: 20, FeO: 10 }, 'x', 'oxide', { sampleType: 'whole_rock' })
    );
    expect(text).toContain('lies outside the TAS diagram');
  });
});
