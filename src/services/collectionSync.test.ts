import { describe, expect, it } from 'vitest';
import { mergeCloudSamples } from './collectionService';
import type { SavedSample } from '../types/geochem';

const s = (id: string, x: Partial<SavedSample> = {}): SavedSample => ({ id, name: id, oxides: { SiO2: 50 }, createdAt: '2026-01-01', ...x });
const cloud = (id: string) => s(id, { isSynced: true, seenInCloud: true });
const ids = (l: SavedSample[]) => l.map((x) => x.id).sort().join();

describe('merging the cloud collection', () => {
  it('brings in samples from another device', () => {
    expect(ids(mergeCloudSamples([], [cloud('a')], true))).toBe('a');
  });
  it('keeps a sample whose upload failed, even if it was once labelled synced', () => {
    const [kept] = mergeCloudSamples([s('a', { isSynced: true })], [], true);
    expect(kept).toMatchObject({ id: 'a', isSynced: false });
  });
  it('drops a sample deleted on another device, but only on word from the server', () => {
    expect(mergeCloudSamples([cloud('a')], [], true)).toEqual([]);
    expect(ids(mergeCloudSamples([cloud('a')], [], false))).toBe('a');
  });
});
