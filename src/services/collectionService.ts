/**
 * Saved specimen collection.
 *
 * Local-first: every write hits localStorage synchronously, so the collection
 * works with no account and no network. Cloud mirroring is a best-effort
 * addition on top.
 *
 * The Firestore SDK is imported dynamically at each call site rather than at
 * the top of the module. A static import here pulled all ~528 kB of Firebase
 * into the entry chunk, so every visitor paid for it — including the majority
 * who never sign in.
 */

import type { User } from 'firebase/auth';
import { loadFirebase } from '../lib/firebase';
import { SavedSample } from '../types/geochem';

const LOCAL_STORAGE_KEY = 'geochem_saved_collection_v1';

// Get local collection from localStorage
export function getLocalCollection(): SavedSample[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Error reading local sample collection:', err);
    return [];
  }
}

// Alias for compatibility
export const getSavedCollection = getLocalCollection;

// Save local collection to localStorage
/** Fired on window after the local collection changes; 'storage' only reaches other tabs. */
export const COLLECTION_CHANGED_EVENT = 'rockmin-collection-changed';

/** Returns false when the browser refuses the write (storage full or blocked). */
export function saveLocalCollection(items: SavedSample[]): boolean {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event(COLLECTION_CHANGED_EVENT));
    return true;
  } catch (err) {
    console.error('Error saving local sample collection:', err);
    return false;
  }
}

/** A sample as uploaded: no undefined values, and without the local-only marker. */
function cloudCopy(sample: SavedSample, userId: string): SavedSample {
  const { seenInCloud: _local, ...rest } = sample;
  return JSON.parse(JSON.stringify({ ...rest, userId, isSynced: true, syncedToCloud: true }));
}

/**
 * The local list after a cloud update. A sample missing from the cloud is dropped only
 * when the server once confirmed it and now, from the server, no longer has it: it was
 * deleted on another device. Anything else is a save that has not been uploaded, so it stays.
 */
export function mergeCloudSamples(local: SavedSample[], cloud: SavedSample[], fromServer: boolean): SavedSample[] {
  const ids = new Set(cloud.map((s) => s.id));
  const kept = local
    .filter((s) => !ids.has(s.id) && !(fromServer && s.seenInCloud))
    .map((s) => (s.seenInCloud ? s : { ...s, isSynced: false, syncedToCloud: false }));
  const time = (s: SavedSample) => new Date(s.createdAt || s.savedAt || 0).getTime();
  return [...kept, ...cloud].sort((a, b) => time(b) - time(a));
}

