import { expect, it } from 'vitest';
import { getDatabaseRefs } from './externalDatabases';
import { MINERALS_DATASET } from './mineralsDataset';
import { ROCKS_DATASET } from './rocksDataset';

it('links a reference to its own page, not to a neighbour with a similar number', () => {
  // These once opened alabandite, harmotome and clinopyroxenite.
  expect(getDatabaseRefs('Almandine (Fe-Garnet)').mindatUrl).toBe('https://www.mindat.org/min-452.html');
  expect(getDatabaseRefs('Hematite').mindatUrl).toBe('https://www.mindat.org/min-1856.html');
  expect(getDatabaseRefs(ROCKS_DATASET.find((r) => r.id === 'rock-rhyolite')!.name).mindatId).toBe('48451');
});

it('gives a GEOROC entry the details of the same mineral or rock', () => {
  expect(getDatabaseRefs('Forsterite')).toEqual(getDatabaseRefs('Forsterite (Mg-Olivine)'));
  expect(getDatabaseRefs('Dunite').mindatId).toBe('48408');
  expect(getDatabaseRefs('Garnet').mindatId).toBeUndefined();
});

it('searches by the plain mineral name when there is no number', () => {
  const zoisite = getDatabaseRefs('Zoisite / Clinozoisite (Epidote group)');
  expect(zoisite.mindatUrl).toBe('https://www.mindat.org/search.php?search=Zoisite');
  expect(zoisite.webmineralUrl).toBe('https://webmineral.com/data/Zoisite.shtml');
  for (const r of [...MINERALS_DATASET, ...ROCKS_DATASET]) {
    expect(getDatabaseRefs(r.name).rruffUrl, r.name).not.toMatch(/undefined|\/$|\(|%2F/);
  }
});
