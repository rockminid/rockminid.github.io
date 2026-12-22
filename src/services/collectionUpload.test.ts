// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';

const setDoc = vi.hoisted(() => vi.fn());
vi.mock('../lib/firebase', () => ({ loadFirebase: async () => ({ db: {} }) }));
vi.mock('firebase/firestore', () => ({ doc: (_: unknown, path: string, id: string) => `${path}/${id}`, setDoc }));

import { getLocalCollection, saveSampleToCollection } from './collectionService';

const user = { uid: 'u1' } as User;
const sample = { name: 'MORB', oxides: { SiO2: 50 } };
const online = (v: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(v);

describe('saving while signed in', () => {
  beforeEach(() => {
    localStorage.clear();
    setDoc.mockReset();
    online(true);
  });

  it('marks a sample as synced once the cloud has it', async () => {
    setDoc.mockResolvedValue(undefined);
    expect((await saveSampleToCollection(sample as never, user)).isSynced).toBe(true);
    expect(getLocalCollection()[0].isSynced).toBe(true);
    expect(setDoc.mock.calls[0][1]).not.toHaveProperty('seenInCloud');
  });

  it('keeps the sample, unsynced, when the upload fails', async () => {
    setDoc.mockRejectedValue(new Error('permission-denied'));
    expect((await saveSampleToCollection(sample as never, user)).isSynced).toBe(false);
    expect(getLocalCollection()).toMatchObject([{ name: 'MORB', isSynced: false }]);
  });

  it('does not wait for the cloud while offline', async () => {
    online(false);
    setDoc.mockReturnValue(new Promise(() => {}));
    expect((await saveSampleToCollection(sample as never, user)).isSynced).toBe(false);
  });
});
