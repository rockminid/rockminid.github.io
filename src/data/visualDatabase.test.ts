import fs from 'node:fs';
import { expect, it } from 'vitest';
import { GeorocEntry, toMineralReference, toRockReference } from './georocReference';
import { MINERALS_DATASET } from './mineralsDataset';
import { ROCKS_DATASET } from './rocksDataset';
import { VISUAL_DATA_MAP } from './visualDatabase';

const entries = (kind: string) =>
  JSON.parse(fs.readFileSync(`public/data/georoc-${kind}.json`, 'utf8')).entries as GeorocEntry[];

it('every description belongs to a reference that exists', () => {
  const ids = new Set(
    [...ROCKS_DATASET, ...MINERALS_DATASET, ...entries('rocks').map(toRockReference), ...entries('minerals').map(toMineralReference)].map((r) => r.id)
  );
  expect(Object.keys(VISUAL_DATA_MAP).filter((id) => !ids.has(id))).toEqual([]);
});

it('descriptions are plain text, without markdown marks', () => {
  expect(Object.values(VISUAL_DATA_MAP).flatMap((v) => v.geologicalFacts).filter((f) => /\*\w/.test(f))).toEqual([]);
});
