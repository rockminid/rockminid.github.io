import { expect, it } from 'vitest';
import { MINERALS_DATASET } from '../data/mineralsDataset';
import { sameCompositionPhases } from './polymorphs';

it('lists the phases an analysis cannot separate from the match', () => {
  expect(sameCompositionPhases('Olivine (Fo80 Chrysolite)').join()).toContain('ringwoodite');
  expect(sameCompositionPhases('Fayalite (Fe-Olivine)')).toEqual(['ahrensite (high pressure)']);
  expect(sameCompositionPhases('Ferrosilite (En35 Orthopyroxene)').join()).toContain('majorite');
  expect(sameCompositionPhases('Anorthite (Plagioclase An90-100)').join()).not.toContain('lingunite');
  expect(sameCompositionPhases('Hematite')).toEqual(['maghemite']);
  expect(sameCompositionPhases('Serpentine (Antigorite / Lizardite)').join()).toContain('chrysotile');
  expect(sameCompositionPhases('Monticellite (Ca-Mg Olivine)')).toEqual([]);
  expect(sameCompositionPhases('Diopside (Clinopyroxene)')).toEqual([]);
  expect(MINERALS_DATASET.filter((m) => sameCompositionPhases(m.name).length).length).toBeGreaterThan(20);
});