// Save or create a sample in collection
export async function saveSampleToCollection(
  sample: Omit<SavedSample, 'id' | 'createdAt'> & { id?: string },
  user: User | null
): Promise<SavedSample> {
  const id = sample.id || `sample_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const now = new Date().toISOString();
  const sampleTypeVal = sample.sampleType || sample.type || 'custom';

  const fullSample: SavedSample = {
    ...sample,
    id,
    userId: user?.uid,
    sampleType: sampleTypeVal,
    type: sampleTypeVal,
    identifiedAs: sample.identifiedAs || sample.identifiedName,
    identifiedName: sample.identifiedName || sample.identifiedAs,
    // Marked as synced only once the server has it.
    isSynced: false,
    syncedToCloud: false,
    createdAt: now,
    savedAt: now,
    updatedAt: now,
  };

  // Always update local cache first for instant feedback
  const existing = getLocalCollection();
  const filtered = existing.filter((item) => item.id !== id);
  const updatedList = [fullSample, ...filtered];
  const storedLocally = saveLocalCollection(updatedList);

  // If signed in and cloud is configured, mirror to Firestore.
  const fb = user ? await loadFirebase() : null;
  if (!storedLocally && !fb) {
    throw new Error('Not saved: this browser refused the write (storage is full or blocked). Export your collection as CSV, then delete some samples or allow site data.');
  }
  if (user && fb) {
    const { doc, setDoc } = await import('firebase/firestore');
    const write = setDoc(doc(fb.db, `users/${user.uid}/savedSamples`, id), cloudCopy(fullSample, user.uid)).then(
      () => {
        fullSample.isSynced = fullSample.syncedToCloud = true;
        saveLocalCollection(getLocalCollection().map((s) => (s.id === id ? { ...s, isSynced: true, syncedToCloud: true } : s)));
      }
    );
    try {
      // Offline, the write stays queued and the promise does not settle, so do not wait for it.
      if (navigator.onLine || !storedLocally) await write;
      else write.catch((err) => console.warn('Cloud save failed:', err));
    } catch (err) {
      // Safe on this device; the next sync uploads it.
      if (!storedLocally) throw err;
      console.warn('Cloud save failed, kept on this device:', err);
    }
  }

  return fullSample;
}

// Delete sample from collection
export async function deleteSampleFromCollection(
  sampleId: string,
  user: User | null
): Promise<void> {
  // Remove from local storage
  const existing = getLocalCollection();
  const updatedList = existing.filter((item) => item.id !== sampleId);
  saveLocalCollection(updatedList);

  // If signed in and cloud is configured, delete the mirrored copy too.
  const fb = user ? await loadFirebase() : null;
  if (user && fb) {
    const { doc, deleteDoc } = await import('firebase/firestore');
    const gone = deleteDoc(doc(fb.db, `users/${user.uid}/savedSamples`, sampleId));
    if (navigator.onLine) await gone;
    else gone.catch((err) => console.warn('Cloud delete failed:', err));
  }
}

// Sync local samples to Firestore on login
export async function syncLocalCollectionToCloud(user: User): Promise<void> {
  const localItems = getLocalCollection();
  // Checked before loading the SDK: an empty collection needs no network and
  // no 528 kB download.
  if (localItems.length === 0) return;

  const fb = await loadFirebase();
  if (!fb) return;
  const { doc, setDoc } = await import('firebase/firestore');

  const path = `users/${user.uid}/savedSamples`;
  for (const item of localItems) {
    // Confirmed in the cloud already: this account's, or another account's on a shared computer.
    // Skip one deleted while the earlier uploads ran, or the upload would bring it back.
    if (!item.seenInCloud && getLocalCollection().some((s) => s.id === item.id)) {
      try {
        const docRef = doc(fb.db, path, item.id);
        await setDoc(docRef, cloudCopy(item, user.uid));
      } catch (err) {
        console.warn('Failed to sync item to cloud:', item.id, err);
      }
    }
  }
}

/** Keeps the local collection up to date with the signed-in user's other devices. */
export function subscribeToUserCollection(user: User): () => void {
  let cancelled = false;
  let detach: (() => void) | null = null;

  void (async () => {
    const fb = await loadFirebase();
    if (cancelled || !fb) return;
    const { collection, onSnapshot } = await import('firebase/firestore');
    if (cancelled) return;

    detach = onSnapshot(
      collection(fb.db, `users/${user.uid}/savedSamples`),
      { includeMetadataChanges: true }, // reports when a queued write reaches the server
      (snapshot) => {
        const cloud = snapshot.docs
          .map((d) => {
            const onServer = !d.metadata.hasPendingWrites;
            return { ...(d.data() as SavedSample), isSynced: onServer, syncedToCloud: onServer, seenInCloud: onServer };
          })
          // TetraScope shares this account's store; its entries may carry no analysis.
          .filter((s) => Object.keys(s.oxides ?? {}).length > 0);
        const local = getLocalCollection();
        const merged = mergeCloudSamples(local, cloud, !snapshot.metadata.fromCache);
        if (JSON.stringify(merged) !== JSON.stringify(local)) saveLocalCollection(merged);
      },
      (err) => console.warn('Collection sync stopped:', err)
    );
  })().catch((err) => console.warn('Collection sync unavailable:', err));

  return () => {
    cancelled = true;
    detach?.();
  };
}
